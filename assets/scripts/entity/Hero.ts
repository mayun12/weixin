import { HeroConfig } from "../data/GameConfig";
import { Enemy } from "./Enemy";
import { calcDamage } from "../core/DamageFormula";

/** 布阵实例：由存档中的字将 + 配置表计算出战属性 */
export class Hero {
    public readonly cfg: HeroConfig;
    public readonly heroUid: string;
    public readonly level: number;
    public readonly star: number;
    public atk: number;
    public hp: number;
    public maxHp: number;
    public aspd: number;
    public rng: number;
    public morale: number = 0;      // 大招士气 0–100
    public atkCd: number = 0;       // 攻击冷却
    public dead: boolean = false;
    /** 自上一帧以来是否攻击（视图消费后复位） */
    public attackFlash: boolean = false;
    public slot: { x: number; y: number };
    public target: Enemy | null = null;

    constructor(cfg: HeroConfig, level: number, star: number, slot: { x: number; y: number }, heroUid = "") {
        this.cfg = cfg;
        this.heroUid = heroUid;
        this.level = level;
        this.star = star;
        this.slot = slot;
        const starCoeff = cfg.starUpCoeff[Math.min(star, cfg.starUpCoeff.length) - 1] ?? 1;
        this.atk = Math.round((cfg.atk + cfg.growthAtk * (level - 1)) * starCoeff);
        this.maxHp = Math.round((cfg.hp + cfg.growthHp * (level - 1)) * starCoeff);
        this.hp = this.maxHp;
        this.aspd = cfg.aspd;
        this.rng = cfg.rng;
    }

    /** 索敌：范围内最靠前（wpIndex 最大）的敌军 */
    public acquireTarget(enemies: Enemy[]): void {
        let best: Enemy | null = null;
        let bestProgress = -1;
        for (const e of enemies) {
            if (e.dead || e.leaked) continue;
            const d = Math.hypot(e.pos.x - this.slot.x, e.pos.y - this.slot.y);
            if (d <= this.rng && e.wpIndex > bestProgress) {
                best = e; bestProgress = e.wpIndex;
            }
        }
        this.target = best;
    }

    /** 攻击节拍；返回本次造成的伤害（无目标返回 null） */
    public tick(dt: number, enemies: Enemy[]): number | null {
        if (this.dead) return null;
        this.atkCd -= dt;
        this.acquireTarget(enemies);
        if (!this.target) return null;

        if (this.atkCd > 0) return null;
        this.atkCd = 1 / this.aspd;

        const res = calcDamage({
            atk: this.atk, skillMul: 1.0, armor: this.target.armor,
            critRate: 0.1, critDmg: 1.5,
        });
        this.target.takeDamage(res.damage);
        this.attackFlash = true;
        this.morale = Math.min(100, this.morale + 8); // 攻击积攒士气
        return res.damage;
    }

    /** 手动大招：由战斗界面点击触发；返回是否成功释放 */
    public castSkill(enemies: Enemy[]): boolean {
        if (this.dead || this.morale < this.cfg.moraleCost) return false;
        this.morale = 0;
        this.attackFlash = true;
        // 具体技能效果按 skillId 分发；骨架这里做范围高额伤害示例
        for (const e of enemies) {
            if (e.dead || e.leaked) continue;
            const d = Math.hypot(e.pos.x - this.slot.x, e.pos.y - this.slot.y);
            if (d <= this.rng + 1.5) {
                const res = calcDamage({
                    atk: this.atk, skillMul: 2.2, armor: e.armor,
                    critRate: 0.1, critDmg: 1.5, splashRate: 0.6,
                });
                e.takeDamage(res.damage);
            }
        }
        return true;
    }

    public get hpRate(): number { return this.maxHp > 0 ? this.hp / this.maxHp : 0; }
}
