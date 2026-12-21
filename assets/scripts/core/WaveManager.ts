import { StageConfig, WaveGroup, GameConfig } from "../data/GameConfig";
import { Enemy, Waypoint } from "../entity/Enemy";

/**
 * 波次管理器：按关卡配置逐波刷怪，控制波次间隔与组内出场节奏。
 */
export class WaveManager {
    private stage: StageConfig;
    private path: Waypoint[];
    private stageScale: number;

    private waveIndex = 0;
    private groupQueue: { group: WaveGroup; remaining: number; timer: number }[] = [];
    private breakTimer = 0;       // 波次间歇
    private spawning = false;
    public allSpawned = false;

    constructor(stage: StageConfig, path: Waypoint[], stageScale: number) {
        this.stage = stage;
        this.path = path;
        this.stageScale = stageScale;
    }

    /** 开始第一波 */
    public start(): void {
        this.loadWave(0);
    }

    private loadWave(idx: number): void {
        this.waveIndex = idx;
        this.groupQueue = this.stage.waves[idx].groups.map((g) => ({
            group: g, remaining: g.count, timer: g.delay,
        }));
        this.spawning = true;
    }

    /**
     * 每帧推进；返回本帧新生成的敌军列表
     */
    public tick(dt: number): Enemy[] {
        const spawned: Enemy[] = [];

        if (!this.spawning) {
            // 波次间歇倒计时，结束后进入下一波
            this.breakTimer -= dt;
            if (this.breakTimer <= 0) {
                if (this.waveIndex < this.stage.waves.length - 1) {
                    this.loadWave(this.waveIndex + 1);
                } else {
                    this.allSpawned = true;
                }
            }
            return spawned;
        }

        let anyAlive = false;
        for (const item of this.groupQueue) {
            if (item.remaining <= 0) continue;
            anyAlive = true;
            item.timer -= dt;
            if (item.timer <= 0) {
                const cfg = GameConfig.getEnemy(item.group.enemyId);
                if (cfg) spawned.push(new Enemy(cfg, this.stageScale, this.path[0]));
                item.remaining--;
                item.timer = item.group.interval;
            }
        }

        if (!anyAlive) {
            this.spawning = false;
            this.breakTimer = 3.0; // 波次休整 3 秒
        }
        return spawned;
    }

    public get currentWave(): number { return this.waveIndex + 1; }
    public get totalWaves(): number { return this.stage.waves.length; }
}
