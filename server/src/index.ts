import express from "express";
import { ApiController } from "./api";
import { resolveOpenid, controller } from "./httpServer";
import { startRankScheduler } from "./schedule/RankScheduler";
import { PayService } from "./PayService";
import { runHealthCheck, reportHealthCheck } from "./healthcheck";

/**
 * 常驻 Node 服务入口（Express）。
 *  - 云开发环境改用 cloudFunction.ts 定时触发器；本地/自建服务用本文件启动。
 *  - 路由按 action 分发到 ApiController；鉴权走 resolveOpenid。
 */
const app = express();
app.use(express.json({ limit: "1mb" }));

const api = controller as ApiController;

app.post("/api/:action", async (req, res) => {
    const action = req.params.action;
    try {
        const openid = await resolveOpenid(req.headers as any);
        const p = req.body ?? {};
        let result: unknown;
        switch (action) {
            case "login":            result = await api.login(openid); break;
            case "sync":             result = await api.sync(openid, p.archive); break;
            case "settle":           result = await api.settle(openid, p as any); break;
            case "draw":             result = await api.draw(openid, p.times); break;
            case "equip":            result = await api.equip(openid, p.equipUid, p.heroUid); break;
            case "unequip":          result = await api.unequip(openid, p.equipUid); break;
            case "upgradeEquip":     result = await api.upgradeEquip(openid, p.equipUid); break;
            case "rankSubmit":       result = await api.rankSubmit(openid, p.board, p.score); break;
            case "rankList":         result = await api.rankList(openid, p.board, p.limit); break;
            case "rankRecordList":   result = await api.rankRecordList(openid, p.board, p.period, p.periodKey); break;
            case "signIn":           result = await api.signIn(openid); break;
            case "achievementList":  result = await api.achievementList(openid); break;
            case "achievementClaim": result = await api.achievementClaim(openid, p.achId); break;
            case "activityProgress": result = await api.activityProgress(openid, p.activityId, p.step); break;
            case "activityClaim":    result = await api.activityClaim(openid, p.activityId); break;
            case "payCreate":        result = await api.payCreate(openid, p.productId); break;
            case "payCallback":      result = await api.payCallback(openid, p.orderNo, p.wxOrderNo); break;
            case "adReward":         result = await api.adReward(openid, p.adUnit, p.reward, p.idemKey); break;
            case "configPull":       result = await api.configPull(p.clientVersion); break;
            case "clientTrack":      result = await api.clientTrack(openid, p.event, p.payload, p.ts); break;
            default: res.status(404).json({ ok: false, message: "未知 action" }); return;
        }
        res.json(result);
    } catch (e) {
        res.status(401).json({ ok: false, message: (e as Error).message });
    }
});

const port = Number(process.env.PORT ?? 3000);

/** 启动前自检：打印驱动/连通性结果；致命项（如 mysql/redis 连不上）仅告警，不阻止本地调试 */
async function bootstrap() {
    const checks = await runHealthCheck();
    const healthy = reportHealthCheck(checks);
    if (!healthy) console.warn("[server] 存在未通过的自检项，请核对环境变量与存储连通性");
    app.listen(port, () => {
        console.log(`[server] 字将守城服务已启动 :${port}`);
        startRankScheduler();
        // 付费兜底：每 5 分钟扫描超时关单 + 对账补发
        setInterval(async () => {
            try {
                const closed = await PayService.closeTimeoutOrders();
                const delivered = await PayService.reconcilePendingDeliver();
                if (closed > 0 || delivered > 0) {
                    console.log(`[pay-schedule] 关单 ${closed}，补发 ${delivered}`);
                }
            } catch (e) {
                console.error("[pay-schedule] 兜底扫描失败", e);
            }
        }, 5 * 60 * 1000);
    });
}

bootstrap();
