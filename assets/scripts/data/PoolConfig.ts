/** 卡池配置：概率按万分比，保底计数独立（对应数值文档 7.2） */
export interface PoolEntry {
    heroId: string;
    weight: number;      // 权重
    quality: "green" | "blue" | "yellow" | "red";
    isFragment: boolean;// 是否以碎片形式产出
    fragmentCount: number;
}

export interface PoolConfig {
    poolId: string;
    name: string;
    singleCost: number;    // 单抽将魂消耗
    tenCost: number;        // 十连消耗
    pityEpic: number;       // 史诗保底抽数
    pityLegend: number;     // 传说保底抽数
    entries: PoolEntry[];
}

/** 常驻池示例：概率需在游戏内公示 */
export const DEFAULT_POOL: PoolConfig = {
    poolId: "pool_normal",
    name: "常驻将星池",
    singleCost: 10,
    tenCost: 90,
    pityEpic: 30,
    pityLegend: 80,
    entries: [
        { heroId: "hero_lv", weight: 5500, quality: "green", isFragment: false, fragmentCount: 1 },
        { heroId: "hero_liu", weight: 1200, quality: "yellow", isFragment: true, fragmentCount: 20 },
        { heroId: "hero_zhang", weight: 300, quality: "red", isFragment: true, fragmentCount: 10 },
        // 其余稀有/普通条目按配置表扩充
    ],
};
