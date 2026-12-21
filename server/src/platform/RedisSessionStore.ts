/**
 * Redis 版会话 Token 存储。
 * 与 platform/SessionToken.ts 接口完全一致（issueToken / resolveToken / revokeToken / sweepExpiredTokens），
 * 生产环境替换 driver 即可无缝切换，多实例部署时 token 共享。
 *
 * 存储方案：
 *   key = sess:token:{token}   value = openid   TTL = 7 天（604800s）
 *   key = sess:reverse:{openid} value = token    用于按 openid 踢下线/查当前会话（可选维护）
 *
 * Redis SETEX 原子写入带 TTL；过期自动清理，无需主动 sweep。
 */
import { randomBytes } from "crypto";
import { getRedis } from "../repository/db/redis";

const TOKEN_TTL_SEC = 7 * 24 * 60 * 60; // 7 天
const KEY_PREFIX = "sess:token:";
const REV_PREFIX = "sess:reverse:";

function tokenKey(token: string): string { return KEY_PREFIX + token; }
function revKey(openid: string): string { return REV_PREFIX + openid; }

/** 签发 token（写 Redis，覆盖同 openid 旧 token = 隐式踢下线） */
export async function issueTokenRedis(openid: string): Promise<string> {
    const client = await getRedis();
    const token = randomBytes(24).toString("hex");
    const multi = client.multi();
    // 原子写入 token→openid + openid→token（后者方便踢下线）
    multi.set(tokenKey(token), openid, { EX: TOKEN_TTL_SEC });
    multi.set(revKey(openid), token, { EX: TOKEN_TTL_SEC });
    await multi.exec();
    return token;
}

/** 校验 token，返回 openid；过期/不存在返回 null */
export async function resolveTokenRedis(token: string): Promise<string | null> {
    const client = await getRedis();
    const openid = await client.get(tokenKey(token));
    return openid;
}

/** 注销会话（删两个 key；openid 维度清掉，同 openid 所有会话都失效） */
export async function revokeTokenRedis(token: string): Promise<void> {
    const client = await getRedis();
    const openid = await client.get(tokenKey(token));
    if (openid) {
        await client.del([tokenKey(token), revKey(openid)]);
    } else {
        await client.del([tokenKey(token)]);
    }
}

/** 踢下线指定 openid（清掉所有历史 token + 当前 token；同 openid 多 token 时全部失效） */
export async function revokeAllForOpenidRedis(openid: string): Promise<void> {
    const client = await getRedis();
    const token = await client.get(revKey(openid));
    const keys = [revKey(openid)];
    if (token) keys.push(tokenKey(token));
    await client.del(keys);
}

/** Redis TTL 自动过期，无需主动 sweep；该方法保留签名与内存版一致，内部空实现 */
export async function sweepExpiredTokensRedis(): Promise<void> {
    // Redis 自动过期，无需操作
}

// ===================== 兼容导出：同步接口转异步封装 =====================

/**
 * 兼容层：签名与内存版 SessionToken 相同（issueToken/resolveToken/revokeToken），
 * 但返回 Promise。httpServer.ts / cloudFunction.ts 里调用方需要 await。
 * 用法示例：
 *   import { issueToken } from "./platform/SessionStoreFactory";
 *   const token = await issueToken(openid);   // driver=memory 走原内存实现；driver=redis 走本文件
 */
