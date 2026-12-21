import { RankService, RankBoard } from "../RankService";
import { RankPeriod } from "../repository/db/rankPeriod";
import { trackEvent } from "../repository/db/trackEvent";

/**
 * 周期榜结算调度骨架。
 *  - 常驻服务：用 setInterval 到点触发；云开发环境可改为定时触发器（云函数 cron）。
 *  - 结算动作：把当前 ZSET 固化到 rank_record 并清理周期 key；all 累计榜不落库周期记录。
 * 生产建议：结算放凌晨低峰；周榜周一 0 点、日榜次日 0 点；失败按指数退避重试并记录日志。
 */

const BOARDS: RankBoard[] = ["power", "stage", "endless"];
/** 单榜结算最大重试次数（含首次） */
const MAX_RETRY = 3;
/** 重试基础间隔（毫秒），第 n 次退避 base * 2^(n-1) */
const RETRY_BASE = 5000;

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

/** 带退避重试地结算单榜；最终仍失败返回 0 并写结算日志事件 */
async function settleWithRetry(board: RankBoard, period: RankPeriod, limit: number): Promise<number> {
    let lastErr: unknown = null;
    for (let attempt = 1; attempt <= MAX_RETRY; attempt++) {
        try {
            const count = await RankService.settlePeriod(board, period, limit);
            await trackEvent({
                event: "rank_settle", openid: "__system__",
                payload: { board, period, count, attempt, ok: true },
            });
            return count;
        } catch (e) {
            lastErr = e;
            console.error(`[rank-schedule] 结算失败 board=${board} period=${period} attempt=${attempt}`, e);
            if (attempt < MAX_RETRY) await sleep(RETRY_BASE * 2 ** (attempt - 1));
        }
    }
    await trackEvent({
        event: "rank_settle", openid: "__system__",
        payload: { board, period, attempt: MAX_RETRY, ok: false, error: String(lastErr) },
    });
    return 0;
}

/** 结算指定周期的全部榜单（可被定时任务或运维接口调用） */
export async function settleBoards(period: RankPeriod, limit = 100): Promise<Record<string, number>> {
    const result: Record<string, number> = {};
    for (const board of BOARDS) {
        result[board] = await settleWithRetry(board, period, limit);
    }
    return result;
}

let timer: NodeJS.Timeout | null = null;

/** 启动常驻轮询：每分钟检查是否跨日/跨周，触发对应结算 */
export function startRankScheduler(): void {
    if (timer) return;
    const check = async () => {
        const now = new Date();
        // 日榜：每天 00:05 结算前一日；周榜：每周一 00:10 结算上一周
        const hh = now.getHours();
        const mm = now.getMinutes();
        if (hh === 0 && mm === 5) await settleBoards("daily");
        if (hh === 0 && mm === 10 && now.getDay() === 1) await settleBoards("weekly");
    };
    timer = setInterval(check, 60 * 1000);
    console.log("[rank-schedule] 周期榜结算调度已启动");
}

export function stopRankScheduler(): void {
    if (timer) { clearInterval(timer); timer = null; }
}
