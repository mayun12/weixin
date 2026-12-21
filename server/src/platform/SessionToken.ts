import { randomBytes } from "crypto";

/**
 * 会话 token 骨架：登录 code2session 成功后签发短期 token，后续请求带 Authorization: Bearer <token>，
 * 避免每次请求都走 code2session。
 *
 * 骨架用内存 Map 保存 token→openid；多实例/上线环境应替换为 Redis（带 TTL）。
 * token 不携带可解码身份信息，仅作会话句柄；真实签名/加密方案接入时替换 issue 实现。
 */

const TOKEN_TTL_MS = 7 * 24 * 60 * 60 * 1000; // 7 天
const sessions = new Map<string, { openid: string; expiresAt: number }>();

/** 签发 token */
export function issueToken(openid: string): string {
    const token = randomBytes(24).toString("hex");
    sessions.set(token, { openid, expiresAt: Date.now() + TOKEN_TTL_MS });
    return token;
}

/** 校验 token，返回 openid；过期/不存在返回 null */
export function resolveToken(token: string): string | null {
    const hit = sessions.get(token);
    if (!hit) return null;
    if (hit.expiresAt < Date.now()) {
        sessions.delete(token);
        return null;
    }
    return hit.openid;
}

/** 注销会话（登出/踢下线） */
export function revokeToken(token: string): void {
    sessions.delete(token);
}

/** 清理过期会话（定时调用，骨架预留） */
export function sweepExpiredTokens(): void {
    const now = Date.now();
    sessions.forEach((v, k) => { if (v.expiresAt < now) sessions.delete(k); });
}
