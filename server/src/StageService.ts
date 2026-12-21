import { ArchiveStore } from "./ArchiveStore";
import { AntiCheat } from "./AntiCheat";
import { trackEvent } from "./repository/db/trackEvent";
import { stageRewardGold, starThresholds } from "./repository/db/stageConfig";
import { PlayerArchive, SettleReport } from "./types";

/**
 * 战斗结算服务：复核客户端上报结果，服务端发奖。
 * 校验原则：不信任客户端提交的星级与奖励，关键条件在服务端按关卡配置与编队复核；
 * 集中校验走 AntiCheat（时效/去重/一致性/合法性），通过后按服务端口径评星发奖。
 */
export class StageService {

    /** 复核并结算 */
    static settle(archive: PlayerArchive, report: SettleReport): { ok: boolean; message: string; stars: number; gold: number } {
        // 集中复核：时效 / 去重 / 编队一致性 / 数值合法性 / 合理性
        const check = AntiCheat.check(archive, report);
        if (!check.ok) {
            trackEvent({
                event: "battle_settle", openid: archive.user.openid,
                payload: { kind: "anti_cheat_block", stageId: report.stageId, reason: check.message },
            });
            return { ok: false, message: check.message, stars: 0, gold: 0 };
        }
        // 胜负复核：仅当上报胜利时，按剩余血量比例对照关卡配置阈值重新评星（服务端口径）
        let stars = 0;
        let gold = 0;
        if (report.victory) {
            stars = this.rateStars(report.stageId, report.wallHpRate);
            // 奖励由服务端按关卡配置发放，缺配置回退默认值
            gold = stageRewardGold(report.stageId);
            ArchiveStore.addCurrency(archive, "gold", gold);

            const prev = archive.stages[report.stageId];
            ArchiveStore.updateStage(archive, report.stageId, {
                stars: Math.max(prev?.stars ?? 0, stars),
                cleared: true,
                attempts: (prev?.attempts ?? 0) + 1,
            });
        } else {
            // 失败仅记录挑战次数，不发奖励
            const prev = archive.stages[report.stageId];
            ArchiveStore.updateStage(archive, report.stageId, {
                stars: prev?.stars ?? 0,
                cleared: prev?.cleared ?? false,
                attempts: (prev?.attempts ?? 0) + 1,
            });
        }

        ArchiveStore.save(archive);
        return { ok: true, message: "ok", stars, gold };
    }

    /** 星级评定：对照关卡配置 starCondition 的血量阈值；缺配置回退默认 0.8 / 0.5 */
    private static rateStars(stageId: string, hpRate: number): number {
        const { two, three } = starThresholds(stageId);
        if (hpRate >= three) return 3;
        if (hpRate >= two) return 2;
        return 1;
    }
}
