import { SessionManager } from "./SessionManager";

/**
 * 全局会话单例：启动时 init，业务层通过 Session.current 取存档。
 * 服务端地址由环境/配置注入；为空时走本地单机模式。
 */
let session: SessionManager | null = null;

export function initSession(baseUrl = ""): SessionManager {
    session = new SessionManager(baseUrl);
    return session;
}

export function getSession(): SessionManager {
    if (!session) session = new SessionManager();
    return session;
}
