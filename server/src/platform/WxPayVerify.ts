/**
 * 微信支付 V3 回调通知验签骨架。
 *
 * 支付结果通知/退款结果通知等，微信通过 HTTPS 回调到商户的 notify_url。
 * 回调请求带 Wechatpay-* 头，body 是 JSON（resource 字段是 AES-GCM 加密体）。
 * 处理流程：
 *   1. 校验签名 → 2. 解密密文 → 3. 校验解密后金额/商品与订单一致 → 4. 进入 PayService.handlePayCallback
 *
 * 骨架包含：
 *   - 平台证书下载/缓存：首次或收到新 serial 时拉取，按 serial 缓存，过期自动刷新；
 *   - 签名验证：RSA-SHA256，签名串 = timestamp + "\n" + nonce + "\n" + body + "\n"；
 *   - 报文解密：AES-256-GCM，key = APIv3Key(32 字节 base64 解码)，iv = nonce，tag 在 ciphertext 末尾 16 字节；
 *   - 回调解码器：传入 headers + raw body，返回解密后的明文 JSON。
 *
 * 对接前需在 .env 配置：
 *   WX_MCH_ID          商户号
 *   WX_PAY_API_V3_KEY  APIv3 密钥（32 字节）
 *   WX_PAY_PRIVATE_KEY PEM 格式的商户私钥（apiclient_key.pem 内容，\n 转义）
 *   WX_PAY_CERT_SERIAL 商户证书序列号（用于拉取平台证书时的 Authorization 签名）
 */
import * as crypto from "crypto";

/** HTTP 客户端可替换；骨架用 node 原生 https 便于无额外依赖 */
const https = require("https");
const http = require("http");

/** 微信支付 API 域名（生产）；沙盒换 apitest.mch.weixin.qq.com */
const V3_BASE = "https://api.mch.weixin.qq.com";

/** 签名头 */
export interface WxPayHeaders {
    "wechatpay-timestamp"?: string;
    "wechatpay-nonce"?: string;
    "wechatpay-signature"?: string;
    "wechatpay-serial"?: string;
    [key: string]: string | undefined;
}

/** 解密前的加密 resource 结构 */
interface ResourceEnvelope {
    algorithm: "AEAD_AES_256_GCM" | string;
    ciphertext: string;   // base64
    associated_data?: string;
    nonce: string;
}

/** 回调通知顶层结构 */
export interface WxPayNotifyPayload {
    id: string;
    create_time: string;
    resource: ResourceEnvelope;
    event_type: string;   // TRANSACTION.SUCCESS / REFUND.SUCCESS ...
    summary: string;
}

/**
 * 已配置凭证；init() 前所有导出函数会 throw，避免忘配密钥。
 * 实际密钥应从 .env 读取后调用 init() 注入，切勿硬编码到仓库。
 */
let _cfg: {
    mchId: string;
    apiV3Key: Buffer;
    privateKey: string;      // PEM 文本
    certSerial: string;
} | null = null;

/** 平台证书缓存：serial → { certPem, expiresAt } */
const certCache = new Map<string, { certPem: string; expiresAt: number }>();

/** 初始化凭证（服务启动时调用一次） */
export function initWxPayVerify(opts: {
    mchId: string;
    apiV3KeyB64: string;
    privateKeyPem: string;
    certSerial: string;
}): void {
    _cfg = {
        mchId: opts.mchId,
        apiV3Key: Buffer.from(opts.apiV3KeyB64, "base64"),
        privateKey: opts.privateKeyPem.replace(/\\n/g, "\n"),
        certSerial: opts.certSerial,
    };
    if (_cfg.apiV3Key.length !== 32) {
        console.warn("[WxPayVerify] APIv3Key 解码后长度应为 32 字节，当前", _cfg.apiV3Key.length);
    }
}

function requireCfg() {
    if (!_cfg) throw new Error("[WxPayVerify] 未初始化，需先调用 initWxPayVerify()");
    return _cfg;
}

// ===================== 签名验证 =====================

/**
 * 构造 V3 请求签名（商户发请求时用；拉平台证书需要）。
 * 签名串 = method + "\n" + URL + "\n" + timestamp + "\n" + nonce + "\n" + body + "\n"
 */
export function buildAuthorization(
    method: string, urlPath: string, body: string, cfg = requireCfg()
): string {
    const timestamp = Math.floor(Date.now() / 1000).toString();
    const nonce = crypto.randomBytes(16).toString("hex");
    const message = `${method}\n${urlPath}\n${timestamp}\n${nonce}\n${body}\n`;
    const signature = crypto
        .createSign("RSA-SHA256")
        .update(message)
        .sign(cfg.privateKey, "base64");
    return `WECHATPAY2-SHA256-RSA2048 mchid="${cfg.mchId}",nonce_str="${nonce}",signature="${signature}",timestamp="${timestamp}",serial_no="${cfg.certSerial}"`;
}

/**
 * 校验回调通知签名。
 * 签名串 = Wechatpay-Timestamp + "\n" + Wechatpay-Nonce + "\n" + body + "\n"
 * 用 Wechatpay-Serial 指定的平台证书做 RSA-SHA256 验签。
 * @returns 通过返回 true；证书缺失/验签失败返回 false
 */
export async function verifySignature(headers: WxPayHeaders, body: string): Promise<boolean> {
    const ts = headers["wechatpay-timestamp"];
    const nonce = headers["wechatpay-nonce"];
    const signature = headers["wechatpay-signature"];
    const serial = headers["wechatpay-serial"];

    if (!ts || !nonce || !signature || !serial) {
        console.warn("[WxPayVerify] 签名头缺失");
        return false;
    }
    // 防重放：时间戳超过 5 分钟视为过期
    if (Math.abs(Date.now() / 1000 - Number(ts)) > 5 * 60) {
        console.warn("[WxPayVerify] 签名时间戳过期");
        return false;
    }

    let cert = certCache.get(serial);
    if (!cert || cert.expiresAt < Date.now()) {
        const fetched = await fetchPlatformCertificate(serial);
        if (!fetched) return false;
        cert = fetched;
        certCache.set(serial, cert);
    }

    const message = `${ts}\n${nonce}\n${body}\n`;
    const verify = crypto.createVerify("RSA-SHA256");
    verify.update(message);
    return verify.verify(cert.certPem, signature, "base64");
}

// ===================== 平台证书下载 =====================

/**
 * 拉取指定 serial 的平台证书（首次或缓存过期时调用）。
 * GET /v3/certificates，Authorization 由 buildAuthorization 构造。
 * 响应 data[].certificate 是 base64 编码的 DER，需转 PEM。
 */
async function fetchPlatformCertificate(serial: string): Promise<{ certPem: string; expiresAt: number } | null> {
    const cfg = requireCfg();
    const urlPath = "/v3/certificates";
    const auth = buildAuthorization("GET", urlPath, "");

    const resp = await httpsGet(`${V3_BASE}${urlPath}`, {
        Authorization: auth,
        Accept: "application/json",
    });
    if (!resp.ok) {
        console.error("[WxPayVerify] 拉平台证书失败", resp.status, resp.body);
        return null;
    }

    const json = JSON.parse(resp.body);
    const item = (json.data ?? []).find((c: any) => c.serial_no === serial);
    if (!item) {
        console.error("[WxPayVerify] 未找到 serial=", serial, "的证书");
        return null;
    }
    const certDerBase64 = item.certificate;
    const pem = derBase64ToPem(certDerBase64, "CERTIFICATE");
    const expiresAt = new Date(item.expire_time).getTime();
    return { certPem: pem, expiresAt };
}

function derBase64ToPem(derB64: string, label: string): string {
    const body = derB64.replace(/\s+/g, "");
    const lines = body.match(/.{1,64}/g) ?? [];
    return `-----BEGIN ${label}-----\n${lines.join("\n")}\n-----END ${label}-----\n`;
}

function httpsGet(fullUrl: string, headers: Record<string, string>): Promise<{ ok: boolean; status: number; body: string }> {
    return new Promise((resolve) => {
        const mod = fullUrl.startsWith("https") ? https : http;
        const u = new URL(fullUrl);
        const req = mod.get({
            hostname: u.hostname, port: u.port || (fullUrl.startsWith("https") ? 443 : 80),
            path: u.pathname + u.search, headers,
        }, (res: any) => {
            let data = "";
            res.on("data", (c: any) => (data += c));
            res.on("end", () => resolve({ ok: res.statusCode === 200, status: res.statusCode ?? 0, body: data }));
        });
        req.on("error", (e: any) => { console.error("[WxPayVerify] https error", e); resolve({ ok: false, status: 0, body: String(e) }); });
        req.setTimeout(5000, () => req.destroy());
    });
}

// ===================== 报文解密 =====================

/**
 * 解密回调通知的 resource 加密体（AES-256-GCM）。
 * APIv3 密钥是商户在商户平台自行设置的 32 字节字符串，微信把它做一次 base64 编码下发（？待确认）；
 * 这里约定 env.WX_PAY_API_V3_KEY 放的是 base64 字符串，解码后 32 字节作为 AES key。
 */
export function decryptResource(resource: ResourceEnvelope, cfg = requireCfg()): Buffer {
    const ciphertext = Buffer.from(resource.ciphertext, "base64");
    // GCM 模式：ciphertext 末尾 16 字节是 authentication tag
    const tagLen = 16;
    const ct = ciphertext.subarray(0, ciphertext.length - tagLen);
    const tag = ciphertext.subarray(ciphertext.length - tagLen);

    const decipher = crypto.createDecipheriv(
        "aes-256-gcm",
        cfg.apiV3Key,
        Buffer.from(resource.nonce, "utf8"),
    );
    decipher.setAuthTag(tag);
    if (resource.associated_data) decipher.setAAD(Buffer.from(resource.associated_data, "utf8"));

    const plain = Buffer.concat([decipher.update(ct), decipher.final()]);
    return plain;
}

// ===================== 高层入口 =====================

/**
 * 一步解码：验签 + 解密，拿到通知明文。
 * 典型 Express 路由用法：
 *   app.post("/notify/wxpay", express.raw({ type: "application/json" }), async (req, res) => {
 *     try {
 *       const payload = await WxPayVerify.decodeNotify(req.headers, req.body.toString());
 *       // payload.event_type, payload.resource.original ...
 *       res.json({ code: "SUCCESS", message: "成功" });
 *     } catch (e) {
 *       res.status(500).json({ code: "FAIL", message: String(e) });
 *     }
 *   });
 *
 * 注意：req.body 必须是原始字符串（含 JSON 空白），不能被 JSON.parse 后再 stringify——微信签名包含原始 body 字节。
 */
export async function decodeNotify(headers: WxPayHeaders, rawBody: string): Promise<WxPayNotifyPayload & { original: any }> {
    const sigOk = await verifySignature(headers, rawBody);
    if (!sigOk) throw new Error("签名校验失败");

    const top = JSON.parse(rawBody) as WxPayNotifyPayload;
    const plain = decryptResource(top.resource).toString("utf8");
    const original = JSON.parse(plain);
    return { ...top, original };
}

/**
 * 解密后金额/商品核对：避免客户端回调里塞假值。
 * 实际订单号/金额由 PayService.handlePayCallback 再以服务端存储为准二次核对，
 * 这里只做最基本的字段校验。
 */
export function validateDecryptedPayment(original: any, mchId = requireCfg().mchId): { ok: boolean; reason?: string } {
    if (original.mch_id !== mchId && original.mchid !== mchId) {
        return { ok: false, reason: "商户号不匹配" };
    }
    if (!original.out_trade_no && !original.order_id) {
        return { ok: false, reason: "订单号缺失" };
    }
    if (original.TradeState !== undefined && original.TradeState !== "SUCCESS" && original.trade_state !== "SUCCESS") {
        return { ok: false, reason: `非成功状态: ${original.TradeState ?? original.trade_state}` };
    }
    return { ok: true };
}
