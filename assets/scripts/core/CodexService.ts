import { GameConfig } from "../data/GameConfig";
import { SaveData } from "../save/SaveData";

/**
 * 图鉴服务：统计已解锁字将（拥有过即入图鉴），展示收集进度与缺失列表。
 * 图鉴数据可由 user_hero 聚合生成；这里基于存档实时计算。
 */
export class CodexService {

    /** 已解锁 heroId 集合 */
    static unlockedSet(save: SaveData): Set<string> {
        return new Set(save.heroes.map((h) => h.heroId));
    }

    /** 图鉴进度：已解锁 / 总数（总量取配置表全量字将） */
    static progress(save: SaveData): { unlocked: number; total: number; rate: number } {
        const all = GameConfig.allHeroes();
        const unlocked = this.unlockedSet(save).size;
        return {
            unlocked,
            total: all.length,
            rate: all.length ? Math.round((unlocked / all.length) * 100) : 0,
        };
    }

    /** 图鉴条目（含未解锁占位，未解锁置灰）：遍历配置表生成 */
    static entries(save: SaveData) {
        const unlocked = this.unlockedSet(save);
        return GameConfig.allHeroes().map((cfg) => ({
            heroId: cfg.heroId,
            name: cfg.name,
            glyph: cfg.glyph,
            quality: cfg.quality,
            job: cfg.job,
            camp: cfg.camp,
            unlocked: unlocked.has(cfg.heroId),
        }));
    }
}
