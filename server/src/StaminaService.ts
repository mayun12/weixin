import { PlayerArchive } from "./types";

export const STAMINA_CFG = { max: 30, recoverSeconds: 6 * 60 };

/** 服务端体力：登录/同步时做离线恢复复核，避免本地篡改体力 */
export class StaminaService {

    static recover(archive: PlayerArchive): void {
        const now = Date.now();
        const elapsed = Math.floor((now - archive.user.staminaTs) / 1000);
        if (archive.user.stamina < STAMINA_CFG.max && elapsed >= STAMINA_CFG.recoverSeconds) {
            const gained = Math.floor(elapsed / STAMINA_CFG.recoverSeconds);
            archive.user.stamina = Math.min(STAMINA_CFG.max, archive.user.stamina + gained);
            archive.user.staminaTs = now - (elapsed % STAMINA_CFG.recoverSeconds) * 1000;
        } else if (archive.user.stamina >= STAMINA_CFG.max) {
            archive.user.staminaTs = now;
        }
    }

    /** 原子扣减体力，不足返回 false */
    static consume(archive: PlayerArchive, amount: number): boolean {
        if (archive.user.stamina < amount) return false;
        archive.user.stamina -= amount;
        if (archive.user.stamina < STAMINA_CFG.max) archive.user.staminaTs = Date.now();
        return true;
    }

    static add(archive: PlayerArchive, amount: number): void {
        archive.user.stamina = Math.min(STAMINA_CFG.max, archive.user.stamina + amount);
    }
}
