import { SaveData } from "../save/SaveData";
import { AchievementCfg } from "../data/GameConfig";
import { getSession } from "../platform/Session";

export type { AchievementCfg };

/** 成就进度快照（结算/养成变化后刷新） */
export interface AchievementProgress {
    achieved: boolean;
    claimed: boolean;
    current: number;
    target: number;
}

/**
 * 成就服务：根据存档计算各成就进度，达成后可领奖。
 * 正式环境成就判定与发奖由服务端复核（见 server AchievementService）。
 */
export class AchievementService {

    /** 计算当前指标值 */
    private static metric(save: SaveData, type: AchievementCfg["cond"]["type"]): number {
        switch (type) {
            case "stage_cleared":
                return Object.values(save.stages).filter((s) => s.cleared).length;
            case "hero_count":
                return save.heroes.length;
            case "total_stars":
                return Object.values(save.stages).reduce((sum, s) => sum + s.stars, 0);
            case "endless_wave":
                return (save as any).bestEndlessWave ?? 0;
            default:
                return 0;
        }
    }

    /** 全部成就进度 */
    static progress(save: SaveData, cfgs: AchievementCfg[]): (AchievementCfg & AchievementProgress)[] {
        const claimed = (save as any).claimedAch ?? {};
        return cfgs.map((cfg) => {
            const current = this.metric(save, cfg.cond.type);
            const achieved = current >= cfg.cond.target;
            return {
                ...cfg,
                achieved,
                claimed: !!claimed[cfg.achId],
                current,
                target: cfg.cond.target,
            };
        });
    }

    /** 领取成就奖励 */
    static claim(save: SaveData, cfg: AchievementCfg): { ok: boolean; reason?: string } {
        const current = this.metric(save, cfg.cond.type);
        if (current < cfg.cond.target) return { ok: false, reason: "条件未达成" };
        const claimed = (save as any).claimedAch ?? {};
        if (claimed[cfg.achId]) return { ok: false, reason: "已领取" };

        save.user.gold += cfg.reward.gold ?? 0;
        if (cfg.reward.soul) save.user.soul += cfg.reward.soul;
        if (cfg.reward.fragment) {
            const hero = save.heroes.find((h) => h.heroId === cfg.reward.fragment);
            if (hero) hero.frag += 10;
        }
        claimed[cfg.achId] = true;
        (save as any).claimedAch = claimed;
        getSession().markDirty();
        return { ok: true };
    }

    /** 记录无限波最佳波次（演武场结算后调用） */
    static recordEndlessWave(save: SaveData, wave: number): void {
        const best = Math.max((save as any).bestEndlessWave ?? 0, wave);
        (save as any).bestEndlessWave = best;
        getSession().markDirty();
    }
}
