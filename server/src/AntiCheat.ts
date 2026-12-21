import { PlayerArchive, SettleReport } from "./types";
import { trackEvent } from "./repository/db/trackEvent";

/**
 * 反作弊复核骨架：结算上报与排行分数的集中校验入口。
 * 分层：
 *  - 时效：上报时间窗内，防过期重放；
 *  - 去重：同一 (openid, stageId, 时间窗) 重复上报拦截，避免重复领奖；
 *  - 一致性：上报编队必须属于该玩家且在出战编队中；
 *  - 合法性：血量比例、波次、存活人数、等级/星级范围合法；
 *  - 合理性：战绩与存档强度匹配，拦截明显异常的满星/高波次；
 *  - 可疑标记：越界但未必作弊的结果打 warn 标记，落埋点供后续风控分析。
 * 校验通过后再由 StageService 按服务端口径评星发奖。
 *
 * 阈值热调：每次 check()/checkRankScore() 调用时实时读 process.env，
 * 运营后台改 .env + 触发 SIGHUP 或手动 reload 就能生效，无需重启进程。
 * 未设置时使用 config.ts antiCheat 段硬编码默认值。
 */

/** 去重保留时长：超过后清理，避免内存无限增长（固定值，不热调） */
const DEDUP_TTL_MS = 10 * 60 * 1000;

/** 编队等级/星级合理上限（超出视为数据异常，固定值） */
const MAX_HERO_LEVEL = 99;
const MAX_HERO_STAR = 6;

// ===================== 阈值热调 getter =====================
// 每次读取时从 env 取值 + config.ts 的硬编码默认值兜底；
// 这样运行期可被 watcher/后台改 .env 后热生效。

function replayWindowMs(): number {
    return Number(process.env.AC_REPLAY_WINDOW_MS ?? 5 * 60 * 1000);
}
function suspiciousMinTeamLevel(): number {
    return Number(process.env.AC_MIN_TEAM_LEVEL ?? 5);
}
function suspiciousClearRate(): number {
    return Number(process.env.AC_CLEAR_RATE ?? 1.0);
}
function rankScoreMax(): number {
    return Number(process.env.AC_RANK_MAX ?? 10_000_000);
}

/** 事件去重记录骨架：key=openid:stageId，值=上次受理时间戳与指纹 */
interface DedupEntry { ts: number; fingerprint: string }
const dedupCache = new Map<string, DedupEntry>();

export interface CheckResult {
    ok: boolean;
    message: string;
    /** 可疑但放行：true 时结果已落风控埋点，后续可升级为拦截 */
    warn?: boolean;
}

/** 上报指纹：编队 + 关键结果的摘要，用于识别同一战斗的重复上报 */
function fingerprint(report: SettleReport): string {
    const team = report.team.map((t) => `${t.heroUid}:${t.level}:${t.star}`).join(",");
    return `${report.stageId}|${report.victory}|${report.wallHpRate}|${report.wavesCleared}|${team}`;
}

export class AntiCheat {

    /**
     * 结算复核：依次跑时效 / 去重 / 一致性 / 合法性 / 合理性。
     * 返回首个不通过项；全部通过返回 ok；存在可疑项时 ok=true 且 warn=true。
     */
    static check(archive: PlayerArchive, report: SettleReport): CheckResult {
        const timeResult = this.checkTimestamp(report);
        if (!timeResult.ok) return timeResult;

        const dupResult = this.checkDuplicate(archive.user.openid, report);
        if (!dupResult.ok) return dupResult;

        const teamResult = this.checkTeam(archive, report);
        if (!teamResult.ok) return teamResult;

        const legalResult = this.checkLegality(report);
        if (!legalResult.ok) return legalResult;

        const rationalResult = this.checkRationality(archive, report);
        return rationalResult;
    }

    /** 时效：时间戳在窗口内 */
    private static checkTimestamp(report: SettleReport): CheckResult {
        if (!report.timestamp || !Number.isFinite(report.timestamp)) {
            return { ok: false, message: "上报时间戳缺失" };
        }
        if (Date.now() - report.timestamp > replayWindowMs()) {
            return { ok: false, message: "战斗上报已过期" };
        }
        return { ok: true, message: "ok" };
    }

    /** 去重：同玩家同关卡，时间窗内相同指纹视为重复上报 */
    private static checkDuplicate(openid: string, report: SettleReport): CheckResult {
        const key = `${openid}:${report.stageId}`;
        const fp = fingerprint(report);
        const now = Date.now();
        this.evict(now);

        const prev = dedupCache.get(key);
        if (prev && now - prev.ts < DEDUP_TTL_MS && prev.fingerprint === fp) {
            return { ok: false, message: "战斗结果已受理，请勿重复上报" };
        }
        dedupCache.set(key, { ts: now, fingerprint: fp });
        return { ok: true, message: "ok" };
    }

    /** 编队一致性：上报字将归属玩家、在出战编队，且等级/星级在合理范围 */
    private static checkTeam(archive: PlayerArchive, report: SettleReport): CheckResult {
        const teamUids = archive.user.team;
        if (report.team.length === 0) return { ok: false, message: "上报编队为空" };

        for (const t of report.team) {
            const hero = archive.heroes.find((h) => h.heroUid === t.heroUid);
            if (!hero || !teamUids.includes(t.heroUid)) {
                return { ok: false, message: "编队与存档不一致" };
            }
            if (t.level < 1 || t.level > MAX_HERO_LEVEL || t.star < 1 || t.star > MAX_HERO_STAR) {
                return { ok: false, message: "编队等级/星级越界" };
            }
            // 上报等级/星级不得高于存档值
            if (t.level > hero.level || t.star > hero.star) {
                return { ok: false, message: "编队属性高于存档" };
            }
        }
        return { ok: true, message: "ok" };
    }

    /** 数值合法性：血量比例 / 波次 / 人数范围 */
    private static checkLegality(report: SettleReport): CheckResult {
        if (report.wallHpRate < 0 || report.wallHpRate > 1) {
            return { ok: false, message: "血量比例非法" };
        }
        if (report.wavesCleared < 0 || report.totalWaves < 0 || report.wavesCleared > report.totalWaves) {
            return { ok: false, message: "波次数据非法" };
        }
        if (report.remainingHeroes < 0 || report.remainingHeroes > report.totalHeroes) {
            return { ok: false, message: "存活人数非法" };
        }
        if (report.totalHeroes < 1) return { ok: false, message: "编队人数非法" };
        return { ok: true, message: "ok" };
    }

    /** 合理性：战绩与编队强度匹配；可疑结果放行并落风控埋点 */
    private static checkRationality(archive: PlayerArchive, report: SettleReport): CheckResult {
        const avgLevel = report.team.reduce((s, t) => s + t.level, 0) / report.team.length;
        const suspicious: string[] = [];
        const minLv = suspiciousMinTeamLevel();
        const clearRate = suspiciousClearRate();

        // 低等级编队打出三星
        if (report.victory && report.stars >= 3 && avgLevel < minLv) {
            suspicious.push("low_level_three_star");
        }
        // 声称满血清剿全部波次
        if (report.victory && report.wavesCleared === report.totalWaves && report.wallHpRate >= clearRate) {
            suspicious.push("full_hp_all_clear");
        }

        if (suspicious.length > 0) {
            trackEvent({
                event: "battle_settle", openid: archive.user.openid,
                payload: { kind: "anti_cheat_warn", stageId: report.stageId, avgLevel, suspicious, report },
            });
            return { ok: true, message: "ok", warn: true };
        }
        return { ok: true, message: "ok" };
    }

    /** 排行分数合理性：非负、有限、不超过上限（战力榜由服务端重算，不走本校验） */
    static checkRankScore(score: number, board: string, openid: string): CheckResult {
        if (!Number.isFinite(score) || score < 0) {
            return { ok: false, message: "分数非法" };
        }
        const max = rankScoreMax();
        if (score > max) {
            trackEvent({
                event: "rank_submit", openid,
                payload: { kind: "anti_cheat_warn", board, score, reason: "score_too_high" },
            });
            return { ok: false, message: "分数超出合理上限" };
        }
        return { ok: true, message: "ok" };
    }

    /** 清理过期去重记录 */
    private static evict(now: number): void {
        for (const [key, entry] of dedupCache) {
            if (now - entry.ts > DEDUP_TTL_MS) dedupCache.delete(key);
        }
    }
}
