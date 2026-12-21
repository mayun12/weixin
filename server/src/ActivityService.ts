import { ArchiveStore } from "./ArchiveStore";
import { PlayerArchive } from "./types";

interface ActCfg {
    activityId: string; target: number;
    reward: { gold?: number; soul?: number; fragment?: string; stamina?: number };
    startAt: number; endAt: number;
}

/** 服务端活动配置（与客户端 activity_config 对齐；正式由运营后台/配置表下发） */
const ACTIVITIES: ActCfg[] = [
    { activityId: "act_login_7d", target: 7, reward: { gold: 300, soul: 20 }, startAt: 0, endAt: 4102415999000 },
    { activityId: "act_stage_clear", target: 3, reward: { stamina: 12, gold: 150 }, startAt: 0, endAt: 4102415999000 },
    { activityId: "act_endless", target: 10, reward: { soul: 15 }, startAt: 0, endAt: 4102415999000 },
];

interface ActState { progress: number; claimed: boolean }

/**
 * 服务端活动：有效期校验、进度与领奖状态服务端留存，奖励服务端发放。
 */
export class ActivityService {

    private static state(archive: PlayerArchive, id: string): ActState {
        const map = (archive as any).activities ?? {};
        return map[id] ?? { progress: 0, claimed: false };
    }

    static addProgress(archive: PlayerArchive, activityId: string, step = 1): void {
        const map = (archive as any).activities ?? {};
        const st = map[activityId] ?? { progress: 0, claimed: false };
        st.progress += step;
        map[activityId] = st;
        (archive as any).activities = map;
        ArchiveStore.save(archive);
    }

    static claim(archive: PlayerArchive, activityId: string): { ok: boolean; message: string } {
        const cfg = ACTIVITIES.find((a) => a.activityId === activityId);
        if (!cfg) return { ok: false, message: "活动不存在" };
        const now = Date.now();
        if (now < cfg.startAt || now > cfg.endAt) return { ok: false, message: "活动未开始或已结束" };

        const st = this.state(archive, activityId);
        if (st.progress < cfg.target) return { ok: false, message: "进度未达成" };
        if (st.claimed) return { ok: false, message: "已领取" };

        archive.user.gold += cfg.reward.gold ?? 0;
        if (cfg.reward.soul) archive.user.soul += cfg.reward.soul;
        if (cfg.reward.stamina) archive.user.stamina = Math.min(30, archive.user.stamina + cfg.reward.stamina);
        if (cfg.reward.fragment) {
            const hero = archive.heroes.find((h) => h.heroId === cfg.reward.fragment);
            if (hero) hero.frag += 10;
        }
        st.claimed = true;
        const map = (archive as any).activities ?? {};
        map[activityId] = st;
        (archive as any).activities = map;
        ArchiveStore.save(archive);
        return { ok: true, message: "ok" };
    }
}
