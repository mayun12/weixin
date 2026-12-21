import { ArchiveStore } from "./ArchiveStore";
import { PlayerArchive } from "./types";

/** 服务端成就配置（与客户端 achievement_config 对齐，服务端留存权威版本） */
interface AchCfg {
    achId: string; cond: { type: "stage_cleared" | "hero_count" | "total_stars" | "endless_wave"; target: number };
    reward: { gold?: number; soul?: number; fragment?: string };
}

const ACHIEVEMENTS: AchCfg[] = [
    { achId: "first_blood", cond: { type: "stage_cleared", target: 1 }, reward: { gold: 100, soul: 5 } },
    { achId: "collector_5", cond: { type: "hero_count", target: 5 }, reward: { gold: 200, soul: 10 } },
    { achId: "star_10", cond: { type: "total_stars", target: 10 }, reward: { soul: 15 } },
    { achId: "endless_10", cond: { type: "endless_wave", target: 10 }, reward: { gold: 300, soul: 10 } },
];

/**
 * 服务端成就：指标按存档重算，达成后才发奖，防本地伪造成就领奖。
 */
export class AchievementService {

    private static metric(archive: PlayerArchive, type: string): number {
        switch (type) {
            case "stage_cleared": return Object.values(archive.stages).filter((s) => s.cleared).length;
            case "hero_count": return archive.heroes.length;
            case "total_stars": return Object.values(archive.stages).reduce((sum, s) => sum + s.stars, 0);
            case "endless_wave": return (archive as any).bestEndlessWave ?? 0;
            default: return 0;
        }
    }

    /** 领取成就奖励 */
    static claim(archive: PlayerArchive, achId: string): { ok: boolean; message: string } {
        const cfg = ACHIEVEMENTS.find((a) => a.achId === achId);
        if (!cfg) return { ok: false, message: "成就不存在" };

        const claimed = (archive as any).claimedAch ?? {};
        if (claimed[achId]) return { ok: false, message: "已领取" };

        const current = this.metric(archive, cfg.cond.type);
        if (current < cfg.cond.target) return { ok: false, message: "条件未达成" };

        archive.user.gold += cfg.reward.gold ?? 0;
        if (cfg.reward.soul) archive.user.soul += cfg.reward.soul;
        if (cfg.reward.fragment) {
            const hero = archive.heroes.find((h) => h.heroId === cfg.reward.fragment);
            if (hero) hero.frag += 10;
        }
        claimed[achId] = true;
        (archive as any).claimedAch = claimed;
        ArchiveStore.save(archive);
        return { ok: true, message: "ok" };
    }

    /** 成就进度列表（服务端口径） */
    static list(archive: PlayerArchive) {
        const claimed = (archive as any).claimedAch ?? {};
        return ACHIEVEMENTS.map((a) => {
            const current = this.metric(archive, a.cond.type);
            return {
                achId: a.achId, target: a.cond.target, current,
                achieved: current >= a.cond.target, claimed: !!claimed[a.achId],
            };
        });
    }
}
