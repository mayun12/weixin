import { SaveData } from "../save/SaveData";
import { ActivityService, ActivityCfg } from "./ActivityService";
import { GameConfig } from "../data/GameConfig";
import { getSession } from "../platform/Session";
import { getRemote } from "../platform/RemoteService";
import { sound } from "./SoundManager";

/**
 * 活动界面控制器：活动卡片状态（进行中/进度/可领奖/已结束）与领奖按钮。
 * 活动配置由 GameConfig 从 activity_config 加载。
 */
export class ActivityUIController {
    private save: SaveData;
    constructor() { this.save = getSession().current(); }

    public cards() {
        return GameConfig.allActivities().map((cfg) => ({
            cfg,
            status: ActivityService.status(this.save, cfg),
        }));
    }

    /** 在线走服务端活动领奖，离线回退本地 */
    public async claim(cfg: ActivityCfg) {
        const res = await getRemote().activityClaim(cfg.activityId);
        if (res.ok) { sound.play("reward"); this.save = getSession().current(); return { ok: true }; }
        if (res.reason === "离线模式") {
            const local = ActivityService.claim(this.save, cfg);
            if (local.ok) sound.play("reward");
            return local;
        }
        return { ok: false, reason: res.reason };
    }
}
