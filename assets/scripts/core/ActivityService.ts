import { SaveData } from "../save/SaveData";
import { ActivityCfg } from "../data/GameConfig";
import { getSession } from "../platform/Session";

export type { ActivityCfg };

interface ActivityState { joined: boolean; progress: number; claimed: boolean }

/**
 * 活动服务：活动参与进度与领奖状态。活动配置可由服务端/热更新下发；
 * 正式环境领奖由服务端校验活动有效期与进度后发奖。
 */
export class ActivityService {

    private static state(save: SaveData, activityId: string): ActivityState {
        const map = (save as any).activities ?? {};
        return map[activityId] ?? { joined: false, progress: 0, claimed: false };
    }

    /** 活动是否在有效期 */
    static valid(cfg: ActivityCfg, now = Date.now()): boolean {
        return now >= cfg.startAt && now <= cfg.endAt;
    }

    /** 上报进度（完成任务/登录时累加） */
    static addProgress(save: SaveData, activityId: string, step = 1): void {
        const map = (save as any).activities ?? {};
        const st = map[activityId] ?? { joined: true, progress: 0, claimed: false };
        st.joined = true;
        st.progress += step;
        map[activityId] = st;
        (save as any).activities = map;
        getSession().markDirty();
    }

    /** 领取活动奖励 */
    static claim(save: SaveData, cfg: ActivityCfg): { ok: boolean; reason?: string } {
        if (!this.valid(cfg)) return { ok: false, reason: "活动未开始或已结束" };
        const st = this.state(save, cfg.activityId);
        if (st.progress < cfg.target) return { ok: false, reason: "进度未达成" };
        if (st.claimed) return { ok: false, reason: "已领取" };

        save.user.gold += cfg.reward.gold ?? 0;
        if (cfg.reward.soul) save.user.soul += cfg.reward.soul;
        if (cfg.reward.stamina) save.user.stamina += cfg.reward.stamina;
        if (cfg.reward.fragment) {
            const hero = save.heroes.find((h) => h.heroId === cfg.reward.fragment);
            if (hero) hero.frag += 10;
        }
        st.claimed = true;
        const map = (save as any).activities ?? {};
        map[cfg.activityId] = st;
        (save as any).activities = map;
        getSession().markDirty();
        return { ok: true };
    }

    static status(save: SaveData, cfg: ActivityCfg) {
        const st = this.state(save, cfg.activityId);
        return { ...st, valid: this.valid(cfg), done: st.progress >= cfg.target };
    }
}
