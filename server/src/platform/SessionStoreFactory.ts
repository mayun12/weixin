/**
 * 会话 Token 工厂：按 SESSION_DRIVER 环境变量切换实现。
 *   memory → platform/SessionToken.ts（进程内 Map，默认）
 *   redis  → platform/RedisSessionStore.ts（多实例共享）
 *
 * 调用方统一 import 本文件的 issueToken / resolveToken / revokeToken，
 * driver 变更时无需改动业务代码。
 *
 * 注意：resolveToken / revokeToken 在 memory 模式返回同步值，redis 模式返回 Promise。
 * 所有调用方用 await 即可同时兼容两种模式。
 */
import { issueToken as memIssue, resolveToken as memResolve, revokeToken as memRevoke, sweepExpiredTokens as memSweep } from "./SessionToken";
import {
    issueTokenRedis, resolveTokenRedis, revokeTokenRedis, sweepExpiredTokensRedis,
} from "./RedisSessionStore";

const driver = (process.env.SESSION_DRIVER ?? "memory") as "memory" | "redis";

export async function issueToken(openid: string): Promise<string> {
    if (driver === "redis") return issueTokenRedis(openid);
    return memIssue(openid);
}

export async function resolveToken(token: string): Promise<string | null> {
    if (driver === "redis") return resolveTokenRedis(token);
    return memResolve(token);
}

export async function revokeToken(token: string): Promise<void> {
    if (driver === "redis") return revokeTokenRedis(token);
    memRevoke(token);
}

export async function sweepExpiredTokens(): Promise<void> {
    if (driver === "redis") return sweepExpiredTokensRedis();
    memSweep();
}

export function sessionDriver(): "memory" | "redis" { return driver; }
