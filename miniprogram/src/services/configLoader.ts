// 配置表加载器 — Taro 编译时直接 import JSON （已 strip 掉 // 注释）
// 配置字段名和业务层类型不完全一致，这里做统一映射
// eslint-disable-next-line @typescript-eslint/no-var-requires
import heroConfigRaw from "../../assets/config/hero_config.json";
// eslint-disable-next-line @typescript-eslint/no-var-requires
import enemyConfigRaw from "../../assets/config/enemy_config.json";
// eslint-disable-next-line @typescript-eslint/no-var-requires
import stageConfigRaw from "../../assets/config/stage_config.json";

type HeroRaw = any;
type EnemyRaw = any;
type StageRaw = any;

export interface HeroDef {
  heroId: string;
  name: string;
  glyph: string;
  job: string;        // melee/ranged/mage/support
  quality: string;
  hp: number;
  atk: number;
  aspd: number;
  rng: number;
}

export interface EnemyDef {
  enemyId: string;
  name: string;        // 映射自 enemyType
  hp: number;
  atk: number;
  armor: number;
  speed: number;
  isBoss?: boolean;
}

export interface EnemyGroup { enemyId: string; count: number; interval: number; delay: number }
export interface StageWave { groups: EnemyGroup[] }
export interface StageDef {
  stageId: string;
  chapter: number;
  name: string;
  wallHp: number;
  waves: StageWave[];
  starCondition: { twoStarHpRate: number; threeStarHpRate: number };
  reward: { gold: number; expItem: number };
}

export const HEROES: HeroDef[] = (heroConfigRaw as { heroes: HeroRaw[] }).heroes.map(h => ({
  heroId: h.heroId, name: h.name, glyph: h.glyph ?? "?", job: h.job ?? h.class ?? "melee",
  quality: String(h.quality ?? "green"), hp: h.hp, atk: h.atk, aspd: h.aspd ?? 1.0, rng: h.rng ?? 1.0
}));

const ENEMY_TYPE_NAMES: Record<string, string> = {
  infantry: "步兵", rider: "快马", heavy: "重甲", warlock: "术士",
  infantry_elite: "精英步兵", boss_1: "章末Boss一", boss_2: "章末Boss二",
  boss_3: "章末Boss三", boss_4: "章末Boss四"
};
export const ENEMIES: EnemyDef[] = (enemyConfigRaw as { enemies: EnemyRaw[] }).enemies.map(e => ({
  enemyId: e.enemyId, name: ENEMY_TYPE_NAMES[e.enemyId] ?? e.enemyType ?? e.enemyId,
  hp: e.hp, atk: e.atk, armor: e.armor ?? 0, speed: e.speed ?? 1.0,
  isBoss: e.isBoss ?? e.enemyId.startsWith("boss_")
}));

export const STAGES: StageDef[] = (stageConfigRaw as { stages: StageRaw[] }).stages.map(s => ({
  stageId: s.stageId, chapter: s.chapter, name: s.name, wallHp: s.wallHp,
  waves: s.waves, starCondition: s.starCondition, reward: s.reward
}));

export function getHero(id: string): HeroDef | undefined { return HEROES.find(h => h.heroId === id); }
export function getEnemy(id: string): EnemyDef | undefined { return ENEMIES.find(e => e.enemyId === id); }
export function getStage(id: string): StageDef | undefined { return STAGES.find(s => s.stageId === id); }

// ============ emoji 占位 ============
const ENEMY_EMOJI: Record<string, string> = {
  infantry: "🗡️", rider: "🐎", heavy: "🛡️", warlock: "🔮",
  infantry_elite: "⚔️", boss_1: "👹", boss_2: "🐉", boss_3: "💀", boss_4: "🔥"
};
export function enemyEmoji(id: string) { return ENEMY_EMOJI[id] ?? "👾"; }

const CLASS_EMOJI: Record<string, string> = {
  melee: "⚔️", ranged: "🏹", mage: "🔮", support: "✨"
};
export function heroEmoji(h: HeroDef) { return CLASS_EMOJI[h.job] ?? "⚔️"; }
