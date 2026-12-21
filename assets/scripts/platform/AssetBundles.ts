import { assetManager, Asset, Prefab, SpriteFrame, AudioClip } from "cc";

/**
 * 分包 / 远程 bundle 按需加载与预加载编排。
 *
 * 策略：
 *   - 首包只放启动主界面 + 基础战斗场景的最小必需资源（主界面预制体、基础按钮图、BGM）；
 *   - 大资源走分包 bundle：
 *       hero      → 字将立绘 / 头像 / 卡牌（SpriteFrame）
 *       fx        → 受击 / 死亡 / 大招特效（Prefab + Particle）
 *       audio     → 战斗音效 / UI 音效（AudioClip）
 *       codex     → 图鉴全量条目（配置遍历生成后按需渲染，资源量较大）
 *       equip     → 装备图标与预览
 *   - 分包名对应 Cocos 构建时在"资源管理 → Asset Bundle"里配置的分组名；
 *   - 骨架阶段 bundle 目录可留空，AssetBundles 对不存在的 bundle 会降级为警告日志而非崩溃。
 *
 * 预加载编排：Bootstrap 启动后按 PRIORITY_BUNDLES 并行预加载；主界面 idle 时后台预加载 SECONDARY_BUNDLES。
 * 资源回收：战斗场景离开后调用 unloadBundle("fx") 释放特效内存；Bundle 引用计数降到 0 时自动卸载。
 */

// ===================== 分包策略配置 =====================

/** 必预加载包：主界面展示/交互必需，进入主界面后立即并行加载 */
export const PRIORITY_BUNDLES = ["hero", "fx"];

/** 次预加载包：主界面 idle 时后台加载，进入对应功能前也会按需 loadBundle */
export const SECONDARY_BUNDLES = ["audio", "codex", "equip"];

/** 场景 → 需要常驻的 bundle 映射；场景退出后可安全 unload 不在新场景里的 bundle */
export const SCENE_BUNDLES: Record<string, string[]> = {
    "BattleScene": ["hero", "fx", "audio"],
    "HomeScene":   ["hero", "codex", "equip"],
};

type AssetType = typeof Prefab | typeof SpriteFrame | typeof AudioClip | typeof Asset;

// ===================== 内部状态 =====================

const bundleCache = new Map<string, ReturnType<typeof assetManager.getBundle>>();
const assetCache = new Map<string, Asset>();

/** 正在加载的 bundle Promise：同一个 bundle 并发请求合并成一次加载 */
const loadingBundles = new Map<string, Promise<any>>();

/** 加载统计：用于 PerfMonitor 上报下载耗时 */
const bundleStats = new Map<string, { loadedAt: number; loadMs: number }>();

// ===================== 核心加载 =====================

function loadBundle(name: string): Promise<any> {
    const cached = bundleCache.get(name);
    if (cached) return Promise.resolve(cached);

    const inFlight = loadingBundles.get(name);
    if (inFlight) return inFlight;   // 合并并发请求

    const start = Date.now();
    const p = new Promise((resolve, reject) => {
        assetManager.loadBundle(name, (err, bundle) => {
            if (err) {
                console.warn(`[AssetBundles] 加载 bundle "${name}" 失败（骨架阶段可忽略）:`, err.message);
                loadingBundles.delete(name);
                reject(err);
                return;
            }
            bundleCache.set(name, bundle);
            bundleStats.set(name, { loadedAt: Date.now(), loadMs: Date.now() - start });
            loadingBundles.delete(name);
            resolve(bundle);
        });
    }).catch((e) => { loadingBundles.delete(name); throw e; });

    loadingBundles.set(name, p);
    return p;
}

async function loadAsset<T extends Asset>(bundleName: string, path: string, type: AssetType): Promise<T> {
    const key = `${bundleName}:${path}`;
    const hit = assetCache.get(key);
    if (hit) return hit as T;
    const bundle = await loadBundle(bundleName);
    return new Promise((resolve, reject) => {
        bundle.load(path, type, (err, asset) => {
            if (err) { reject(err); return; }
            assetCache.set(key, asset);
            resolve(asset as T);
        });
    });
}

// ===================== 公开 API =====================

export class AssetBundles {
    /** 加载分包预制体（特效/弹窗/字将节点） */
    static loadPrefab(bundle: string, path: string) { return loadAsset<Prefab>(bundle, path, Prefab); }

    /** 加载分包精灵帧（立绘/头像/图标） */
    static loadSpriteFrame(bundle: string, path: string) { return loadAsset<SpriteFrame>(bundle, path, SpriteFrame); }

    /** 加载分包音频（战斗/界面音效） */
    static loadAudioClip(bundle: string, path: string) { return loadAsset<AudioClip>(bundle, path, AudioClip); }

    /** 预加载单个分包（进入主界面前可调用，避免首次进入卡顿） */
    static preload(bundle: string): Promise<void> {
        return loadBundle(bundle).then(() => undefined);
    }

    /**
     * Bootstrap 启动时的并行预加载：PRIORITY_BUNDLES 先并行加载，全部完了再后台 preload SECONDARY_BUNDLES。
     * 任一优先级包加载失败不阻塞其他包；骨架阶段可安全降级。
     */
    static async preloadAll(): Promise<void> {
        const results = await Promise.allSettled(PRIORITY_BUNDLES.map((b) => loadBundle(b)));
        results.forEach((r, i) => {
            if (r.status === "rejected") {
                console.warn(`[AssetBundles] 优先级包 "${PRIORITY_BUNDLES[i]}" 预加载失败:`, (r as PromiseRejectedResult).reason?.message);
            }
        });
        // 后台加载次优先级包（不阻塞启动返回）
        void Promise.allSettled(SECONDARY_BUNDLES.map((b) => loadBundle(b)));
    }

    /** 卸载 bundle 并释放其缓存的 asset（场景退出时调用）。force=false 时只卸载 assetCache，bundle 引用保持便于后续复用。 */
    static unloadBundle(bundle: string, assetPaths?: string[]): void {
        if (assetPaths && assetPaths.length > 0) {
            // 只卸指定路径的 asset
            for (const path of assetPaths) assetCache.delete(`${bundle}:${path}`);
        } else {
            // 卸整个 bundle 的 asset
            for (const key of assetCache.keys()) {
                if (key.startsWith(`${bundle}:`)) assetCache.delete(key);
            }
        }
        const b = bundleCache.get(bundle);
        if (b) try { (b as any).releaseAll?.(); } catch { /* 骨架降级 */ }
    }

    /** 切换场景：卸载旧场景专属 bundle，加载新场景必需 bundle */
    static async switchSceneBundles(from: string, to: string): Promise<void> {
        const oldBundles = SCENE_BUNDLES[from] ?? [];
        const newBundles = SCENE_BUNDLES[to] ?? [];
        const keep = new Set(newBundles);
        for (const b of oldBundles) {
            if (!keep.has(b)) this.unloadBundle(b);
        }
        await Promise.allSettled(newBundles.map((b) => loadBundle(b)));
    }

    /** 清空所有缓存（测试/热更场景） */
    static clearAll(): void {
        assetCache.clear();
        bundleCache.clear();
        assetManager.releaseAll();
    }

    /** 包加载统计：供 PerfMonitor 观察分包加载耗时分布 */
    static getStats(): Record<string, { loadedAt: number; loadMs: number }> {
        return Object.fromEntries(bundleStats);
    }
}
