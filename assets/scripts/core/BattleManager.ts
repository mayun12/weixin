import { GameConfig, StageConfig } from "../data/GameConfig";
import { Hero } from "../entity/Hero";
import { Enemy, Waypoint } from "../entity/Enemy";
import { WaveManager } from "./WaveManager";
import { BattleResult } from "./BattleResult";

export enum BattleState {
    Idle = "idle",
    Fighting = "fighting",
    Victory = "victory",
    Defeat = "defeat",
}

/** 出战编队条目：对应存档字将实例 */
export interface DeployEntry {
    heroUid: string;
    heroId: string;
    level: number;
    star: number;
}

/**
 * 战斗主循环管理器：不依赖 Cocos 节点，纯逻辑驱动，
 * 视图组件每帧读取 heroes / enemies / state 刷新表现。
 */
export class BattleManager {
    public stage: StageConfig;
    public heroes: Hero[] = [];
    public enemies: Enemy[] = [];
    public state: BattleState = BattleState.Idle;
    public wallHp: number;
    public wallHpMax: number;

    private wave: WaveManager;
    private path: Waypoint[];
    private stageScale: number;
    private speed = 1;          // 1x / 2x
    private paused = false;

    constructor(stageId: string, deploy: DeployEntry[], path: Waypoint[], stageScale = 1.0) {
        const cfg = GameConfig.getStage(stageId);
        if (!cfg) throw new Error(`stage not found: ${stageId}`);
        this.stage = cfg;
        this.path = path;
        this.stageScale = stageScale;
        this.wallHpMax = cfg.wallHp;
        this.wallHp = cfg.wallHp;

        // 按防守格位依次布阵
        deploy.forEach((d, i) => {
            const heroCfg = GameConfig.getHero(d.heroId);
            const slot = cfg.slots[i];
            if (heroCfg && slot) this.heroes.push(new Hero(heroCfg, d.level, d.star, slot, d.heroUid));
        });

        this.wave = new WaveManager(cfg, path, stageScale);
    }

    public start(): void {
        this.state = BattleState.Fighting;
        this.wave.start();
    }

    public setSpeed(s: number): void { this.speed = s; }
    public setPaused(p: boolean): void { this.paused = p; }

    /** 主循环节拍，dt 为真实帧间隔（秒） */
    public tick(dt: number): void {
        if (this.state !== BattleState.Fighting || this.paused) return;
        const step = dt * this.speed;

        // 1. 刷怪
        this.enemies.push(...this.wave.tick(step));

        // 2. 字将攻击
        for (const hero of this.heroes) hero.tick(step, this.enemies);

        // 3. 敌军移动与扣血
        for (const e of this.enemies) {
            const leaked = e.tick(step, this.path);
            if (leaked && !e.leaked) continue;
            if (e.leaked) {
                this.wallHp = Math.max(0, this.wallHp - this.leakDamage(e));
            }
        }

        // 4. 清理死亡/漏网敌军
        this.enemies = this.enemies.filter((e) => !e.dead && !e.leaked);

        // 5. 胜负判定
        if (this.wallHp <= 0) {
            this.state = BattleState.Defeat;
        } else if (this.wave.allSpawned && this.enemies.length === 0) {
            this.state = BattleState.Victory;
        }
    }

    private leakDamage(e: Enemy): number {
        // Boss 突破扣更多城墙血量
        return e.cfg.enemyType === "boss" ? 25 : e.cfg.enemyType === "tank" ? 10 : 5;
    }

    /** 点击字将释放大招；返回是否成功释放 */
    public castSkill(heroUid: string): boolean {
        const hero = this.heroes.find((h) => h.heroUid === heroUid)
            ?? this.heroes.find((h) => h.cfg.heroId === heroUid);
        return hero?.castSkill(this.enemies) ?? false;
    }

    /** 生成结算结果（上报服务端复核） */
    public buildResult(): BattleResult {
        const rate = this.wallHpMax > 0 ? this.wallHp / this.wallHpMax : 0;
        let stars = 0;
        if (this.state === BattleState.Victory) {
            stars = 1;
            if (rate >= this.stage.starCondition.twoStarHpRate) stars = 2;
            if (rate >= this.stage.starCondition.threeStarHpRate) stars = 3;
        }
        return {
            stageId: this.stage.stageId,
            victory: this.state === BattleState.Victory,
            stars,
            wallHpRate: rate,
            remainingHeroes: this.heroes.filter((h) => !h.dead).length,
            totalHeroes: this.heroes.length,
            wavesCleared: this.wave.currentWave,
            totalWaves: this.wave.totalWaves,
            team: this.heroes.map((h) => ({
                heroUid: h.heroUid, heroId: h.cfg.heroId, level: h.level, star: h.star,
            })),
            timestamp: Date.now(),
        };
    }
}
