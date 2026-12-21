import { getPool } from "./pool";
import { relayEvent } from "./eventRelay";

/**
 * 埋点事件骨架：关键业务事件统一记录，供后续留存/转化/平衡分析。
 * 事件先落库（event_log 表），可再转发到数仓/BI；骨架内不阻塞主流程。
 *
 * 事件字典（event → payload 字段约定）：
 *  login            登录/建档              {level, rank}
 *  battle_settle    战斗结算              {stageId, victory, stars, wallHpRate, wavesCleared, totalWaves, gold}
 *  draw             抽卡                  {times, cost, pityEpic, pityLegend, qualities}
 *  reward_claim     领奖                   {source: signIn|achievement|activity|pay|ad, ...}
 *  rank_submit      排行提交               {board, score}
 *  equip_op         装备穿戴/卸下/强化     {op: equip|unequip|upgrade, equipUid, heroUid?, level?}
 *  rank_settle      周期榜结算            {board, period, periodKey, settled, retries}
 *  archive_conflict 存档版本冲突          {clientVersion, serverVersion}
 *  anti_cheat_warn 反作弊可疑标记         {kind, stageId/board, reason, ...}
 *  anti_cheat_block 反作弊拦截             {kind, stageId, reason}
 *  perf_alert       客户端性能告警         {kind: low_fps|high_memory, fps, memoryMB, nodeCount, componentCount, scene}
 *  client_error     客户端异常/降级        {scene, message, stack?}
 */

export type TrackEventType =
    | "login" | "battle_settle" | "draw" | "reward_claim"
    | "rank_submit" | "equip_op" | "rank_settle"
    | "archive_conflict" | "anti_cheat_warn" | "anti_cheat_block"
    | "perf_alert" | "client_error";

/** 事件字典：类型 → 说明与 payload 字段（供接口文档/BI 建表对照） */
export const EVENT_DICTIONARY: Record<TrackEventType, { desc: string; fields: string[] }> = {
    login:            { desc: "登录/建档", fields: ["level", "rank"] },
    battle_settle:    { desc: "战斗结算", fields: ["stageId", "victory", "stars", "wallHpRate", "wavesCleared", "totalWaves", "gold"] },
    draw:             { desc: "抽卡", fields: ["times", "cost", "pityEpic", "pityLegend", "qualities"] },
    reward_claim:     { desc: "领奖", fields: ["source", "reward/achId/activityId/orderNo/adUnit"] },
    rank_submit:      { desc: "排行提交", fields: ["board", "score"] },
    equip_op:         { desc: "装备操作", fields: ["op", "equipUid", "heroUid", "level"] },
    rank_settle:      { desc: "周期榜结算", fields: ["board", "period", "periodKey", "settled", "retries"] },
    archive_conflict: { desc: "存档版本冲突", fields: ["clientVersion", "serverVersion"] },
    anti_cheat_warn:  { desc: "反作弊可疑", fields: ["kind", "stageId/board", "reason"] },
    anti_cheat_block: { desc: "反作弊拦截", fields: ["kind", "stageId", "reason"] },
    perf_alert:      { desc: "性能告警", fields: ["kind", "fps", "memoryMB", "nodeCount", "componentCount", "scene"] },
    client_error:     { desc: "客户端异常", fields: ["scene", "message", "stack"] },
};

export interface TrackEvent {
    event: TrackEventType;
    openid: string;
    /** 业务负载（阶段 id、奖励、分数等），按事件类型约定 */
    payload: Record<string, unknown>;
    /** 客户端上报时间戳（可空，服务端兜底当前时间） */
    ts?: number;
}

/** 事件落库表（schema.sql 已建 event_log） */
export interface EventRow {
    id: number;
    event: string;
    openid: string;
    payload: string;
    ts: number;
}

/**
 * 记录一条埋点事件。失败仅记日志，不抛异常打断业务流程。
 * 生产可在此接消息队列/数仓转发；当前骨架直写 MySQL event_log。
 * 若配置了 EVENT_WEBHOOK_URL，落库后异步转发到数仓（见 eventRelay.ts），失败隔离不阻塞主流程。
 */
export async function trackEvent(ev: TrackEvent): Promise<void> {
    const ts = ev.ts ?? Date.now();
    try {
        const conn = await getPool().getConnection();
        try {
            await conn.execute(
                `INSERT INTO event_log (event, openid, payload, ts) VALUES (?,?,?,?)`,
                [ev.event, ev.openid, JSON.stringify(ev.payload ?? {}), ts]
            );
        } finally {
            conn.release();
        }
    } catch (e) {
        console.error("[track] 事件落库失败", ev.event, ev.openid, e);
    }
    // 落库后异步转发 webhook；不等待、不传播错误
    relayEvent({ event: ev.event, openid: ev.openid, payload: ev.payload ?? {}, ts });
}

/** 批量记录（结算/抽卡后批量上报场景） */
export async function trackEvents(events: TrackEvent[]): Promise<void> {
    for (const ev of events) {
        await trackEvent(ev);
    }
}
