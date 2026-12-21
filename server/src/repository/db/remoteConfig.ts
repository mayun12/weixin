import { readFileSync, existsSync } from "fs";
import { join } from "path";
import { serverConfig } from "../../config";

/**
 * 远程配置下发骨架：客户端启动/热更时按版本拉取配置表。
 * 正式环境配置存运营后台/数据库，按版本号下发；骨架先从客户端 assets/config 本地 JSON 读取兜底。
 *
 * 下发口径：
 *  - version 高于客户端本地版本才覆盖；
 *  - 各表为可选字段，缺省表示沿用客户端本地 resources 配置；
 *  - 数值/概率/保底等关键口径仍以服务端业务服务复核为准，远程配置仅驱动展示与默认值。
 */

export type ConfigTableKey = "heroes" | "enemies" | "stages" | "trials" | "achievements" | "equips" | "activities";

export interface RemoteConfig {
    version: number;
    configs: Partial<Record<ConfigTableKey, unknown[]>>;
}

/** 配置表 key → 客户端本地 JSON 文件与顶层字段名 */
const CONFIG_FILE_MAP: Record<ConfigTableKey, { file: string; field: string }> = {
    heroes:      { file: "hero_config.json", field: "heroes" },
    enemies:     { file: "enemy_config.json", field: "enemies" },
    stages:      { file: "stage_config.json", field: "stages" },
    trials:      { file: "arena_config.json", field: "trials" },
    achievements:{ file: "achievement_config.json", field: "achievements" },
    equips:      { file: "equip_config.json", field: "equips" },
    activities:  { file: "activity_config.json", field: "activities" },
};

/** 配置目录（服务端相对 assets/config；打包/部署时可由 CONFIG_DIR 环境变量覆盖） */
function configDir(): string {
    return process.env.CONFIG_DIR ?? join(process.cwd(), "..", "assets", "config");
}

/** 读取单张本地配置表；文件缺失或解析失败返回 undefined，不阻断启动 */
function readLocalTable(key: ConfigTableKey): unknown[] | undefined {
    const { file, field } = CONFIG_FILE_MAP[key];
    const path = join(configDir(), file);
    if (!existsSync(path)) return undefined;
    try {
        const raw = JSON.parse(readFileSync(path, "utf-8")) as Record<string, unknown>;
        const list = raw[field];
        return Array.isArray(list) ? list : undefined;
    } catch (e) {
        console.error("[remoteConfig] 读取配置失败", file, e);
        return undefined;
    }
}

/**
 * 取远程配置；clientVersion 不低于当前版本时返回 null，表示无需更新。
 * 骨架：加载全部本地配置表作为下发内容；接运营后台后改为从库表/配置中心读取。
 */
export function getRemoteConfig(clientVersion: number): RemoteConfig | null {
    if (clientVersion >= serverConfig.configVersion) return null;
    const configs: Partial<Record<ConfigTableKey, unknown[]>> = {};
    (Object.keys(CONFIG_FILE_MAP) as ConfigTableKey[]).forEach((key) => {
        const list = readLocalTable(key);
        if (list) configs[key] = list;
    });
    return { version: serverConfig.configVersion, configs };
}

/** 手动注入远程配置（运营后台/热更后台写入时调用；骨架预留） */
export type RemoteConfigSource = Partial<Record<ConfigTableKey, unknown[]>>;
