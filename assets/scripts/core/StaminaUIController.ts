import { SaveData } from "../save/SaveData";
import { StaminaService, STAMINA_CONFIG } from "./StaminaService";
import { getSession } from "../platform/Session";

/**
 * 体力界面控制器：当前/上限、下一点恢复倒计时（分:秒）、补充按钮状态。
 */
export class StaminaUIController {
    private save: SaveData;
    constructor() { this.save = getSession().current(); }

    public info() {
        const sec = StaminaService.nextRecoverIn(this.save);
        return {
            current: this.save.user.stamina,
            max: STAMINA_CONFIG.max,
            full: this.save.user.stamina >= STAMINA_CONFIG.max,
            countdown: this.format(sec),
        };
    }

    private format(sec: number): string {
        if (sec <= 0) return "--:--";
        const m = Math.floor(sec / 60);
        const s = sec % 60;
        return `${m}:${s.toString().padStart(2, "0")}`;
    }
}
