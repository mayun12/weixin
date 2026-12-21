import { getPool } from "./db/pool";
import { getRedis, zsetKey, infoKey } from "./db/redis";
import { periodKey, RankPeriod } from "./db/rankPeriod";
import { RankEntry } from "./RankRepository";

/** 一条已结算的榜单记录（含名次） */
export interface RankRecord extends RankEntry {
    rankNo: number;
}

/**
 * 周期榜落库仓储：周期结束时把 Redis ZSET 固化到 MySQL `rank_record`。
 *  - settle：读取当前 ZSET 前 N 名，按名次 upsert 落库，随后清理该周期 key。
 *  - listRecords：回查历史榜单（结算后可读，不依赖 Redis 在线）。
 */
export class RankRecordRepository {

    /**
     * 固化指定榜单周期到数据库。
     * @param board 榜单类型
     * @param period 周期；不传则按当前时间取所属周期
     * @param limit 固化前 N 名（其余仅在内存榜保留）
     * @returns 落库条数
     */
    async settle(board: string, period: RankPeriod = "all", limit = 100): Promise<number> {
        const redis = await getRedis();
        const key = periodKey(period);
        const zk = zsetKey(board, period);
        const ik = infoKey(board, period);

        const rows = await redis.zRangeWithScores(zk, 0, limit - 1, { REV: true });
        const records: RankRecord[] = [];
        for (let i = 0; i < rows.length; i++) {
            const openid = String(rows[i].value);
            const infoRaw = await redis.hGet(ik, openid);
            const info = infoRaw ? JSON.parse(infoRaw) : {};
            records.push({
                openid,
                nickname: info.nickname ?? "侠客",
                score: rows[i].score,
                ext: info.ext,
                rankNo: i + 1,
            });
        }
        if (records.length === 0) return 0;

        const conn = await getPool().getConnection();
        try {
            for (const r of records) {
                await conn.execute(
                    `INSERT INTO rank_record
                       (board, period, period_key, openid, nickname, score, rank_no, ext, settled_at)
                     VALUES (?,?,?,?,?,?,?,?,?)
                     ON DUPLICATE KEY UPDATE
                       nickname=VALUES(nickname), score=VALUES(score),
                       rank_no=VALUES(rank_no), ext=VALUES(ext), settled_at=VALUES(settled_at)`,
                    [board, period, key, r.openid, r.nickname, r.score, r.rankNo,
                     JSON.stringify(r.ext ?? {}), Date.now()]
                );
            }
            // 落库完成后清理周期榜 key，避免跨周期残留
            await redis.del([zk, ik]);
            return records.length;
        } finally {
            conn.release();
        }
    }

    /** 回查历史结算榜单（按周期标识，默认当前周期） */
    async listRecords(board: string, period: RankPeriod = "all", key?: string): Promise<RankRecord[]> {
        const conn = await getPool().getConnection();
        const pKey = key ?? periodKey(period);
        try {
            const [rows] = await conn.execute(
                `SELECT openid, nickname, score, rank_no, ext
                   FROM rank_record
                  WHERE board=? AND period=? AND period_key=?
                  ORDER BY rank_no ASC`,
                [board, period, pKey]
            );
            return (rows as any[]).map((r) => ({
                openid: r.openid,
                nickname: r.nickname,
                score: Number(r.score),
                rankNo: Number(r.rank_no),
                ext: r.ext ?? undefined,
            }));
        } finally {
            conn.release();
        }
    }
}
