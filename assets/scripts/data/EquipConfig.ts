export type EquipSlot = "weapon" | "armor" | "accessory";

export interface EquipConfig {
    equipId: string;
    name: string;
    slot: EquipSlot;
    quality: "green" | "blue" | "yellow" | "red";
    baseAttr: { attr: "atk" | "hp" | "morale" | "aspd" | "rng"; value: number };
    upgradeCostGold: number;
    maxLevel: number;
}

/**
 * 装备配置表。配置由 GameConfig 统一加载后注入（equip_config.json），
 * 业务通过 EquipConfigTable.get / attrAtLevel 读取。
 */
export class EquipConfigTable {
    private static map: Map<string, EquipConfig> = new Map();

    /** 由 GameConfig 加载完成后注入装备配置 */
    static setAll(list: EquipConfig[]): void {
        this.map = new Map(list.map((e) => [e.equipId, e]));
    }

    static get(id: string): EquipConfig | undefined { return this.map.get(id); }

    /** 强化一级属性成长（示例：每级 +20% 基础值） */
    static attrAtLevel(cfg: EquipConfig, level: number): number {
        return Math.round(cfg.baseAttr.value * (1 + 0.2 * (level - 1)));
    }
}
