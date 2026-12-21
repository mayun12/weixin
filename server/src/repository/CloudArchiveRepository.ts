import { PlayerArchive } from "../types";
import { ArchiveRepository, MergeResult, mergeArchives } from "./ArchiveRepository";

/**
 * 微信云开发存档仓储骨架。
 *
 * 云数据库集合（与 MySQL 表一一对应）：
 *  - archive_user    主档：openid / 昵称头像 / 货币体力 / 段位 / 签到 / 活动 / 成就 / 保底
 *  - archive_hero    字将：openid + heroUid 唯一
 *  - archive_equip   装备：openid + equipUid 唯一
 *  - archive_stage    关卡进度：openid + stageId 唯一
 *
 * 接入说明：
 *  - 云函数内 `const db = cloud.database()`；自建服务需先 `cloud.init({env})`。
 *  - 下方 `db` 为占位客户端，方法签名与云数据库一致；落地时替换为真实 cloud db。
 *  - 合并规则复用 mergeArchives，资源类以服务端为准，集合类按主键 upsert。
 */

/** 云数据库文档占位结构（与集合字段映射对齐） */
interface UserDoc {
    _openid: string;
    nickname: string; avatar: string;
    level: number; rank: string; rankExp: number;
    gold: number; stamina: number; staminaTs: number; soul: number;
    team: string[];
    drawPity: { epic: number; legend: number };
    signIn?: unknown; activities?: unknown; claimedAch?: unknown;
    bestEndlessWave: number;
    version: number;
    updatedAt: number;
}

interface HeroDoc { _openid: string; heroUid: string; heroId: string; star: number; level: number; frag: number; skillLv: number; equipped: HeroRecordEquipped; power: number; locked: boolean }
interface EquipDoc { _openid: string; equipUid: string; equipId: string; slot: string; quality: string; level: number; attrs: unknown[]; boundHero: string | null }
interface StageDoc { _openid: string; stageId: string; stars: number; cleared: boolean; attempts: number }
type HeroRecordEquipped = { weapon: string | null; armor: string | null; accessory: string | null };

/** 云数据库客户端占位：真实环境由 cloud.database() 注入 */
type CloudDb = {
    collection(name: string): {
        where(cond: Record<string, unknown>): Promise<{ data: any[] }>;
        doc(id: string): { get(): Promise<{ data: any }>; update(data: Record<string, unknown>): Promise<void> };
        add(data: Record<string, unknown>): Promise<{ _id: string }>;
        update(query: Record<string, unknown>, data: Record<string, unknown>): Promise<void>;
        remove(query: Record<string, unknown>): Promise<void>;
    };
};

export class CloudArchiveRepository implements ArchiveRepository {
    constructor(private db?: CloudDb) {}

    async get(openid: string): Promise<PlayerArchive | null> {
        if (!this.db) return null; // 未注入云数据库客户端时按无存档处理
        const c = this.db.collection;

        const userRes = await c("archive_user").where({ _openid: openid });
        if (userRes.data.length === 0) return null;
        const user = userRes.data[0] as UserDoc;

        const heroes = (await c("archive_hero").where({ _openid: openid })).data as HeroDoc[];
        const equips = (await c("archive_equip").where({ _openid: openid })).data as EquipDoc[];
        const stages = (await c("archive_stage").where({ _openid: openid })).data as StageDoc[];

        return this.assemble(user, heroes, equips, stages);
    }

    async save(archive: PlayerArchive): Promise<void> {
        if (!this.db) return;
        archive.updatedAt = Date.now();
        archive.version = (archive.version ?? 0) + 1;
        const db = this.db;

        // 主档 upsert（按 _openid）
        await this.upsertUser(db, archive);
        await this.syncChildren(db, archive);
    }

    async merge(openid: string, incoming: PlayerArchive): Promise<MergeResult> {
        const server = (await this.get(openid)) ?? incoming;
        const result = mergeArchives(server, incoming);
        if (!result.conflict) await this.save(result.archive);
        return result;
    }

    // ===== 组装 =====
    private assemble(u: UserDoc, heroes: HeroDoc[], equips: EquipDoc[], stages: StageDoc[]): PlayerArchive {
        return {
            user: {
                openid: u._openid, nickname: u.nickname, avatar: u.avatar,
                level: u.level, rank: u.rank, rankExp: u.rankExp,
                gold: u.gold, stamina: u.stamina, staminaTs: u.staminaTs, soul: u.soul,
                team: u.team ?? [],
            },
            heroes: heroes.map((h) => ({
                heroUid: h.heroUid, heroId: h.heroId, star: h.star, level: h.level,
                frag: h.frag, skillLv: h.skillLv, equipped: h.equipped, power: h.power, locked: h.locked,
            })),
            equips: equips.map((e) => ({
                equipUid: e.equipUid, equipId: e.equipId, slot: e.slot,
                quality: e.quality, level: e.level, boundHero: e.boundHero,
            })),
            stages: stages.reduce<Record<string, { stars: number; cleared: boolean; attempts: number }>>((acc, s) => {
                acc[s.stageId] = { stars: s.stars, cleared: s.cleared, attempts: s.attempts };
                return acc;
            }, {}),
            drawPity: u.drawPity ?? { epic: 0, legend: 0 },
            version: u.version ?? 1,
            updatedAt: u.updatedAt,
            ...(u.signIn ? { signIn: u.signIn as PlayerArchive["signIn"] } : {}),
            ...(u.activities ? { activities: u.activities as PlayerArchive["activities"] } : {}),
            ...(u.claimedAch ? { claimedAch: u.claimedAch as PlayerArchive["claimedAch"] } : {}),
            bestEndlessWave: u.bestEndlessWave,
        };
    }

    // ===== 写库 =====
    private async upsertUser(db: CloudDb, a: PlayerArchive): Promise<void> {
        const ext = a as any;
        const doc: Record<string, unknown> = {
            _openid: a.user.openid,
            nickname: a.user.nickname, avatar: a.user.avatar,
            level: a.user.level, rank: a.user.rank, rankExp: a.user.rankExp,
            gold: a.user.gold, stamina: a.user.stamina, staminaTs: a.user.staminaTs, soul: a.user.soul,
            team: a.user.team,
            drawPity: a.drawPity ?? { epic: 0, legend: 0 },
            signIn: ext.signIn ?? null, activities: ext.activities ?? null, claimedAch: ext.claimedAch ?? null,
            bestEndlessWave: ext.bestEndlessWave ?? 0,
            version: a.version,
            updatedAt: a.updatedAt,
        };
        const existing = await db.collection("archive_user").where({ _openid: a.user.openid });
        if (existing.data.length > 0) {
            await db.collection("archive_user").update({ _openid: a.user.openid }, doc);
        } else {
            await db.collection("archive_user").add(doc);
        }
    }

    private async syncChildren(db: CloudDb, a: PlayerArchive): Promise<void> {
        // 字将：按 heroUid upsert，再清理存档中已移除的字将
        const heroKeep = a.heroes.map((h) => h.heroUid);
        for (const h of a.heroes) {
            const hit = await db.collection("archive_hero").where({ _openid: a.user.openid, heroUid: h.heroUid });
            const doc = {
                _openid: a.user.openid, heroUid: h.heroUid, heroId: h.heroId, star: h.star,
                level: h.level, frag: h.frag, skillLv: h.skillLv, equipped: h.equipped,
                power: h.power, locked: h.locked,
            };
            if (hit.data.length > 0) {
                await db.collection("archive_hero").update({ _openid: a.user.openid, heroUid: h.heroUid }, doc);
            } else {
                await db.collection("archive_hero").add(doc);
            }
        }
        await this.cleanupRemoved(db, "archive_hero", a.user.openid, "heroUid", heroKeep);

        // 装备：按 equipUid upsert，再清理已移除的装备
        const equipKeep = a.equips.map((e) => e.equipUid);
        for (const e of a.equips) {
            const hit = await db.collection("archive_equip").where({ _openid: a.user.openid, equipUid: e.equipUid });
            const doc = {
                _openid: a.user.openid, equipUid: e.equipUid, equipId: e.equipId, slot: e.slot,
                quality: e.quality, level: e.level, boundHero: e.boundHero,
            };
            if (hit.data.length > 0) {
                await db.collection("archive_equip").update({ _openid: a.user.openid, equipUid: e.equipUid }, doc);
            } else {
                await db.collection("archive_equip").add(doc);
            }
        }
        await this.cleanupRemoved(db, "archive_equip", a.user.openid, "equipUid", equipKeep);

        // 关卡：按 stageId upsert，星级/通关/尝试数取高
        for (const [stageId, rec] of Object.entries(a.stages)) {
            const hit = await db.collection("archive_stage").where({ _openid: a.user.openid, stageId });
            const doc = {
                _openid: a.user.openid, stageId, stars: rec.stars,
                cleared: rec.cleared, attempts: rec.attempts,
            };
            if (hit.data.length > 0) {
                await db.collection("archive_stage").update({ _openid: a.user.openid, stageId }, doc);
            } else {
                await db.collection("archive_stage").add(doc);
            }
        }
    }

    /** 删除集合中不属于 keep 列表的记录（存档移除项清理） */
    private async cleanupRemoved(db: CloudDb, collection: string, openid: string, field: string, keep: string[]): Promise<void> {
        const res = await db.collection(collection).where({ _openid: openid });
        for (const row of res.data) {
            const uid = row[field];
            if (!keep.includes(uid)) {
                await db.collection(collection).remove({ _openid: openid, [field]: uid });
            }
        }
    }
}
