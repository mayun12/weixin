import { ArchiveStore } from "./ArchiveStore";
import { PlayerArchive } from "./types";

/** 服务端装备配置（与客户端 equip_config 对齐，服务端留存权威版本） */
interface ServerEquipCfg {
    equipId: string; slot: "weapon" | "armor" | "accessory";
    upgradeCostGold: number; maxLevel: number;
}

const SERVER_EQUIP_CFG: Record<string, ServerEquipCfg> = {
    sword_01: { equipId: "sword_01", slot: "weapon", upgradeCostGold: 60, maxLevel: 10 },
    armor_01: { equipId: "armor_01", slot: "armor", upgradeCostGold: 50, maxLevel: 10 },
    charm_01: { equipId: "charm_01", slot: "accessory", upgradeCostGold: 80, maxLevel: 10 },
};

/** 服务端装备记录（对应 user_equip 表） */
interface ServerEquip {
    equipUid: string; equipId: string; slot: string; level: number; boundHero: string | null;
}

/**
 * 装备穿戴/强化校验：所有变更服务端复核，防止越权穿戴、超上限强化、金币超扣。
 */
export class EquipService {

    /** 穿戴校验 */
    static equip(archive: PlayerArchive, equipUid: string, heroUid: string): { ok: boolean; message: string } {
        const equip = this.findEquip(archive, equipUid);
        const hero = archive.heroes.find((h) => h.heroUid === heroUid);
        if (!equip) return { ok: false, message: "装备不存在" };
        if (!hero) return { ok: false, message: "字将不存在" };

        const cfg = SERVER_EQUIP_CFG[equip.equipId];
        if (!cfg) return { ok: false, message: "装备配置缺失" };

        // 装备只能绑定一名字将；若已绑他人，拒绝
        if (equip.boundHero && equip.boundHero !== heroUid) {
            return { ok: false, message: "装备已被其他字将穿戴" };
        }

        const prevUid = hero.equipped[cfg.slot];
        hero.equipped[cfg.slot] = equipUid;
        equip.boundHero = heroUid;
        if (prevUid && prevUid !== equipUid) {
            const prev = this.findEquip(archive, prevUid);
            if (prev) prev.boundHero = null;
        }
        ArchiveStore.save(archive);
        return { ok: true, message: "ok" };
    }

    /** 卸下校验 */
    static unequip(archive: PlayerArchive, equipUid: string): { ok: boolean; message: string } {
        const equip = this.findEquip(archive, equipUid);
        if (!equip) return { ok: false, message: "装备不存在" };
        if (!equip.boundHero) return { ok: false, message: "未穿戴" };

        const hero = archive.heroes.find((h) => h.heroUid === equip.boundHero);
        const cfg = SERVER_EQUIP_CFG[equip.equipId];
        if (hero && cfg) hero.equipped[cfg.slot] = null;
        equip.boundHero = null;
        ArchiveStore.save(archive);
        return { ok: true, message: "ok" };
    }

    /** 强化校验：等级上限 + 金币原子扣减 */
    static upgrade(archive: PlayerArchive, equipUid: string): { ok: boolean; message: string; level?: number } {
        const equip = this.findEquip(archive, equipUid);
        if (!equip) return { ok: false, message: "装备不存在" };
        const cfg = SERVER_EQUIP_CFG[equip.equipId];
        if (!cfg) return { ok: false, message: "装备配置缺失" };

        if (equip.level >= cfg.maxLevel) return { ok: false, message: "已达强化上限" };
        if (!ArchiveStore.deductCurrency(archive, "gold", cfg.upgradeCostGold)) {
            return { ok: false, message: "金币不足" };
        }
        equip.level += 1;
        ArchiveStore.save(archive);
        return { ok: true, message: "ok", level: equip.level };
    }

    private static findEquip(archive: PlayerArchive, equipUid: string): ServerEquip | undefined {
        const equips = (archive as any).equips as ServerEquip[] | undefined;
        return equips?.find((e) => e.equipUid === equipUid);
    }
}
