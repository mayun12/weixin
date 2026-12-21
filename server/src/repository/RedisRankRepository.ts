import { RankRepository, RankEntry } from "./RankRepository";
import { getRedis, zsetKey, infoKey } from "./db/redis";

/**
 * Redis ZSET 排行仓储：
 *  - ZADD 提交成绩；同成员取最高分（先查现有分数，更高才写）。
 *  - ZREVRANGE 取前 N（高分在前）；ZREVRANK 查名次（0 基，转 1 基）。
 *  - 昵称等展示信息写 Hash，避免 ZSET member 只存 openid 无法展示。
 * 周期（period）支持 daily/weekly/all，工厂或接口按周期传入。
 */
export class RedisRankRepository implements RankRepository {
    constructor(private period = "all") {}

    async submit(board: string, entry: RankEntry): Promise<number> {
        const redis = await getRedis();
        const zk = zsetKey(board, this.period);
        const ik = infoKey(board, this.period);

        // 取现有分数，取最高分
        const existing = await redis.zScore(zk, entry.openid);
        const prev = existing === null ? -Infinity : Number(existing);
        if (entry.score > prev) {
            await redis.zAdd(zk, [{ score: entry.score, value: entry.openid }]);
            await redis.hSet(ik, entry.openid, JSON.stringify({
                nickname: entry.nickname,
                ext: entry.ext ?? {},
            }));
        }
        const rank = await redis.zRevRank(zk, entry.openid);
        return rank === null ? 0 : rank + 1;
    }

    async list(board: string, limit: number): Promise<RankEntry[]> {
        const redis = await getRedis();
        const zk = zsetKey(board, this.period);
        const ik = infoKey(board, this.period);

        // 高分在前，取 0..limit-1，带分数
        const rows = await redis.zRangeWithScores(zk, 0, limit - 1, { REV: true });
        const entries: RankEntry[] = [];
        for (const row of rows) {
            const openid = String(row.value);
            const infoRaw = await redis.hGet(ik, openid);
            const info = infoRaw ? JSON.parse(infoRaw) : {};
            entries.push({
                openid,
                nickname: info.nickname ?? "侠客",
                score: row.score,
                ext: info.ext,
            });
        }
        return entries;
    }

    async rankOf(board: string, openid: string): Promise<number> {
        const redis = await getRedis();
        const rank = await redis.zRevRank(zsetKey(board, this.period), openid);
        return rank === null ? 0 : rank + 1;
    }

    /** 清空某榜（运营重置/周期切换时调用） */
    async clear(board: string): Promise<void> {
        const redis = await getRedis();
        await redis.del([zsetKey(board, this.period), infoKey(board, this.period)]);
    }
}
