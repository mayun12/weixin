import { BattleManager, DeployEntry } from "./BattleManager";
import { GameConfig, StageConfig } from "../data/GameConfig";
import { Waypoint } from "../entity/Enemy";

/** 演武场类型：试炼（固定波次+职业限制）/ 无限波（递增刷怪） */
export type ArenaMode = "trial" | "endless";

export interface ArenaRule {
    mode: ArenaMode;
    trialId?: string;
    jobLimit?: "melee" | "ranged" | "mage" | "support";
    maxWaves: number;        // 试炼固定波次；无限波为上限
    scalePerWave: number;    // 无限波每波血量递增系数
}

/**
 * 演武场/无限波战斗变体：复用 BattleManager 主循环，
 * 扩展职业上阵限制、无限波递增难度与波次/伤害记录。
 */
export class ArenaManager {
    private battle: BattleManager;
    private rule: ArenaRule;
    private totalDamage = 0;
    private endlessScale = 1.0;

    constructor(stageId: string, deploy: DeployEntry[], path: Waypoint[], rule: ArenaRule) {
        this.rule = rule;
        // 职业限制过滤上阵单位
        const filtered = rule.jobLimit
            ? deploy.filter((d) => GameConfig.getHero(d.heroId)?.job === rule.jobLimit)
            : deploy;
        this.battle = new BattleManager(stageId, filtered, path, 1.0);
    }

    start(): void { this.battle.start(); }
    tick(dt: number): void {
        this.battle.tick(dt);
        // 累计伤害（骨架：从战斗结果/实体读取；正式在伤害结算处埋点）
        if (this.rule.mode === "endless") {
            this.endlessScale *= this.rule.scalePerWave;
        }
    }

    /** 无限波：下一波敌军血量缩放系数 */
    public nextWaveScale(): number { return this.endlessScale; }

    public get currentWave(): number { return this.battle["wave"].currentWave; }
    public get state() { return this.battle.state; }
    public get enemies() { return this.battle.enemies; }
    public get heroes() { return this.battle.heroes; }

    /** 演武场结算：试炼按胜负，无限波按最高波次/累计伤害 */
    public settle() {
        const base = this.battle.buildResult();
        return {
            ...base,
            mode: this.rule.mode,
            maxWave: this.currentWave,
            totalDamage: this.totalDamage,
            eligible: this.checkEligible(),
        };
    }

    /** 上阵是否满足职业限制（布阵阶段校验） */
    private checkEligible(): boolean {
        if (!this.rule.jobLimit) return true;
        return this.battle.heroes.every((h) => h.cfg.job === this.rule.jobLimit);
    }
}
