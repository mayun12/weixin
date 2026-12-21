import { SaveData } from "../save/SaveData";
import { getSession } from "../platform/Session";

/** 体力配置：默认上限与恢复间隔（对应数值文档 6.2） */
export const STAMINA_CONFIG = {
    max: 30,
    recoverSeconds: 6 * 60, // 每 6 分钟恢复 1 点
};

/**
 * 体力服务：离线恢复计算。读取存档时按时间差补回体力，避免依赖定时器长期在线。
 */
export class StaminaService {

    /** 进入游戏时调用：按经过时间恢复体力并刷新时间戳 */
    static recover(save: SaveData): SaveData {
        const now = Date.now();
        const elapsed = Math.floor((now - save.user.staminaTs) / 1000);
        if (save.user.stamina < STAMINA_CONFIG.max && elapsed >= STAMINA_CONFIG.recoverSeconds) {
            const gained = Math.floor(elapsed / STAMINA_CONFIG.recoverSeconds);
            save.user.stamina = Math.min(STAMINA_CONFIG.max, save.user.stamina + gained);
            // 扣除已折算的时间，剩余不足一点的时间保留
            save.user.staminaTs = now - (elapsed % STAMINA_CONFIG.recoverSeconds) * 1000;
        } else if (save.user.stamina >= STAMINA_CONFIG.max) {
            save.user.staminaTs = now; // 满体力不再累计
        }
        return save;
    }

    /** 消耗体力；不足返回 false */
    static consume(save: SaveData, amount: number): boolean {
        if (save.user.stamina < amount) return false;
        save.user.stamina -= amount;
        if (save.user.stamina < STAMINA_CONFIG.max) {
            save.user.staminaTs = Date.now();
        }
        getSession().markDirty();
        return true;
    }

    /** 补充体力（广告/礼包/签到），不超上限 */
    static add(save: SaveData, amount: number): void {
        save.user.stamina = Math.min(STAMINA_CONFIG.max, save.user.stamina + amount);
        getSession().markDirty();
    }

    /** 距下一点体力恢复的秒数（展示用） */
    static nextRecoverIn(save: SaveData): number {
        if (save.user.stamina >= STAMINA_CONFIG.max) return 0;
        const elapsed = Math.floor((Date.now() - save.user.staminaTs) / 1000);
        return Math.max(0, STAMINA_CONFIG.recoverSeconds - elapsed);
    }
}
