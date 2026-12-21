import { SaveData } from "../save/SaveData";
import { AchievementService, AchievementCfg } from "./AchievementService";
// AchievementCfg 类型由 AchievementService 转发自 GameConfig
import { GameConfig } from "../data/GameConfig";
import { getSession } from "../platform/Session";
import { getRemote } from "../platform/RemoteService";
import { sound } from "./SoundManager";

/**
 * 成就界面控制器：进度列表展示与领奖（在线走服务端复核，离线回退本地）。
 * 成就配置由 GameConfig 从 achievement_config 加载。
 */
export class AchievementUIController {
    private save: SaveData;
    constructor() { this.save = getSession().current(); }

    public list(): (AchievementCfg & { achieved: boolean; claimed: boolean; current: number; target: number })[] {
        return AchievementService.progress(this.save, GameConfig.allAchievements());
    }

    /** 在线走服务端成就领奖，离线回退本地 */
    public async claim(cfg: AchievementCfg) {
        const res = await getRemote().achievementClaim(cfg.achId);
        if (res.ok) { sound.play("reward"); this.save = getSession().current(); return { ok: true }; }
        if (res.reason === "离线模式") {
            const local = AchievementService.claim(this.save, cfg);
            if (local.ok) sound.play("reward");
            return local;
        }
        return { ok: false, reason: res.reason };
    }
}
