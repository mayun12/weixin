import { ArchiveStore } from "./ArchiveStore";
import { PlayerArchive, HeroRecord } from "./types";

/** 卡池权重（服务端留存一份，客户端仅展示公示概率） */
interface ServerEntry { heroId: string; weight: number; quality: "green" | "blue" | "yellow" | "red"; frag: number }

const SERVER_POOL: { entries: ServerEntry[]; pityEpic: number; pityLegend: number; singleCost: number; tenCost: number } = {
    singleCost: 10,
    tenCost: 90,
    pityEpic: 30,
    pityLegend: 80,
    entries: [
        { heroId: "hero_lv", weight: 5500, quality: "green", frag: 1 },
        { heroId: "hero_liu", weight: 1200, quality: "yellow", frag: 20 },
        { heroId: "hero_zhang", weight: 300, quality: "red", frag: 10 },
    ],
};

export interface ServerDrawItem { heroId: string; quality: string; isNew: boolean; fragment: number }
export interface ServerDrawResult { ok: boolean; message: string; items: ServerDrawItem[]; cost: number }

/**
 * 服务端抽卡：概率、保底、发奖全部在服务端完成，客户端只提交抽卡次数。
 * 防止客户端篡改概率与保底计数。
 */
export class DrawService {
    static draw(archive: PlayerArchive, times: 1 | 10): ServerDrawResult {
        const cost = times === 1 ? SERVER_POOL.singleCost : SERVER_POOL.tenCost;
        if (!ArchiveStore.deductCurrency(archive, "soul", cost)) {
            return { ok: false, message: "将魂不足", items: [], cost: 0 };
        }

        const pity = archive.drawPity;
        const items: ServerDrawItem[] = [];

        for (let i = 0; i < times; i++) {
            const entry = this.roll(archive);
            pity.epic += 1;
            pity.legend += 1;

            const owned = archive.heroes.find((h) => h.heroId === entry.heroId);
            const fragment = entry.frag;
            const isNew = !owned;

            if (owned) {
                owned.frag += fragment;
            } else {
                const hero: HeroRecord = {
                    heroUid: `h_${Date.now()}_${i}`,
                    heroId: entry.heroId, star: 1, level: 1, frag: entry.quality === "green" ? 0 : fragment,
                    skillLv: 1, equipped: { weapon: null, armor: null, accessory: null },
                    power: 0, locked: false,
                };
                archive.heroes.push(hero);
            }
            items.push({ heroId: entry.heroId, quality: entry.quality, isNew, fragment });
        }

        ArchiveStore.save(archive);
        return { ok: true, message: "ok", items, cost };
    }

    private static roll(archive: PlayerArchive): ServerEntry {
        const pity = archive.drawPity;
        let pool = SERVER_POOL.entries;

        if (pity.legend >= SERVER_POOL.pityLegend) {
            pool = pool.filter((e) => e.quality === "red");
            pity.legend = 0;
        } else if (pity.epic >= SERVER_POOL.pityEpic) {
            pool = pool.filter((e) => e.quality === "yellow" || e.quality === "red");
            pity.epic = 0;
        }
        if (pool.length === 0) pool = SERVER_POOL.entries;

        const total = pool.reduce((s, e) => s + e.weight, 0);
        let r = Math.random() * total;
        for (const e of pool) {
            r -= e.weight;
            if (r <= 0) return e;
        }
        return pool[pool.length - 1];
    }
}
