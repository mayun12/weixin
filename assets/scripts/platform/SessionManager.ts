import { ApiClient } from "./ApiClient";
import { SaveData, loadLocalSave, writeLocalSave } from "../save/SaveData";
import { StaminaService } from "../core/StaminaService";

/**
 * 会话与存档同步管理器：
 *  - 启动：wx.login 取 code → 登录拉取云端存档 → 覆盖本地（云端为准）。
 *  - 离线/无服务端：直接用本地存档，保证可单机联调。
 *  - 变更后：pushSync 把存档增量同步云端；失败保留本地脏标记待重试。
 */
export class SessionManager {
    private api: ApiClient;
    private save: SaveData;
    private dirty = false;
    private online = false;

    constructor(baseUrl = "") {
        this.api = new ApiClient(baseUrl);
        this.save = loadLocalSave();
    }

    /** 暴露内部 API 客户端（供启动流程复用同一 baseUrl 配置） */
    get apiClient(): ApiClient { return this.api; }

    /** 启动调用：登录并同步存档 */
    async boot(): Promise<SaveData> {
        await this.api.refreshCode();
        try {
            const res = await this.api.login();
            if (res.token) this.api.setToken(res.token);
            this.save = res.archive;
            // 服务端已做体力离线恢复，本地再兜底一次
            StaminaService.recover(this.save);
            writeLocalSave(this.save);
            this.online = true;
            this.dirty = false;
        } catch (e) {
            // 无服务端/离线：回退本地存档
            this.save = StaminaService.recover(loadLocalSave());
            this.online = false;
        }
        return this.save;
    }

    /** 读取当前存档（业务 Service 统一从这里取，避免各读本地造成不一致） */
    current(): SaveData { return this.save; }

    /** 本地变更后标记脏，等待同步 */
    markDirty(): void { this.dirty = true; }

    /** 推送到云端；成功清脏，失败保留待重试；冲突时以服务端存档覆盖本地 */
    async pushSync(): Promise<boolean> {
        if (!this.online) return false;
        try {
            const res = await this.api.sync(this.save);
            this.save = res.archive;
            writeLocalSave(this.save);
            // 服务端判定版本过期：本地被覆盖，不再保留脏标记
            this.dirty = res.conflict === true;
            return true;
        } catch (e) {
            this.dirty = true;
            return false;
        }
    }

    /** 拉取云端覆盖本地（切前台/断线重连后调用） */
    async pullSync(): Promise<SaveData> {
        if (!this.online) return this.save;
        try {
            const res = await this.api.sync(this.save);
            this.save = res.archive;
            writeLocalSave(this.save);
            this.dirty = false;
        } catch (e) { /* 保留本地 */ }
        return this.save;
    }

    get isOnline() { return this.online; }
    get isDirty() { return this.dirty; }
}
