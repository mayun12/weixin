import { createClient } from "redis";

/**
 * Redis 客户端单例（node-redis v4/v5）。
 *
 * 关键语义：
 *   - getRedis() 可安全地在应用启动阶段同步返回 client 对象，
 *     首次连接失败也不阻塞/不抛错——后台无限重试直到连上；
 *   - 调用方无需判断连接状态：断线期间命令会被 client 内部排队，重连后批量发送；
 *   - reconnectStrategy 返回 number 代表"无限重试，该 delay ms 后再来"；
 *     返回 false 才停止重连。这里永远返回 number = 永不放弃。
 *
 * 环境变量（全部可选）：
 *   REDIS_URL                — 连接串，默认 redis://127.0.0.1:6379
 *   REDIS_CONNECT_TIMEOUT_MS — 单次 connect 超时，默认 10000ms（超时后自动进入 reconnect 队列）
 *   REDIS_RECONNECT_MAX_DELAY_MS — 指数退避封顶，默认 20000ms
 */
/** 客户端单例（createClient 返回值，不做基类型收窄以兼容插件扩展） */
let client: ReturnType<typeof createClient> | null = null;

/** 运行态统计（可被 healthcheck/诊断接口查询） */
let stats = { connected: false, retries: 0, lastReadyAt: 0, lastErrorAt: 0, lastErrorMsg: "" };

function makeClient(): ReturnType<typeof createClient> {
    const url = process.env.REDIS_URL ?? "redis://127.0.0.1:6379";
    const connectTimeout = Number(process.env.REDIS_CONNECT_TIMEOUT_MS ?? 10_000);
    const maxDelay = Number(process.env.REDIS_RECONNECT_MAX_DELAY_MS ?? 20_000);

    const c = createClient({
        url,
        socket: {
            connectTimeout,
            reconnectStrategy: (retries: number) => {
                stats.retries = Math.max(stats.retries, retries);
                const delay = Math.min(maxDelay, 1000 * Math.pow(2, retries));
                console.warn(`[redis] 重连中，第 ${retries + 1} 次，等待 ${delay}ms`);
                return delay;
            },
        },
    });

    c.on("error", (e: Error) => {
        stats.lastErrorAt = Date.now();
        stats.lastErrorMsg = e.message;
        // 只在首次未 ready 前打 error；重连中的 error 被 reconnectStrategy 接管
        if (!stats.connected) console.error("[redis] error", e.message);
    });
    c.on("ready", () => {
        stats.connected = true;
        stats.lastReadyAt = Date.now();
        console.log(`[redis] ready${stats.retries > 0 ? `（经历 ${stats.retries} 次重连）` : ""}`);
    });
    c.on("end", () => {
        stats.connected = false;
        console.warn("[redis] connection closed，进入自动重连");
    });

    return c;
}

export async function getRedis(): Promise<ReturnType<typeof createClient>> {
    if (client) return client;
    client = makeClient();
    // 后台触发首次连接但 **不 await** 它——让调用方立即返回，
    // 超时或网络不可达时 client 内部会自动走 reconnectStrategy。
    client.connect().catch((e) => {
        // 已经通过 reconnectStrategy 接管，这里只是防止 unhandled rejection
        console.warn("[redis] 首次 connect 立即失败，已进入自动重连", e.message);
    });
    return client;
}

/** 查询 Redis 当前连接状态（healthcheck 用；绝不抛错） */
export function getRedisStatus(): {
    connected: boolean; retries: number; lastReadyAt: number; lastErrorAt: number; lastErrorMsg: string;
} {
    return { ...stats };
}

/** 重置重连计数（运维手动触发） */
export function resetRedisStats(): void {
    stats = { connected: client?.isOpen ?? false, retries: 0, lastReadyAt: stats.lastReadyAt, lastErrorAt: 0, lastErrorMsg: "" };
}

export function zsetKey(board: string, period = "all"): string {
    return `rank:${board}:${period}`;
}

export function infoKey(board: string, period = "all"): string {
    return `rank:info:${board}:${period}`;
}
