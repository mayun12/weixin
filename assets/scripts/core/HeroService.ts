import { GameConfig } from "../data/GameConfig";
import { SaveData, HeroSave } from "../save/SaveData";
import { getSession } from "../platform/Session";

/**
 * 字将业务服务：背包查询、编队上阵/下阵、碎片合成。
 * 写操作直接改会话存档，由会话统一标记脏并同步云端；不再各自裸写本地缓存。
 */
export class HeroService {
    /** 全部已拥有字将（含碎片未合成的） */
    public static list(save: SaveData): HeroSave[] {
        return save.heroes;
    }

    /** 上阵数量上限（MVP 3–5） */
    public static maxTeamSize(): number { return 5; }

    /** 校验某字将能否上阵：已拥有且未在队 */
    public static canDeploy(save: SaveData, heroUid: string): { ok: boolean; reason?: string } {
        const hero = save.heroes.find((h) => h.heroUid === heroUid);
        if (!hero) return { ok: false, reason: "未拥有该字将" };
        if (save.user.team.includes(heroUid)) return { ok: false, reason: "已在编队中" };
        if (save.user.team.length >= this.maxTeamSize()) return { ok: false, reason: "编队已满" };
        return { ok: true };
    }

    /** 上阵 */
    public static deploy(save: SaveData, heroUid: string): boolean {
        const check = this.canDeploy(save, heroUid);
        if (!check.ok) return false;
        save.user.team.push(heroUid);
        getSession().markDirty();
        return true;
    }

    /** 下阵 */
    public static undeploy(save: SaveData, heroUid: string): void {
        save.user.team = save.user.team.filter((u) => u !== heroUid);
        getSession().markDirty();
    }

    /** 切换上阵位（编队拖拽交换占位） */
    public static swapTeam(save: SaveData, from: number, to: number): void {
        const team = save.user.team;
        if (from < 0 || to < 0 || from >= team.length || to >= team.length) return;
        [team[from], team[to]] = [team[to], team[from]];
        getSession().markDirty();
    }

    /** 碎片合成所需碎片数（史诗 80、传说 120，按品质配置） */
    public static fragmentNeed(heroId: string): number {
        const cfg = GameConfig.getHero(heroId);
        if (!cfg) return 80;
        return cfg.quality === "red" ? 120 : cfg.quality === "yellow" ? 80 : 30;
    }

    /** 用碎片合成字将；已拥有则转为碎片 */
    public static compose(save: SaveData, heroId: string): { ok: boolean; reason?: string } {
        const cfg = GameConfig.getHero(heroId);
        if (!cfg) return { ok: false, reason: "配置不存在" };
        const owned = save.heroes.find((h) => h.heroId === heroId);
        const need = this.fragmentNeed(heroId);
        const frag = owned?.frag ?? 0;
        if (frag < need) return { ok: false, reason: "碎片不足" };

        if (owned) {
            owned.frag -= need;
        } else {
            const hero: HeroSave = {
                heroUid: `h_${Date.now()}`,
                heroId, star: 1, level: 1, frag: frag - need,
                skillLv: 1, equipped: { weapon: null, armor: null, accessory: null },
                power: 0, locked: false,
            };
            save.heroes.push(hero);
        }
        getSession().markDirty();
        return { ok: true };
    }

    /** 计算单个字将战力（冗余缓存，对应背包 power 字段） */
    public static calcPower(hero: HeroSave): number {
        const cfg = GameConfig.getHero(hero.heroId);
        if (!cfg) return 0;
        const starCoeff = cfg.starUpCoeff[Math.min(hero.star, cfg.starUpCoeff.length) - 1] ?? 1;
        const atk = (cfg.atk + cfg.growthAtk * (hero.level - 1)) * starCoeff;
        const hp = (cfg.hp + cfg.growthHp * (hero.level - 1)) * starCoeff;
        return Math.round(atk * 2 + hp * 0.5);
    }

    /** 出战编队实体（供战斗场景读取） */
    public static teamEntries(save: SaveData) {
        return save.user.team.map((uid) => {
            const h = save.heroes.find((x) => x.heroUid === uid);
            return h ? { heroUid: h.heroUid, heroId: h.heroId, level: h.level, star: h.star } : null;
        }).filter(Boolean);
    }
}
