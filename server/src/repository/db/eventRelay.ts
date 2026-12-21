/**
 * 埋点数仓转发 webhook 骨架。
 *
 * trackEvent 落 MySQL event_log 后，可选地把同一条事件以 JSON 推送到外部 webhook endpoint
 * （例如 Elasticsearch ingest、Kafka Connect、Datadog Logs、自建数仓 collector 等）。
 *
 * 设计原则：
 *   - 完全可选：未配 EVENT_WEBHOOK_URL 时，本模块空转零开销；
 *   - 失败隔离：webhook 超时/错误只记 console.warn，绝不抛异常影响主业务流程；
 *   - 异步批处理：事件积压到一定阈值或时间窗后批量 POST，降低 HTTP 次数；
 *   - 可配置过滤：只把某几类事件（如 anti_cheat_warn / perf_alert）转发给数仓，避免 DB 与 webhook 双重膨胀；
 *   - 幂等：事件 payload 带唯一 id，接收方按此去重。
 *
 * 接入：在 .env 里配 EVENT_WEBHOOK_URL=https://your-dwh-ingest.example.com/collect
 *       EVENT_WEBHOOK_EVENTS=anti_cheat_warn,anti_cheat_block,perf_alert,rank_settle （空=全部）
 *       EVENT_WEBHOOK_BATCH=200, EVENT_WEBHOOK_INTERVAL_MS=5000
 */
const https = require("https");
const http = require("http");

/** 转发目标 URL；未配则整个模块失效 */
const WEBHOOK_URL = process.env.EVENT_WEBHOOK_URL?.trim() ?? "";

/** 允许转发的事件类型集合；空 = 全部事件都转发 */
const ALLOWED_EVENTS = (process.env.EVENT_WEBHOOK_EVENTS ?? "")
    .split(",").map((s) => s.trim()).filter(Boolean);

/** 批量触发阈值：积压到 N 条立即刷；否则等 INTERVAL_MS 定时器刷 */
const BATCH_SIZE = Number(process.env.EVENT_WEBHOOK_BATCH ?? 200);
const INTERVAL_MS = Number(process.env.EVENT_WEBHOOK_INTERVAL_MS ?? 5000);
const HTTP_TIMEOUT_MS = Number(process.env.EVENT_WEBHOOK_TIMEOUT_MS ?? 3000);

/** 待转发队列 */
const queue: QueuedEvent[] = [];
let flushTimer: NodeJS.Timeout | null = null;

interface QueuedEvent {
    id: string;       // 唯一 id，接收方幂等去重
    event: string;
    openid: string;
    payload: Record<string, unknown>;
    ts: number;
}

/**
 * 入队一条待转发事件。由 trackEvent 在落库后调用。
 * 未配置 WEBHOOK_URL 时立即返回，零开销。
 */
export function relayEvent(ev: { event: string; openid: string; payload: Record<string, unknown>; ts?: number }): void {
    if (!WEBHOOK_URL) return;
    if (ALLOWED_EVENTS.length > 0 && !ALLOWED_EVENTS.includes(ev.event)) return;

    const item: QueuedEvent = {
        id: `${ev.openid}:${ev.event}:${ev.ts ?? Date.now()}:${Math.random().toString(36).slice(2, 8)}`,
        event: ev.event,
        openid: ev.openid,
        payload: ev.payload,
        ts: ev.ts ?? Date.now(),
    };
    queue.push(item);

    // 达到批量阈值立即刷；否则等定时器
    if (queue.length >= BATCH_SIZE) {
        void flushQueue();
    } else if (!flushTimer) {
        flushTimer = setTimeout(() => {
            flushTimer = null;
            void flushQueue();
        }, INTERVAL_MS);
    }
}

/** 立即刷队列；从队列切出快照后异步 POST，避免阻塞后续入队 */
async function flushQueue(): Promise<void> {
    if (queue.length === 0) return;
    const batch = queue.splice(0, queue.length);
    try {
        await postBatch(batch);
    } catch (e) {
        console.warn("[eventRelay] webhook 转发失败", batch.length, "条", e);
    }
}

/** POST 一批事件到 webhook；失败只抛给 flushQueue 捕获 */
function postBatch(batch: QueuedEvent[]): Promise<void> {
    return new Promise((resolve, reject) => {
        const body = JSON.stringify(batch);
        const url = new URL(WEBHOOK_URL);
        const mod = WEBHOOK_URL.startsWith("https") ? https : http;
        const req = mod.request({
            hostname: url.hostname, port: url.port || (WEBHOOK_URL.startsWith("https") ? 443 : 80),
            path: url.pathname + url.search,
            method: "POST",
            headers: {
                "Content-Type": "application/json",
                "Content-Length": Buffer.byteLength(body),
                "X-Event-Count": String(batch.length),
            },
        }, (res: any) => {
            if (res.statusCode && res.statusCode >= 200 && res.statusCode < 300) {
                resolve();
            } else {
                let body = "";
                res.on("data", (c: any) => (body += c));
                res.on("end", () => reject(new Error(`HTTP ${res.statusCode}: ${body.slice(0, 200)}`)));
            }
        });
        req.on("error", reject);
        req.setTimeout(HTTP_TIMEOUT_MS, () => req.destroy(new Error("webhook timeout")));
        req.write(body);
        req.end();
    });
}

/** 进程退出前刷一次；server graceful shutdown 时调用 */
export async function relayFlushSync(): Promise<void> {
    if (flushTimer) { clearTimeout(flushTimer); flushTimer = null; }
    await flushQueue();
}
