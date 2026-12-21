import { StageService } from "./StageService";
import { DrawService } from "./DrawService";
import { EquipService } from "./EquipService";
import { RankService } from "./RankService";
import { StaminaService } from "./StaminaService";
import { SignInService } from "./SignInService";
import { AchievementService } from "./AchievementService";
import { ActivityService } from "./ActivityService";
import { createArchiveRepository, createRankRepository } from "./repository/RepositoryFactory";
import { trackEvent } from "./repository/db/trackEvent";
import { PayService } from "./PayService";
import { getRemoteConfig } from "./repository/db/remoteConfig";
import { EVENT_DICTIONARY, TrackEventType } from "./repository/db/trackEvent";
import { issueToken } from "./platform/SessionStoreFactory";
import { PlayerArchive, SettleReport, ApiResult } from "./types";

/**
 * 接口路由聚合：仓储通过工厂按配置装配，便于切换内存 / 云开发 / MySQL / Redis。
 * 每个接口先按 openid 取存档；存档不存在时返回 404（登录接口负责建档）。
 */
export class ApiController {
    private archives;
    private ranks;

    constructor(cloudDb?: unknown) {
        this.archives = createArchiveRepository(cloudDb);
        this.ranks = createRankRepository("all");
        RankService.setRepository(this.ranks);
    }

    /** 登录：code 换 openid，无存档则建档并返回全量存档与会话 token */
    async login(openid: string): Promise<ApiResult<{ archive: PlayerArchive; token: string }>> {
        let archive = await this.archives.get(openid);
        if (!archive) {
            archive = {
                user: {
                    openid, nickname: "", avatar: "", level: 1, rank: "wu_zhang", rankExp: 0,
                    gold: 1200, stamina: 30, staminaTs: Date.now(), soul: 30, team: [],
                },
                heroes: [], equips: [], stages: {}, drawPity: { epic: 0, legend: 0 }, version: 1, updatedAt: Date.now(),
            };
            await this.archives.save(archive);
        }
        StaminaService.recover(archive);
        await this.archives.save(archive);
        await trackEvent({ event: "login", openid, payload: { level: archive.user.level, rank: archive.user.rank } });
        const token = await issueToken(openid);
        return { ok: true, data: { archive, token } };
    }

    /** 存档同步：字段级合并后回写；版本过期（冲突）拒绝覆盖，返回服务端最新存档 */
    async sync(openid: string, incoming: PlayerArchive): Promise<ApiResult<{ archive: PlayerArchive; conflict: boolean }>> {
        const result = await this.archives.merge(openid, incoming);
        if (result.conflict) {
            await trackEvent({ event: "archive_conflict", openid, payload: { clientVersion: incoming.version, serverVersion: result.archive.version } });
            return { ok: true, data: { archive: result.archive, conflict: true } };
        }
        return { ok: true, data: { archive: result.archive, conflict: false } };
    }

    /** 战斗结算复核发奖 */
    async settle(openid: string, report: SettleReport): Promise<ApiResult<{ stars: number; gold: number }>> {
        const archive = await this.archives.get(openid);
        if (!archive) return { ok: false, code: 404, message: "存档不存在" };
        const res = StageService.settle(archive, report);
        if (!res.ok) return { ok: false, message: res.message };
        await this.archives.save(archive);
        await trackEvent({
            event: "battle_settle", openid,
            payload: {
                stageId: report.stageId, victory: report.victory, stars: res.stars,
                wallHpRate: report.wallHpRate, wavesCleared: report.wavesCleared,
                totalWaves: report.totalWaves, gold: res.gold,
            },
        });
        return { ok: true, data: { stars: res.stars, gold: res.gold } };
    }

    /** 抽卡 */
    async draw(openid: string, times: 1 | 10) {
        const archive = await this.archives.get(openid);
        if (!archive) return { ok: false, code: 404, message: "存档不存在" };
        const res = DrawService.draw(archive, times);
        if (!res.ok) return { ok: false, message: res.message };
        await this.archives.save(archive);
        await trackEvent({
            event: "draw", openid,
            payload: {
                times, cost: res.cost,
                pityEpic: archive.drawPity?.epic ?? 0, pityLegend: archive.drawPity?.legend ?? 0,
                qualities: res.items?.map((i) => i.quality) ?? [],
            },
        });
        return { ok: true, data: res };
    }

    /** 装备穿戴 / 卸下 / 强化 */
    async equip(openid: string, equipUid: string, heroUid: string) {
        const archive = await this.archives.get(openid);
        if (!archive) return { ok: false, code: 404, message: "存档不存在" };
        const res = EquipService.equip(archive, equipUid, heroUid);
        if (res.ok) {
            await this.archives.save(archive);
            await trackEvent({ event: "equip_op", openid, payload: { op: "equip", equipUid, heroUid } });
        }
        return res.ok ? { ok: true } : { ok: false, message: res.message };
    }

    async unequip(openid: string, equipUid: string) {
        const archive = await this.archives.get(openid);
        if (!archive) return { ok: false, code: 404, message: "存档不存在" };
        const res = EquipService.unequip(archive, equipUid);
        if (res.ok) {
            await this.archives.save(archive);
            await trackEvent({ event: "equip_op", openid, payload: { op: "unequip", equipUid } });
        }
        return res.ok ? { ok: true } : { ok: false, message: res.message };
    }

    async upgradeEquip(openid: string, equipUid: string) {
        const archive = await this.archives.get(openid);
        if (!archive) return { ok: false, code: 404, message: "存档不存在" };
        const res = EquipService.upgrade(archive, equipUid);
        if (!res.ok) return { ok: false, message: res.message };
        await this.archives.save(archive);
        await trackEvent({ event: "equip_op", openid, payload: { op: "upgrade", equipUid, level: res.level } });
        return { ok: true, data: { level: res.level! } };
    }

    /** 排行提交 / 榜单 / 名次 */
    async rankSubmit(openid: string, board: string, score: number) {
        const archive = await this.archives.get(openid);
        if (!archive) return { ok: false, code: 404, message: "存档不存在" };
        const res = await RankService.submit(archive, board as any, score);
        if (res.ok) await trackEvent({ event: "rank_submit", openid, payload: { board, score: res.score } });
        return { ok: res.ok, data: { score: res.score } };
    }

    async rankList(openid: string, board: string, limit = 50) {
        const list = await this.ranks.list(board, limit);
        const myRank = await this.ranks.rankOf(board, openid);
        return { ok: true, data: { list, myRank } };
    }

    /** 历史结算榜单（周期落库记录，不依赖 Redis 在线） */
    async rankRecordList(openid: string, board: string, period: string, periodKey?: string) {
        void openid;
        const list = await RankService.listRecords(board as any, period as any, periodKey);
        return { ok: true, data: { list } };
    }

    /** 签到 */
    async signIn(openid: string) {
        const archive = await this.archives.get(openid);
        if (!archive) return { ok: false, code: 404, message: "存档不存在" };
        const res = SignInService.claim(archive);
        if (!res.ok) return { ok: false, message: res.message };
        await this.archives.save(archive);
        await trackEvent({ event: "reward_claim", openid, payload: { source: "signIn", reward: res.reward } });
        return { ok: true, data: { reward: res.reward } };
    }

    /** 成就 */
    async achievementList(openid: string) {
        const archive = await this.archives.get(openid);
        if (!archive) return { ok: false, code: 404, message: "存档不存在" };
        return { ok: true, data: { list: AchievementService.list(archive) } };
    }

    async achievementClaim(openid: string, achId: string) {
        const archive = await this.archives.get(openid);
        if (!archive) return { ok: false, code: 404, message: "存档不存在" };
        const res = AchievementService.claim(archive, achId);
        if (res.ok) {
            await this.archives.save(archive);
            await trackEvent({ event: "reward_claim", openid, payload: { source: "achievement", achId } });
        }
        return res.ok ? { ok: true } : { ok: false, message: res.message };
    }

    /** 活动 */
    async activityProgress(openid: string, activityId: string, step: number) {
        const archive = await this.archives.get(openid);
        if (!archive) return { ok: false, code: 404, message: "存档不存在" };
        ActivityService.addProgress(archive, activityId, step);
        await this.archives.save(archive);
        return { ok: true };
    }

    async activityClaim(openid: string, activityId: string) {
        const archive = await this.archives.get(openid);
        if (!archive) return { ok: false, code: 404, message: "存档不存在" };
        const res = ActivityService.claim(archive, activityId);
        if (res.ok) {
            await this.archives.save(archive);
            await trackEvent({ event: "reward_claim", openid, payload: { source: "activity", activityId } });
        }
        return res.ok ? { ok: true } : { ok: false, message: res.message };
    }

    /** 创建付费订单 */
    async payCreate(openid: string, productId: string) {
        const res = await PayService.createOrder(openid, productId);
        return res.ok ? { ok: true, data: res } : { ok: false, message: res.message };
    }

    /** 支付回调发货（验签由接入层补充；骨架做幂等发货） */
    async payCallback(openid: string, orderNo: string, wxOrderNo: string) {
        const res = await PayService.handlePayCallback(openid, orderNo, wxOrderNo);
        if (res.ok) await trackEvent({ event: "reward_claim", openid, payload: { source: "pay", orderNo, delivered: res.delivered } });
        return res.ok ? { ok: true, data: res } : { ok: false, message: res.message };
    }

    /** 广告激励发放（幂等键去重） */
    async adReward(openid: string, adUnit: string, reward: { currency: "gold" | "soul" | "stamina"; amount: number }, idemKey: string) {
        const res = await PayService.grantAdReward(openid, adUnit, reward, idemKey);
        if (res.ok) await trackEvent({ event: "reward_claim", openid, payload: { source: "ad", adUnit, granted: res.granted } });
        return res.ok ? { ok: true, data: res } : { ok: false, message: res.message };
    }

    /** 远程配置拉取：按客户端版本决定是否下发更新 */
    async configPull(clientVersion: number) {
        const cfg = getRemoteConfig(clientVersion ?? 0);
        return { ok: true, data: cfg ?? { version: clientVersion, configs: {} } };
    }

    /** 客户端事件上报：性能告警/异常降级，落 event_log，不阻塞主流程 */
    async clientTrack(openid: string, event: string, payload: Record<string, unknown>, ts?: number) {
        const allowed = new Set(Object.keys(EVENT_DICTIONARY));
        if (!allowed.has(event)) return { ok: false, message: "未知事件类型" };
        await trackEvent({ event: event as TrackEventType, openid, payload: payload ?? {}, ts });
        return { ok: true };
    }
}
