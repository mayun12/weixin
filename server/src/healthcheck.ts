import { serverConfig } from "./config";
import { getPool } from "./repository/db/pool";
import { getRedis } from "./repository/db/redis";

export interface CheckResult {
    name: string;
    ok: boolean;
    detail: string;
}

/**
 * 启动前配置自检：按所选驱动校验必需环境变量，并做一次轻量连通性探测。
 *  - memory 驱动：不依赖外部存储，仅校验配置合法；
 *  - mysql：校验 DB_* 变量并 ping 一次连接；
 *  - cloud：提示云数据库由云函数上下文注入；
 *  - redis：校验 REDIS_URL 并发 PING。
 * 自检失败按部署方式选择：启动告警或退出；骨架返回结果供入口打印。
 */
export async function runHealthCheck(): Promise<CheckResult[]> {
    const results: CheckResult[] = [];

    // 驱动合法性
    const storageDrivers = ["memory", "cloud", "mysql"] as const;
    const rankDrivers = ["memory", "redis"] as const;
    if (!storageDrivers.includes(serverConfig.storage.driver)) {
        results.push({ name: "storage.driver", ok: false, detail: `非法 STORAGE_DRIVER=${serverConfig.storage.driver}` });
    } else {
        results.push({ name: "storage.driver", ok: true, detail: serverConfig.storage.driver });
    }
    if (!rankDrivers.includes(serverConfig.rank.driver)) {
        results.push({ name: "rank.driver", ok: false, detail: `非法 RANK_DRIVER=${serverConfig.rank.driver}` });
    } else {
        results.push({ name: "rank.driver", ok: true, detail: serverConfig.rank.driver });
    }

    // MySQL 变量与连通性
    if (serverConfig.storage.driver === "mysql") {
        const required = ["DB_HOST", "DB_PORT", "DB_USER", "DB_NAME"];
        const missing = required.filter((k) => !process.env[k]);
        if (missing.length > 0) {
            results.push({ name: "mysql.env", ok: false, detail: `缺少环境变量: ${missing.join(", ")}` });
        } else {
            try {
                const conn = await getPool().getConnection();
                await conn.ping();
                conn.release();
                results.push({ name: "mysql.ping", ok: true, detail: `${process.env.DB_USER}@${process.env.DB_HOST}:${process.env.DB_PORT}/${process.env.DB_NAME}` });
            } catch (e) {
                results.push({ name: "mysql.ping", ok: false, detail: e instanceof Error ? e.message : String(e) });
            }
        }
    }

    // Redis 连通性
    if (serverConfig.rank.driver === "redis") {
        try {
            const redis = await getRedis();
            const pong = await redis.ping();
            results.push({ name: "redis.ping", ok: pong === "PONG", detail: process.env.REDIS_URL ?? "redis://127.0.0.1:6379" });
        } catch (e) {
            results.push({ name: "redis.ping", ok: false, detail: e instanceof Error ? e.message : String(e) });
        }
    }

    // 云开发提示
    if (serverConfig.storage.driver === "cloud") {
        results.push({ name: "cloud.db", ok: true, detail: "云数据库由云函数上下文 cloud.database() 注入，本地无连接探测" });
    }

    // 微信凭据（非阻塞：本地单机可留空）
    if (!serverConfig.wx.appid || !serverConfig.wx.secret) {
        results.push({ name: "wx.credentials", ok: true, detail: "未配置 WX_APPID/WX_SECRET，code2session 不可用（本地单机模式）" });
    } else {
        results.push({ name: "wx.credentials", ok: true, detail: "已配置 appid/secret" });
    }

    return results;
}

/** 打印自检结果；存在致命项时返回 false */
export function reportHealthCheck(results: CheckResult[]): boolean {
    let healthy = true;
    for (const r of results) {
        const tag = r.ok ? "[OK]  " : "[FAIL]";
        console.log(`${tag} ${r.name}: ${r.detail}`);
        if (!r.ok) healthy = false;
    }
    return healthy;
}
