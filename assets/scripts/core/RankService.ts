import { SaveData } from "../save/SaveData";
import { HeroService } from "./HeroService";
import { getRemote } from "../platform/RemoteService";

export type RankBoard = "power" | "stage" | "endless";

export interface RankEntry {
    openid: string;
    nickname: string;
    score: number;
    ext?: { heroName?: string };
}

/**
 * 排行榜客户端封装：MVP 直接调服务端接口；这里先定义评分口径与本地预览结构。
 * 高并发排行由服务端 Redis ZSET 维护，定时落库（见数据库设计 rankings 表）。
 */
export class RankService {

    /** 战力评分：出战编队字将战力之和 */
    static powerScore(save: SaveData): number {
        return save.user.team.reduce((sum, uid) => {
            const h = save.heroes.find((x) => x.heroUid === uid);
            return sum + (h ? HeroService.calcPower(h) : 0);
        }, 0);
    }

    /** 关卡评分：最高通关关卡 ×100 + 三星数（示例口径） */
    static stageScore(save: SaveData): number {
        let maxStage = 0;
        let stars = 0;
        Object.values(save.stages).forEach((s) => {
            stars += s.stars;
            if (s.cleared) maxStage += 1;
        });
        return maxStage * 100 + stars;
    }

    /** 提交成绩：在线走服务端复核，离线本地记录不持久化真值 */
    static async submit(board: RankBoard, score: number): Promise<{ ok: boolean; score: number }> {
        return getRemote().rankSubmit(board, score);
    }

    /** 拉取榜单（在线请求服务端；离线返回空列表由界面兜底） */
    static async fetch(board: RankBoard, limit = 50): Promise<RankEntry[]> {
        const res = await getRemote().rankList<RankEntry>(board, limit);
        return res?.list ?? [];
    }
}
