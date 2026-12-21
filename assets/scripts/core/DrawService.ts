import { PoolConfig, PoolEntry } from "../data/PoolConfig";
import { GameConfig } from "../data/GameConfig";
import { SaveData, HeroSave } from "../save/SaveData";
import { getSession } from "../platform/Session";

export interface DrawResultItem {
    heroId: string;
    quality: string;
    isNew: boolean;
    fragment: number;
}

export interface DrawOutcome {
    ok: boolean;
    reason?: string;
    items: DrawResultItem[];
    cost: number;
    pityEpic: number;
    pityLegend: number;
}

/** 抽卡状态（保底计数随存档持久化） */
interface DrawPity { epic: number; legend: number }

/**
 * 抽卡服务：权重随机 + 双保底。
 * 注意：MVP 骨架在本地演示概率与保底；正式环境抽卡必须由服务端执行并下发结果（见服务端接口骨架）。
 */
export class DrawService {
    public static draw(save: SaveData, pool: PoolConfig, times: 1 | 10): DrawOutcome {
        const cost = times === 1 ? pool.singleCost : pool.tenCost;
        if (save.user.soul < cost) return { ok: false, reason: "将魂不足", items: [], cost: 0, pityEpic: 0, pityLegend: 0 };

        const pity = this.readPity(save);
        const items: DrawResultItem[] = [];

        for (let i = 0; i < times; i++) {
            const entry = this.roll(pool, pity);
            pity.epic++;
            pity.legend++;

            const owned = save.heroes.find((h) => h.heroId === entry.heroId);
            const fragment = entry.isFragment ? entry.fragmentCount : 0;
            const isNew = !owned;

            if (owned) {
                owned.frag += fragment;
            } else if (!entry.isFragment) {
                const hero: HeroSave = {
                    heroUid: `h_${Date.now()}_${i}`,
                    heroId: entry.heroId, star: 1, level: 1, frag: 0, skillLv: 1,
                    equipped: { weapon: null, armor: null, accessory: null },
                    power: 0, locked: false,
                };
                save.heroes.push(hero);
            } else {
                // 未拥有且产出碎片：先建占位记录累计碎片
                const placeholder: HeroSave = {
                    heroUid: `h_frag_${entry.heroId}`,
                    heroId: entry.heroId, star: 0, level: 1, frag: fragment, skillLv: 1,
                    equipped: { weapon: null, armor: null, accessory: null },
                    power: 0, locked: false,
                };
                save.heroes.push(placeholder);
            }
            items.push({ heroId: entry.heroId, quality: entry.quality, isNew, fragment });
        }

        save.user.soul -= cost;
        this.writePity(save, pity);
        getSession().markDirty();
        return { ok: true, items, cost, pityEpic: pity.epic, pityLegend: pity.legend };
    }

    /** 权重抽取；保底命中时强制提升品质 */
    private static roll(pool: PoolConfig, pity: DrawPity): PoolEntry {
        const forceLegend = pity.legend >= pool.pityLegend;
        const forceEpic = pity.epic >= pool.pityEpic;

        let entries = pool.entries;
        if (forceLegend) {
            entries = pool.entries.filter((e) => e.quality === "red");
            pity.legend = 0;
        } else if (forceEpic) {
            entries = pool.entries.filter((e) => e.quality === "yellow" || e.quality === "red");
            pity.epic = 0;
        }
        if (entries.length === 0) entries = pool.entries;

        const total = entries.reduce((s, e) => s + e.weight, 0);
        let r = Math.random() * total;
        for (const e of entries) {
            r -= e.weight;
            if (r <= 0) return e;
        }
        return entries[entries.length - 1];
    }

    private static readPity(save: SaveData): DrawPity {
        const anySave = save as any;
        return anySave.drawPity ?? { epic: 0, legend: 0 };
    }

    private static writePity(save: SaveData, pity: DrawPity): void {
        (save as any).drawPity = pity;
    }

    /** 公示概率（展示用，按品质汇总权重） */
    public static publicRates(pool: PoolConfig): { quality: string; rate: number }[] {
        const total = pool.entries.reduce((s, e) => s + e.weight, 0);
        const agg: Record<string, number> = {};
        pool.entries.forEach((e) => { agg[e.quality] = (agg[e.quality] ?? 0) + e.weight; });
        return Object.entries(agg).map(([quality, w]) => ({
            quality, rate: Math.round((w / total) * 10000) / 100,
        }));
    }
}
