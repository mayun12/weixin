import { SaveData } from "../save/SaveData";
import { EquipService } from "./EquipService";
import { getSession } from "../platform/Session";
import { getRemote } from "../platform/RemoteService";

/**
 * 装备界面控制器：穿戴/卸下/强化（在线走服务端复核，离线回退本地）。
 */
export class EquipUIController {
    private save: SaveData;
    constructor() { this.save = getSession().current(); }

    public async equip(equipUid: string, heroUid: string) {
        const res = await getRemote().equip(equipUid, heroUid);
        if (res.ok) { this.save = getSession().current(); return { ok: true }; }
        if (res.reason === "离线模式") return EquipService.equip(this.save, equipUid, heroUid);
        return { ok: false, reason: res.reason };
    }

    public async unequip(equipUid: string) {
        const res = await getRemote().unequip(equipUid);
        if (res.ok) { this.save = getSession().current(); return { ok: true }; }
        if (res.reason === "离线模式") return EquipService.unequip(this.save, equipUid);
        return { ok: false, reason: res.reason };
    }

    public async upgrade(equipUid: string) {
        const res = await getRemote().upgradeEquip(equipUid);
        if (res.ok) { this.save = getSession().current(); return res; }
        if (res.reason === "离线模式") return EquipService.upgrade(this.save, equipUid);
        return { ok: false, reason: res.reason };
    }
}
