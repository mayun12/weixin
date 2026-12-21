import { readFileSync, existsSync } from "fs";
import { join } from "path";

/**
 * 关卡配置服务端读取：与客户端 assets/config/stage_config.json 同口径。
 * 骨架从本地配置目录读取；接运营后台/配置中心后替换为库表读取。
 * 读取失败或缺条目时回退骨架默认值，保证结算不阻断。
 */

export interface StageReward {
    gold: number;
    expItem: number;
    fragDrop: string[];
}

export interface StageConfigEntry {
    stageId: string;
    chapter: number;
    wallHp: number;
    starCondition: { twoStarHpRate: number; threeStarHpRate: number };
    reward: StageReward;
}

const DEFAULT_REWARD: StageReward = { gold: 120, expItem: 3, fragDrop: [] };
const DEFAULT_STAR = { twoStarHpRate: 0.5, threeStarHpRate: 0.8 };

let cache: Map<string, StageConfigEntry> | null = null;

function configPath(): string {
    return process.env.CONFIG_DIR
        ? join(process.env.CONFIG_DIR, "stage_config.json")
        : join(process.cwd(), "..", "assets", "config", "stage_config.json");
}

/** 把 JSON 中的 // 单行注释和 /* 块注释去掉，保留字符串里的内容。支持 assets/config/ 下的 JSONC 配置。 */
function stripJsonComments(text: string): string {
    return text.replace(
        /("(?:[^"\\]|\\.)*")|\/\*[\s\S]*?\*\/|\/\/[^\n]*/g,
        (m, str) => str ?? ""
    );
}

/** 加载关卡配置（带缓存）；文件缺失/解析失败返回空表 */
function load(): Map<string, StageConfigEntry> {
    if (cache) return cache;
    cache = new Map();
    const path = configPath();
    if (!existsSync(path)) return cache;
    try {
        const raw = JSON.parse(stripJsonComments(readFileSync(path, "utf-8"))) as { stages?: StageConfigEntry[] };
        (raw.stages ?? []).forEach((s) => {
            cache!.set(s.stageId, {
                stageId: s.stageId,
                chapter: s.chapter ?? 1,
                wallHp: s.wallHp ?? 100,
                starCondition: s.starCondition ?? DEFAULT_STAR,
                reward: s.reward ?? DEFAULT_REWARD,
            });
        });
    } catch (e) {
        console.error("[stageConfig] 读取关卡配置失败", e);
        cache = new Map();
    }
    return cache;
}

/** 取关卡配置；不存在返回 undefined */
export function getStageConfig(stageId: string): StageConfigEntry | undefined {
    return load().get(stageId);
}

/** 取关卡金币奖励；缺配置回退默认 120 */
export function stageRewardGold(stageId: string): number {
    return getStageConfig(stageId)?.reward.gold ?? DEFAULT_REWARD.gold;
}

/** 星级阈值：返回 {two, three} 血量比例；缺配置回退默认 0.5 / 0.8 */
export function starThresholds(stageId: string): { two: number; three: number } {
    const sc = getStageConfig(stageId)?.starCondition;
    return { two: sc?.twoStarHpRate ?? DEFAULT_STAR.twoStarHpRate, three: sc?.threeStarHpRate ?? DEFAULT_STAR.threeStarHpRate };
}

/** 测试/热更时清缓存 */
export function resetStageConfigCache(): void { cache = null; }
