/**
 * 微信登录：code 换 openid。
 * 正式环境调用 code2session：
 *   GET https://api.weixin.qq.com/sns/jscode2session
 *   ?appid=APPID&secret=SECRET&js_code=CODE&grant_type=authorization_code
 * 返回 openid / session_key；session_key 用于敏感数据解密，不下发客户端。
 */
export interface WxSession { openid: string; sessionKey: string }

export class WxAuth {
    constructor(private appid: string, private secret: string) {}

    /** 用前端临时 code 换取 openid；骨架为占位，接入时替换为真实 HTTP 请求 */
    async code2Session(code: string): Promise<WxSession> {
        if (!code) throw new Error("缺少 js_code");
        // TODO: 真实请求 code2session，解析 JSON 返回 openid/session_key
        // 骨架：以 code 派生稳定 openid 便于本地联调
        return { openid: `openid_${code}`, sessionKey: "" };
    }
}
