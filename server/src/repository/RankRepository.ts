/** 排行仓储接口：高层 Service 不关心底层是内存数组还是 Redis ZSET。 */
export interface RankEntry { openid: string; nickname: string; score: number; ext?: Record<string, unknown> }

export interface RankRepository {
    /** 提交成绩，同 openid 取最高分；返回名次 */
    submit(board: string, entry: RankEntry): Promise<number>;
    /** 取前 limit 名 */
    list(board: string, limit: number): Promise<RankEntry[]>;
    /** 查询名次（从 1 开始，未上榜返回 0） */
    rankOf(board: string, openid: string): Promise<number>;
}

/**
 * 内存排行仓储演示：有序数组。落地 6.2 可换 Redis ZSET：
 *   ZADD board:period score openid；ZREVRANGE 取榜；ZREVRANK 取名次。
 */
export class MemoryRankRepository implements RankRepository {
    private boards = new Map<string, RankEntry[]>();

    async submit(board: string, entry: RankEntry): Promise<number> {
        const list = this.boards.get(board) ?? [];
        const idx = list.findIndex((e) => e.openid === entry.openid);
        if (idx >= 0) {
            if (entry.score > list[idx].score) list[idx] = entry;
        } else {
            list.push(entry);
        }
        list.sort((a, b) => b.score - a.score);
        this.boards.set(board, list);
        return list.findIndex((e) => e.openid === entry.openid) + 1;
    }

    async list(board: string, limit: number): Promise<RankEntry[]> {
        return (this.boards.get(board) ?? []).slice(0, limit);
    }

    async rankOf(board: string, openid: string): Promise<number> {
        const idx = (this.boards.get(board) ?? []).findIndex((e) => e.openid === openid);
        return idx >= 0 ? idx + 1 : 0;
    }
}
