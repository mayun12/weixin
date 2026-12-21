import { SaveData } from "../save/SaveData";
import { DrawService, DrawOutcome } from "./DrawService";
import { PoolConfig } from "../data/PoolConfig";
import { getSession } from "../platform/Session";
import { getRemote } from "../platform/RemoteService";
import { sound } from "./SoundManager";

/**
 * 抽卡界面控制器：在线由服务端执行抽卡并回写存档，离线回退本地概率兜底。
 */
export class DrawUIController {
    private save: SaveData;
    constructor() { this.save = getSession().current(); }

    public async draw(pool: PoolConfig, times: 1 | 10): Promise<DrawOutcome> {
        const res = await getRemote().draw(times);
        if (res.ok) {
            sound.play("draw");
            this.save = getSession().current();
            return { ok: true, items: (res.items as any) ?? [], cost: 0, pityEpic: 0, pityLegend: 0 };
        }
        if (res.reason === "离线模式") {
            const local = DrawService.draw(this.save, pool, times);
            if (local.ok) sound.play("draw");
            return local;
        }
        return { ok: false, reason: res.reason, items: [], cost: 0, pityEpic: 0, pityLegend: 0 };
    }
}
