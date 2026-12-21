import { PlayerArchive } from "./types";
import { RankRepository, MemoryRankRepository, RankEntry } from "./repository/RankRepository";
import { RankRecordRepository } from "./repository/RankRecordRepository";
import { RankPeriod } from "./repository/db/rankPeriod";
import { AntiCheat } from "./AntiCheat";

export type RankBoard = "power" | "stage" | "endless";

/**
 * 排行榜服务：成绩口径在服务端按存档复核，存储走 RankRepository（内存/Redis 可切换）；
 * 周期结束通过 RankRecordRepository 固化到 MySQL 历史榜单。
 */
export class RankService {
    private static repo: RankRepository = new MemoryRankRepository();
    private static recordRepo = new RankRecordRepository();

    static setRepository(repo: RankRepository): void { this.repo = repo; }

    /** 周期结束结算：把当前 ZSET 固化落库并清理周期 key */
    static settlePeriod(board: RankBoard, period: RankPeriod, limit = 100): Promise<number> {
        return this.recordRepo.settle(board, period, limit);
    }

    /** 回查历史结算榜单 */
    static listRecords(board: RankBoard, period: RankPeriod, key?: string) {
        return this.recordRepo.listRecords(board, period, key);
    }

    /** 战力分（服务端口径，以存档为准） */
    private static powerScore(archive: PlayerArchive): number {
        return archive.user.team.reduce((sum, uid) => {
            const h = archive.heroes.find((x) => x.heroUid === uid);
            return sum + (h ? h.power : 0);
        }, 0);
    }

    static async submit(archive: PlayerArchive, board: RankBoard, clientScore: number): Promise<{ ok: boolean; score: number }> {
        let score = clientScore;
        if (board === "power") score = this.powerScore(archive); // 战力榜服务端重算

        const scoreCheck = AntiCheat.checkRankScore(score, board, archive.user.openid);
        if (!scoreCheck.ok) return { ok: false, score: 0 };

        await this.repo.submit(board, {
            openid: archive.user.openid,
            nickname: archive.user.nickname || "侠客",
            score,
        });
        return { ok: true, score };
    }

    static list(board: RankBoard, limit = 50): Promise<RankEntry[]> {
        return this.repo.list(board, limit);
    }

    static rankOf(board: RankBoard, openid: string): Promise<number> {
        return this.repo.rankOf(board, openid);
    }
}
