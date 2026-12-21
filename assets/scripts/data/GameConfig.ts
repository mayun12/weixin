import { JsonAsset, resources } from "cc";
import { EquipConfig, EquipConfigTable } from "./EquipConfig";

/** 品质 / 职业 / 阵营枚举 */
export type Quality = "green" | "blue" | "yellow" | "red";
export type Job = "melee" | "ranged" | "mage" | "support";
export type Camp = "camp_shu" | "camp_han" | "camp_wei";

export interface HeroConfig {
    heroId: string;
    name: string;
    glyph: string;
    quality: Quality;
    camp: Camp;
    job: Job;
    atk: number;
    hp: number;
    aspd: number;      // 次/秒
    rng: number;       // 格
    skillId: string;
    moraleCost: number;
    growthAtk: number;
    growthHp: number;
    starUpCoeff: number[];
}

export interface EnemyConfig {
    enemyId: string;
    enemyType: "normal" | "fast" | "tank" | "mage" | "boss";
    hp: number;
    atk: number;
    armor: number;
    speed: number;    // 格/秒
    skillId?: string;
    scaleByStage: Record<string, number>;
}

export interface WaveGroup {
    enemyId: string;
    count: number;
    interval: number;
    delay: number;
}

export interface StageConfig {
    stageId: string;
    chapter: number;
    wallHp: number;
    slots: { x: number; y: number }[];
    waves: { groups: WaveGroup[] }[];
    starCondition: { twoStarHpRate: number; threeStarHpRate: number };
    reward: { gold: number; expItem: number; fragDrop: string[] };
}

/** 演武场试炼规则 */
export interface ArenaTrialCfg {
    trialId: string; name: string; desc: string;
    jobLimit: "melee" | "ranged" | "mage" | "support";
    staminaCost: number; waves: number;
    reward: { gold: number; soul: number; expItem: number };
}

/** 成就条件与奖励 */
export interface AchievementCfg {
    achId: string; name: string; desc: string;
    cond: { type: "stage_cleared" | "hero_count" | "total_stars" | "endless_wave"; target: number };
    reward: { gold?: number; soul?: number };
}

/** 活动配置 */
export interface ActivityCfg {
    activityId: string; name: string; desc: string;
    type: "login" | "quest" | "exchange";
    target: number;
    reward: { gold?: number; soul?: number; fragment?: string; stamina?: number };
    startAt: number; endAt: number;
}

type ConfigKey = "heroes" | "enemies" | "stages" | "trials" | "achievements" | "equips" | "activities";

const CONFIG_FILES: { path: string; key: ConfigKey }[] = [
    { path: "config/hero_config", key: "heroes" },
    { path: "config/enemy_config", key: "enemies" },
    { path: "config/stage_config", key: "stages" },
    { path: "config/arena_config", key: "trials" },
    { path: "config/achievement_config", key: "achievements" },
    { path: "config/equip_config", key: "equips" },
    { path: "config/activity_config", key: "activities" },
];

/** 远程配置下发结构 */
export interface RemoteConfigPayload {
    version?: number;
    configs?: Partial<Record<ConfigKey, unknown[]>>;
}

/**
 * 配置表管理器：启动时从 resources/config 加载 JSON，
 * 后续按 id 查表。静态配置不随玩家变化，可走热更新。
 *  - load：首次全量加载；
 *  - reload：热更新后重载（可传入远程配置覆盖），变更回调通知界面刷新；
 *  - 分包：体积大的立绘/音效不走 resources 全量，按界面按需加载（见 EffectManager/SoundManager 预留）。
 */
export class GameConfig {
    private static heroes: Map<string, HeroConfig> = new Map();
    private static enemies: Map<string, EnemyConfig> = new Map();
    private static stages: Map<string, StageConfig> = new Map();
    private static trials: ArenaTrialCfg[] = [];
    private static achievements: AchievementCfg[] = [];
    private static activities: ActivityCfg[] = [];
    private static version = 0;
    private static changeCallbacks: (() => void)[] = [];

    /** 配置变更回调注册（热更新重载后触发，界面据此刷新列表/按钮态） */
    static onConfigChange(cb: () => void): void { this.changeCallbacks.push(cb); }

    /** 当前配置版本号 */
    static get configVersion(): number { return this.version; }

    /** 预加载全部配置（在启动脚本中 await 调用一次） */
    public static load(): Promise<void> {
        return new Promise((resolve, reject) => {
            let done = 0;
            CONFIG_FILES.forEach((f) => {
                resources.load(f.path, JsonAsset, (err, asset) => {
                    if (err) { reject(err); return; }
                    this.apply(f.key, asset.json as any);
                    if (++done === CONFIG_FILES.length) resolve();
                });
            });
        });
    }

    /**
     * 热更新重载：优先用传入的远程配置覆盖对应表；未下发的表沿用当前内存（本地 resources 已加载）。
     * @param remote 远程拉取的配置（可选）；version 高于当前才覆盖
     */
    public static async reload(remote?: RemoteConfigPayload): Promise<void> {
        if (remote?.version && remote.version <= this.version) return; // 版本不更新，跳过
        if (remote?.configs) {
            (Object.entries(remote.configs) as [ConfigKey, unknown[]][]).forEach(([key, list]) => {
                if (list) this.apply(key, { [this.keyField(key)]: list });
            });
        }
        if (remote?.version) this.version = remote.version;
        this.changeCallbacks.forEach((cb) => { try { cb(); } catch (e) { console.error(e); } });
    }

    /** 解析单张配置表到内存结构 */
    private static apply(key: ConfigKey, data: any): void {
        switch (key) {
            case "heroes":
                this.heroes = new Map((data.heroes as HeroConfig[]).map((h) => [h.heroId, h]));
                break;
            case "enemies":
                this.enemies = new Map((data.enemies as EnemyConfig[]).map((e) => [e.enemyId, e]));
                break;
            case "stages":
                this.stages = new Map((data.stages as StageConfig[]).map((s) => [s.stageId, s]));
                break;
            case "trials":
                this.trials = data.trials as ArenaTrialCfg[];
                break;
            case "achievements":
                this.achievements = data.achievements as AchievementCfg[];
                break;
            case "equips":
                EquipConfigTable.setAll(data.equips as EquipConfig[]);
                break;
            case "activities":
                this.activities = data.activities as ActivityCfg[];
                break;
        }
    }

    private static keyField(key: ConfigKey): string {
        switch (key) {
            case "heroes": return "heroes";
            case "enemies": return "enemies";
            case "stages": return "stages";
            case "trials": return "trials";
            case "achievements": return "achievements";
            case "equips": return "equips";
            case "activities": return "activities";
        }
    }

    public static getHero(id: string): HeroConfig | undefined { return this.heroes.get(id); }
    public static getEnemy(id: string): EnemyConfig | undefined { return this.enemies.get(id); }
    public static getStage(id: string): StageConfig | undefined { return this.stages.get(id); }

    /** 全量字将配置（图鉴/收集遍历用，按配置表顺序） */
    public static allHeroes(): HeroConfig[] { return Array.from(this.heroes.values()); }

    /** 演武场试炼规则列表 */
    public static allTrials(): ArenaTrialCfg[] { return this.trials; }

    /** 成就配置列表 */
    public static allAchievements(): AchievementCfg[] { return this.achievements; }

    /** 活动配置列表 */
    public static allActivities(): ActivityCfg[] { return this.activities; }
}
