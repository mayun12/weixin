import { getSession } from "./Session";
import { ApiClient } from "./ApiClient";
import { SaveData } from "../save/SaveData";
import { BattleResult } from "../core/BattleResult";

/**
 * 服务端业务对接层（在线优先）：
 *  - 在线：操作请求服务端复核发奖，返回服务端最新存档回写会话；不在本地先改一遍。
 *  - 离线/无服务端：回退本地 Service 逻辑，保证可单机联调。
 * 关键原则：货币、抽卡、穿戴、领奖等以服务端结果为准。
 */
export class RemoteService {
    private api: ApiClient;

    constructor(api?: ApiClient) {
        this.api = api ?? new ApiClient();
    }

    private online(): boolean { return getSession().isOnline; }

    /** 战斗结算上报：服务端复核星级/奖励；失败抛出由本地兜底 */
    async settle(report: BattleResult): Promise<{ stars: number; gold: number }> {
        if (this.online()) {
            return this.api.settle(report);
        }
        throw new Error("离线模式");
    }

    /** 抽卡：在线走服务端，离线回退本地 DrawService */
    async draw(times: 1 | 10): Promise<{ ok: boolean; reason?: string; items?: unknown }> {
        if (this.online()) {
            try {
                const res = await this.api.draw(times);
                await getSession().pullSync(); // 回写服务端最新存档
                return { ok: true, items: (res as any)?.items };
            } catch (e) {
                return { ok: false, reason: (e as Error).message };
            }
        }
        // 离线回退由本地 DrawService 处理（调用方接入）
        return { ok: false, reason: "离线模式" };
    }

    /** 装备穿戴 */
    async equip(equipUid: string, heroUid: string): Promise<{ ok: boolean; reason?: string }> {
        if (this.online()) {
            try {
                await this.api.equip(equipUid, heroUid);
                await getSession().pullSync();
                return { ok: true };
            } catch (e) { return { ok: false, reason: (e as Error).message }; }
        }
        return { ok: false, reason: "离线模式" };
    }

    /** 装备卸下 */
    async unequip(equipUid: string): Promise<{ ok: boolean; reason?: string }> {
        if (this.online()) {
            try {
                await this.api.unequip(equipUid);
                await getSession().pullSync();
                return { ok: true };
            } catch (e) { return { ok: false, reason: (e as Error).message }; }
        }
        return { ok: false, reason: "离线模式" };
    }

    /** 装备强化 */
    async upgradeEquip(equipUid: string): Promise<{ ok: boolean; reason?: string; level?: number }> {
        if (this.online()) {
            try {
                const res = await this.api.upgradeEquip(equipUid);
                await getSession().pullSync();
                return { ok: true, level: res.level };
            } catch (e) { return { ok: false, reason: (e as Error).message }; }
        }
        return { ok: false, reason: "离线模式" };
    }

    /** 签到领奖 */
    async signIn(): Promise<{ ok: boolean; reason?: string; reward?: unknown }> {
        if (this.online()) {
            try {
                const res = await this.api.signIn();
                await getSession().pullSync();
                return { ok: true, reward: res.reward };
            } catch (e) { return { ok: false, reason: (e as Error).message }; }
        }
        return { ok: false, reason: "离线模式" };
    }

    /** 成就领奖 */
    async achievementClaim(achId: string): Promise<{ ok: boolean; reason?: string }> {
        if (this.online()) {
            try {
                await this.api.achievementClaim(achId);
                await getSession().pullSync();
                return { ok: true };
            } catch (e) { return { ok: false, reason: (e as Error).message }; }
        }
        return { ok: false, reason: "离线模式" };
    }

    /** 活动进度上报 */
    async activityProgress(activityId: string, step: number): Promise<{ ok: boolean; reason?: string }> {
        if (this.online()) {
            try {
                await this.api.activityProgress(activityId, step);
                return { ok: true };
            } catch (e) { return { ok: false, reason: (e as Error).message }; }
        }
        return { ok: false, reason: "离线模式" };
    }

    /** 活动领奖 */
    async activityClaim(activityId: string): Promise<{ ok: boolean; reason?: string }> {
        if (this.online()) {
            try {
                await this.api.activityClaim(activityId);
                await getSession().pullSync();
                return { ok: true };
            } catch (e) { return { ok: false, reason: (e as Error).message }; }
        }
        return { ok: false, reason: "离线模式" };
    }

    /** 排行提交（服务端按口径重算） */
    async rankSubmit(board: string, score: number): Promise<{ ok: boolean; score: number }> {
        if (this.online()) {
            try {
                const res = await this.api.rankSubmit(board, score);
                return { ok: true, score: res.score };
            } catch (e) { return { ok: false, score: 0 }; }
        }
        return { ok: false, score };
    }

    /** 拉取榜单（离线返回 null 由界面兜底） */
    async rankList<T = unknown>(board: string, limit = 50): Promise<{ list: T[]; myRank: number } | null> {
        if (!this.online()) return null;
        try {
            const res = await this.api.rankList(board, limit);
            return { list: res.list as T[], myRank: res.myRank };
        } catch (e) { return null; }
    }

    /** 历史结算榜单（离线返回 null） */
    async rankRecordList<T = unknown>(board: string, period: string, periodKey?: string): Promise<{ list: T[] } | null> {
        if (!this.online()) return null;
        try {
            const res = await this.api.rankRecordList(board, period, periodKey);
            return { list: res.list as T[] };
        } catch (e) { return null; }
    }

    /** 创建付费订单（离线返回 null） */
    async payCreate(productId: string): Promise<{ orderNo: string; amount: number } | null> {
        if (!this.online()) return null;
        try {
            return await this.api.payCreate(productId);
        } catch (e) { return null; }
    }

    /** 支付回调发货 */
    async payCallback(orderNo: string, wxOrderNo: string): Promise<{ ok: boolean; reason?: string }> {
        if (!this.online()) return { ok: false, reason: "离线模式" };
        try {
            await this.api.payCallback(orderNo, wxOrderNo);
            await getSession().pullSync();
            return { ok: true };
        } catch (e) { return { ok: false, reason: (e as Error).message }; }
    }

    /** 广告激励发放（幂等键去重） */
    async adReward(adUnit: string, reward: { currency: "gold" | "soul" | "stamina"; amount: number }, idemKey: string): Promise<{ ok: boolean; reason?: string }> {
        if (!this.online()) return { ok: false, reason: "离线模式" };
        try {
            await this.api.adReward(adUnit, reward, idemKey);
            await getSession().pullSync();
            return { ok: true };
        } catch (e) { return { ok: false, reason: (e as Error).message }; }
    }
}

    /** 通用事件上报（性能告警/客户端异常）；离线静默，不抛错打断流程 */
    async track(event: string, payload: Record<string, unknown>): Promise<void> {
        if (!this.online()) return;
        try {
            await this.api.clientTrack(event, payload, Date.now());
        } catch (e) { /* 上报失败不阻塞主流程 */ }
    }

/** 对接层单例 */
let remote: RemoteService | null = null;
export function getRemote(): RemoteService {
    if (!remote) remote = new RemoteService();
    return remote;
}
