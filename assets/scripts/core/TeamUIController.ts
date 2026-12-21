import { SaveData } from "../save/SaveData";
import { HeroService } from "./HeroService";
import { getSession } from "../platform/Session";

/**
 * 编队界面控制器：字将列表渲染、上阵/下阵、占位拖拽交换。
 * 表现层（列表项预制体、拖拽手势）由 Cocos 界面绑定；本类提供状态与操作逻辑。
 */
export class TeamUIController {
    private save: SaveData;

    constructor() { this.save = getSession().current(); }

    /** 编队槽位（按 team 顺序） */
    public teamSlots() {
        return this.save.user.team.map((uid) => {
            const h = this.save.heroes.find((x) => x.heroUid === uid);
            return h ? { heroUid: h.heroUid, heroId: h.heroId, name: h.heroId, star: h.star } : null;
        });
    }

    /** 可上阵字将列表（未在队） */
    public available() {
        return this.save.heroes
            .filter((h) => !this.save.user.team.includes(h.heroUid))
            .map((h) => ({ heroUid: h.heroUid, heroId: h.heroId, level: h.level, star: h.star }));
    }

    public deploy(heroUid: string): { ok: boolean; reason?: string } {
        const res = HeroService.deploy(this.save, heroUid);
        this.save = getSession().current();
        return res ? { ok: true } : { ok: false, reason: "上阵失败" };
    }

    public undeploy(heroUid: string): void {
        HeroService.undeploy(this.save, heroUid);
        this.save = getSession().current();
    }

    /** 拖拽交换两个槽位 */
    public swap(from: number, to: number): void {
        HeroService.swapTeam(this.save, from, to);
        this.save = getSession().current();
    }
}
