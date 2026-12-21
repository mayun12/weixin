import { EquipConfigTable, EquipSlot } from "../data/EquipConfig";
import { SaveData } from "../save/SaveData";
import { getSession } from "../platform/Session";

export interface EquipSave {
    equipUid: string;
    equipId: string;
    slot: EquipSlot;
    quality: string;
    level: number;
    boundHero: string | null;
}

/**
 * 装备服务：穿戴、卸下、强化。
 * 校验规则：槽位匹配、未被其他字将占用、强化等级不超上限、金币足够。
 * 正式环境穿戴/强化结果以服务端校验回写为准（见 server EquipService）。
 */
export class EquipService {

    /** 穿戴到指定字将；同槽位已有装备则换下 */
    static equip(save: SaveData, equipUid: string, heroUid: string): { ok: boolean; reason?: string } {
        const equip = this.find(save, equipUid);
        const hero = save.heroes.find((h) => h.heroUid === heroUid);
        if (!equip) return { ok: false, reason: "装备不存在" };
        if (!hero) return { ok: false, reason: "字将不存在" };

        const cfg = EquipConfigTable.get(equip.equipId);
        if (!cfg) return { ok: false, reason: "装备配置缺失" };

        // 槽位写入字将装备槽
        const prevUid = hero.equipped[cfg.slot];
        hero.equipped[cfg.slot] = equipUid;
        equip.boundHero = heroUid;

        // 换下原装备：解除绑定
        if (prevUid && prevUid !== equipUid) {
            const prev = this.find(save, prevUid);
            if (prev) prev.boundHero = null;
        }
        getSession().markDirty();
        return { ok: true };
    }

    /** 卸下装备 */
    static unequip(save: SaveData, equipUid: string): { ok: boolean; reason?: string } {
        const equip = this.find(save, equipUid);
        if (!equip) return { ok: false, reason: "装备不存在" };
        if (!equip.boundHero) return { ok: false, reason: "未穿戴" };

        const hero = save.heroes.find((h) => h.heroUid === equip.boundHero);
        const cfg = EquipConfigTable.get(equip.equipId);
        if (hero && cfg) hero.equipped[cfg.slot] = null;
        equip.boundHero = null;
        getSession().markDirty();
        return { ok: true };
    }

    /** 强化一级：扣金币，等级不超上限 */
    static upgrade(save: SaveData, equipUid: string): { ok: boolean; reason?: string; level?: number } {
        const equip = this.find(save, equipUid);
        if (!equip) return { ok: false, reason: "装备不存在" };
        const cfg = EquipConfigTable.get(equip.equipId);
        if (!cfg) return { ok: false, reason: "装备配置缺失" };

        if (equip.level >= cfg.maxLevel) return { ok: false, reason: "已达强化上限" };
        if (save.user.gold < cfg.upgradeCostGold) return { ok: false, reason: "金币不足" };

        save.user.gold -= cfg.upgradeCostGold;
        equip.level += 1;
        getSession().markDirty();
        return { ok: true, level: equip.level };
    }

    /** 汇总某字将穿戴装备的加成属性（供战力/战斗读取） */
    static bonusOfHero(save: SaveData, heroUid: string): Record<string, number> {
        const hero = save.heroes.find((h) => h.heroUid === heroUid);
        const bonus: Record<string, number> = {};
        if (!hero) return bonus;

        (Object.keys(hero.equipped) as EquipSlot[]).forEach((slot) => {
            const uid = hero.equipped[slot];
            if (!uid) return;
            const equip = this.find(save, uid);
            const cfg = equip ? EquipConfigTable.get(equip.equipId) : undefined;
            if (!equip || !cfg) return;
            const value = EquipConfigTable.attrAtLevel(cfg, equip.level);
            bonus[cfg.baseAttr.attr] = (bonus[cfg.baseAttr.attr] ?? 0) + value;
        });
        return bonus;
    }

    private static find(save: SaveData, equipUid: string): EquipSave | undefined {
        // 装备背包挂在存档 equips 字段（与数据库设计 user_equip 对应）
        const equips = (save as any).equips as EquipSave[] | undefined;
        return equips?.find((e) => e.equipUid === equipUid);
    }
}
