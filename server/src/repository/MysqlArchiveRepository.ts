import { ResultSetHeader, RowDataPacket, PoolConnection } from "mysql2/promise";
import { PlayerArchive, HeroRecord, StageRecord, EquipRecord, SignInRecord } from "../types";
import { ArchiveRepository, MergeResult, mergeArchives } from "./ArchiveRepository";
import { getPool, withTransaction } from "./db/pool";

/** 库表行结构（与 schema.sql 对齐） */
interface UserRow extends RowDataPacket {
    openid: string; nickname: string; avatar: string; level: number; rank: string;
    rank_exp: number; gold: number; stamina: number; stamina_ts: number; soul: number;
    team: string | null; draw_pity: string | null; sign_in: string | null;
    activities: string | null; claimed_ach: string | null; best_endless_wave: number;
    version: number; created_at: number; updated_at: number;
}
interface HeroRow extends RowDataPacket {
    hero_uid: string; hero_id: string; star: number; level: number; frag: number;
    skill_lv: number; equipped: string | null; power: number; locked: number;
}
interface EquipRow extends RowDataPacket {
    equip_uid: string; equip_id: string; slot: string; quality: string; level: number;
    attrs: string | null; bound_hero: string | null;
}
interface StageRow extends RowDataPacket {
    stage_id: string; stars: number; best_hp_rate: number; cleared: number;
    attempts: number; reward_claimed: string | null;
}

/**
 * MySQL 存档仓储：user 主档 + user_hero / user_equip / user_stage 拆表。
 * 读取时多表组装为 PlayerArchive；写入在事务内按主键 upsert。
 */
export class MysqlArchiveRepository implements ArchiveRepository {

    async get(openid: string): Promise<PlayerArchive | null> {
        const pool = getPool();
        const [users] = await pool.query<UserRow[]>("SELECT * FROM user WHERE openid = ?", [openid]);
        if (users.length === 0) return null;
        const user = users[0];

        const [heroRows] = await pool.query<HeroRow[]>("SELECT * FROM user_hero WHERE openid = ?", [openid]);
        const [equipRows] = await pool.query<EquipRow[]>("SELECT * FROM user_equip WHERE openid = ?", [openid]);
        const [stageRows] = await pool.query<StageRow[]>("SELECT * FROM user_stage WHERE openid = ?", [openid]);

        return this.assemble(user, heroRows, equipRows, stageRows);
    }

    async save(archive: PlayerArchive): Promise<void> {
        await withTransaction(async (conn) => {
            await this.upsertUser(conn, archive);
            await this.syncHeroes(conn, archive);
            await this.syncEquips(conn, archive);
            await this.syncStages(conn, archive);
        });
    }

    async merge(openid: string, incoming: PlayerArchive): Promise<MergeResult> {
        const server = (await this.get(openid)) ?? incoming;
        const result = mergeArchives(server, incoming);
        if (!result.conflict) await this.save(result.archive);
        return result;
    }

    // ===== 组装 =====
    private assemble(u: UserRow, heroes: HeroRow[], equips: EquipRow[], stages: StageRow[]): PlayerArchive {
        const parseJson = <T>(raw: string | null): T | undefined => (raw ? JSON.parse(raw) : undefined);
        return {
            user: {
                openid: u.openid, nickname: u.nickname, avatar: u.avatar,
                level: u.level, rank: u.rank, rankExp: u.rank_exp,
                gold: u.gold, stamina: u.stamina, staminaTs: u.stamina_ts, soul: u.soul,
                team: parseJson<string[]>(u.team) ?? [],
            },
            heroes: heroes.map((h): HeroRecord => ({
                heroUid: h.hero_uid, heroId: h.hero_id, star: h.star, level: h.level,
                frag: h.frag, skillLv: h.skill_lv,
                equipped: parseJson<HeroRecord["equipped"]>(h.equipped) ?? { weapon: null, armor: null, accessory: null },
                power: h.power, locked: h.locked === 1,
            })),
            equips: equips.map((e): EquipRecord => ({
                equipUid: e.equip_uid, equipId: e.equip_id, slot: e.slot,
                quality: e.quality, level: e.level, boundHero: e.bound_hero,
            })),
            stages: stages.reduce<Record<string, StageRecord>>((acc, s) => {
                acc[s.stage_id] = { stars: s.stars, cleared: s.cleared === 1, attempts: s.attempts };
                return acc;
            }, {}),
            drawPity: parseJson(u.draw_pity) ?? { epic: 0, legend: 0 },
            version: u.version ?? 1,
            updatedAt: u.updated_at,
            // 扩展字段挂到 archive 上
            ...(parseJson(u.sign_in) ? { signIn: parseJson<SignInRecord>(u.sign_in) } : {}),
            ...(parseJson(u.activities) ? { activities: parseJson<NonNullable<PlayerArchive["activities"]>>(u.activities) } : {}),
            ...(parseJson(u.claimed_ach) ? { claimedAch: parseJson<NonNullable<PlayerArchive["claimedAch"]>>(u.claimed_ach) } : {}),
            bestEndlessWave: u.best_endless_wave,
        };
    }

    // ===== 写库 =====
    private async upsertUser(conn: PoolConnection, a: PlayerArchive): Promise<void> {
        const ext = a as any;
        await conn.query<ResultSetHeader>(
            `INSERT INTO user
               (openid,nickname,avatar,level,rank,rank_exp,gold,stamina,stamina_ts,soul,team,
                draw_pity,sign_in,activities,claimed_ach,best_endless_wave,version,created_at,updated_at)
             VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)
             ON DUPLICATE KEY UPDATE
               nickname=VALUES(nickname),avatar=VALUES(avatar),level=VALUES(level),rank=VALUES(rank),
               rank_exp=VALUES(rank_exp),gold=VALUES(gold),stamina=VALUES(stamina),stamina_ts=VALUES(stamina_ts),
               soul=VALUES(soul),team=VALUES(team),draw_pity=VALUES(draw_pity),sign_in=VALUES(sign_in),
               activities=VALUES(activities),claimed_ach=VALUES(claimed_ach),
               best_endless_wave=VALUES(best_endless_wave),version=VALUES(version),updated_at=VALUES(updated_at)`,
            [
                a.user.openid, a.user.nickname, a.user.avatar, a.user.level, a.user.rank, a.user.rankExp,
                a.user.gold, a.user.stamina, a.user.staminaTs, a.user.soul, JSON.stringify(a.user.team),
                JSON.stringify(a.drawPity ?? { epic: 0, legend: 0 }),
                JSON.stringify(ext.signIn ?? null), JSON.stringify(ext.activities ?? null),
                JSON.stringify(ext.claimedAch ?? null), ext.bestEndlessWave ?? 0,
                a.version, a.updatedAt, a.updatedAt,
            ],
        );
    }

    private async syncHeroes(conn: PoolConnection, a: PlayerArchive): Promise<void> {
        // 增量 upsert：按 hero_uid 唯一键写入；再清理存档中已移除的字将
        for (const h of a.heroes) {
            await conn.query<ResultSetHeader>(
                `INSERT INTO user_hero
                   (openid,hero_uid,hero_id,star,level,frag,skill_lv,equipped,power,locked,updated_at)
                 VALUES (?,?,?,?,?,?,?,?,?,?,?)
                 ON DUPLICATE KEY UPDATE
                   hero_id=VALUES(hero_id),star=VALUES(star),level=VALUES(level),frag=VALUES(frag),
                   skill_lv=VALUES(skill_lv),equipped=VALUES(equipped),power=VALUES(power),
                   locked=VALUES(locked),updated_at=VALUES(updated_at)`,
                [
                    a.user.openid, h.heroUid, h.heroId, h.star, h.level, h.frag, h.skillLv,
                    JSON.stringify(h.equipped), h.power, h.locked ? 1 : 0, a.updatedAt,
                ],
            );
        }
        const keep = a.heroes.map((h) => h.heroUid);
        if (keep.length === 0) {
            await conn.query("DELETE FROM user_hero WHERE openid = ?", [a.user.openid]);
        } else {
            const placeholders = keep.map(() => "?").join(",");
            await conn.query(
                `DELETE FROM user_hero WHERE openid = ? AND hero_uid NOT IN (${placeholders})`,
                [a.user.openid, ...keep],
            );
        }
    }

    private async syncEquips(conn: PoolConnection, a: PlayerArchive): Promise<void> {
        // 增量 upsert：按 equip_uid 唯一键写入；再清理存档中已移除的装备
        for (const e of a.equips) {
            await conn.query<ResultSetHeader>(
                `INSERT INTO user_equip
                   (openid,equip_uid,equip_id,slot,quality,level,attrs,bound_hero,updated_at)
                 VALUES (?,?,?,?,?,?,?,?,?)
                 ON DUPLICATE KEY UPDATE
                   equip_id=VALUES(equip_id),slot=VALUES(slot),quality=VALUES(quality),
                   level=VALUES(level),attrs=VALUES(attrs),bound_hero=VALUES(bound_hero),updated_at=VALUES(updated_at)`,
                [
                    a.user.openid, e.equipUid, e.equipId, e.slot, e.quality, e.level,
                    JSON.stringify((e as unknown as { attrs?: unknown[] }).attrs ?? []), e.boundHero, a.updatedAt,
                ],
            );
        }
        const keep = a.equips.map((e) => e.equipUid);
        if (keep.length === 0) {
            await conn.query("DELETE FROM user_equip WHERE openid = ?", [a.user.openid]);
        } else {
            const placeholders = keep.map(() => "?").join(",");
            await conn.query(
                `DELETE FROM user_equip WHERE openid = ? AND equip_uid NOT IN (${placeholders})`,
                [a.user.openid, ...keep],
            );
        }
    }

    private async syncStages(conn: PoolConnection, a: PlayerArchive): Promise<void> {
        for (const [stageId, rec] of Object.entries(a.stages)) {
            await conn.query<ResultSetHeader>(
                `INSERT INTO user_stage (openid,stage_id,stars,cleared,attempts)
                 VALUES (?,?,?,?,?)
                 ON DUPLICATE KEY UPDATE
                   stars=GREATEST(stars,VALUES(stars)),cleared=GREATEST(cleared,VALUES(cleared)),
                   attempts=GREATEST(attempts,VALUES(attempts))`,
                [a.user.openid, stageId, rec.stars, rec.cleared ? 1 : 0, rec.attempts],
            );
        }
    }
}
