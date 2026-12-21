import cloud from "wx-server-sdk";
import { ApiController } from "./api";
import { WxAuth } from "./platform/WxAuth";
import { serverConfig } from "./config";
import { SettleReport } from "./types";

/**
 * 微信云函数入口骨架：一个云函数按 action 分发到 ApiController 方法。
 * 云开发环境中 openid 可由 context.OPENID 直接获取，无需 code2session；
 * 这里保留 code 换 openid 分支以便非云开发环境复用。
 *
 * 部署：将 server/src 上传为云函数，index 导出 main；事件结构 { action, payload }。
 * cloud.database() 由 wx-server-sdk 提供，注入仓储访问云数据库集合。
 */
const controller = new ApiController(cloud.database());
const auth = new WxAuth(serverConfig.wx.appid, serverConfig.wx.secret);

export interface CloudEvent {
    action: string;
    payload?: Record<string, any>;
    /** 云开发上下文携带的 openid（如有） */
    openid?: string;
    code?: string;
}

export async function main(event: CloudEvent) {
    let openid = event.openid;
    if (!openid && event.code) {
        openid = (await auth.code2Session(event.code)).openid;
    }
    if (!openid) return { ok: false, message: "未登录" };

    const p = event.payload ?? {};
    switch (event.action) {
        case "login":            return controller.login(openid);
        case "sync":             return controller.sync(openid, p.archive);
        case "settle":           return controller.settle(openid, p as SettleReport);
        case "draw":             return controller.draw(openid, p.times);
        case "equip":            return controller.equip(openid, p.equipUid, p.heroUid);
        case "unequip":          return controller.unequip(openid, p.equipUid);
        case "upgradeEquip":     return controller.upgradeEquip(openid, p.equipUid);
        case "rankSubmit":       return controller.rankSubmit(openid, p.board, p.score);
        case "rankList":         return controller.rankList(openid, p.board, p.limit);
        case "rankRecordList":   return controller.rankRecordList(openid, p.board, p.period, p.periodKey);
        case "signIn":           return controller.signIn(openid);
        case "achievementList":  return controller.achievementList(openid);
        case "achievementClaim": return controller.achievementClaim(openid, p.achId);
        case "activityProgress": return controller.activityProgress(openid, p.activityId, p.step);
        case "activityClaim":    return controller.activityClaim(openid, p.activityId);
        case "payCreate":        return controller.payCreate(openid, p.productId);
        case "payCallback":      return controller.payCallback(openid, p.orderNo, p.wxOrderNo);
        case "adReward":         return controller.adReward(openid, p.adUnit, p.reward, p.idemKey);
        case "configPull":       return controller.configPull(p.clientVersion);
        case "clientTrack":      return controller.clientTrack(openid, p.event, p.payload, p.ts);
        default:                 return { ok: false, message: "未知 action" };
    }
}
