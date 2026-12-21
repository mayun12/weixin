import { PlayerArchive, HeroRecord, StageRecord } from "./types";

/**
 * 存档存储抽象骨架：MVP 用内存 Map 演示，正式环境替换为云开发数据库或 MySQL。
 * 所有写操作经过本类，便于加事务、原子扣减与审计。
 */
export class ArchiveStore {
    private static archives = new Map<string, PlayerArchive>();

    static get(openid: string): PlayerArchive | undefined {
        return this.archives.get(openid);
    }

    static save(archive: PlayerArchive): void {
        archive.updatedAt = Date.now();
        archive.version = (archive.version ?? 0) + 1;
        this.archives.set(archive.user.openid, archive);
    }

    /** 新玩家默认存档 */
    static defaultArchive(openid: string): PlayerArchive {
        return {
            user: {
                openid, nickname: "", avatar: "", level: 1, rank: "wu_zhang", rankExp: 0,
                gold: 1200, stamina: 30, staminaTs: Date.now(), soul: 30, team: [],
            },
            heroes: [],
            equips: [],
            stages: {},
            drawPity: { epic: 0, legend: 0 },
            version: 1,
            updatedAt: Date.now(),
        };
    }

    /** 原子扣减货币（并发安全骨架：实际用数据库事务/条件更新） */
    static deductCurrency(archive: PlayerArchive, currency: "gold" | "soul" | "stamina", amount: number): boolean {
        const bal = archive.user[currency];
        if (bal < amount) return false;
        archive.user[currency] = bal - amount;
        return true;
    }

    static addCurrency(archive: PlayerArchive, currency: "gold" | "soul" | "stamina", amount: number): void {
        archive.user[currency] += amount;
    }

    static upsertHero(archive: PlayerArchive, hero: HeroRecord): void {
        const idx = archive.heroes.findIndex((h) => h.heroUid === hero.heroUid);
        if (idx >= 0) archive.heroes[idx] = hero;
        else archive.heroes.push(hero);
    }

    static updateStage(archive: PlayerArchive, stageId: string, rec: StageRecord): void {
        archive.stages[stageId] = rec;
    }
}
