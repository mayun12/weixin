/**
 * 周期榜周期标识工具：
 *  - daily：按自然日，period_key = YYYYMMDD
 *  - weekly：按 ISO 自然周，period_key = YYYYWW（ISO 周，周一为一周起始）
 *  - all：累计榜，period_key 固定 "all"
 * 周期结束结算时，把当前 ZSET 固化到 rank_record，再清理周期 key。
 */

export type RankPeriod = "daily" | "weekly" | "all";

function pad(n: number, w = 2): string { return String(n).padStart(w, "0"); }

/** 取某时间戳所属周期的 period_key（UTC+8 口径，与业务时区一致） */
export function periodKey(period: RankPeriod, ts: number = Date.now()): string {
    if (period === "all") return "all";
    const d = new Date(ts + 8 * 3600 * 1000); // 转 UTC+8 后取日期
    const y = d.getUTCFullYear();
    const m = pad(d.getUTCMonth() + 1);
    const day = pad(d.getUTCDate());
    if (period === "daily") return `${y}${m}${day}`;

    // ISO 周号：周四决定归属年，周一为一周第一天
    const date = new Date(Date.UTC(y, d.getUTCMonth(), d.getUTCDate()));
    const dayNum = (date.getUTCDay() + 6) % 7; // 周一=0
    date.setUTCDate(date.getUTCDate() - dayNum + 3);
    const yearStart = new Date(Date.UTC(date.getUTCFullYear(), 0, 4));
    const weekNo = 1 + Math.round((date.getTime() - yearStart.getTime()) / (7 * 24 * 3600 * 1000));
    return `${date.getUTCFullYear()}${pad(weekNo)}`;
}
