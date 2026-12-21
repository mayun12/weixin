import { EnemyConfig } from "../data/GameConfig";

/** 路径上的一个路点（格坐标） */
export interface Waypoint { x: number; y: number }

/**
 * 敌军实体：沿路径推进，承受伤害，到达终点扣除城墙血量。
 * 表现层（节点/动画）由挂在场景上的视图组件读取本实体状态刷新。
 */
export class Enemy {
    public readonly cfg: EnemyConfig;
    public hp: number;
    public maxHp: number;
    public armor: number;
    public speed: number;
    public wpIndex: number = 0;
    public pos: { x: number; y: number };
    public dead: boolean = false;
    public leaked: boolean = false; // 是否突破到终点
    /** 自上一帧以来是否受击（视图消费后复位） */
    public hitFlash: boolean = false;
    /** 最近一次受到的伤害（用于漂浮数字） */
    public lastDamage: number = 0;

    constructor(cfg: EnemyConfig, stageScale: number, start: Waypoint) {
        this.cfg = cfg;
        this.maxHp = Math.round(cfg.hp * stageScale);
        this.hp = this.maxHp;
        this.armor = cfg.armor;
        this.speed = cfg.speed;
        this.pos = { x: start.x, y: start.y };
    }

    /** 每帧沿路径移动；返回是否已到达终点 */
    public tick(dt: number, path: Waypoint[]): boolean {
        if (this.dead || this.leaked) return this.leaked;
        if (this.wpIndex >= path.length - 1) { this.leaked = true; return true; }

        const target = path[this.wpIndex + 1];
        const dx = target.x - this.pos.x;
        const dy = target.y - this.pos.y;
        const dist = Math.hypot(dx, dy);
        const step = this.speed * dt;

        if (dist <= step) {
            this.pos.x = target.x; this.pos.y = target.y;
            this.wpIndex++;
            if (this.wpIndex >= path.length - 1) this.leaked = true;
        } else {
            this.pos.x += (dx / dist) * step;
            this.pos.y += (dy / dist) * step;
        }
        return this.leaked;
    }

    public takeDamage(dmg: number): void {
        if (this.dead) return;
        this.hp -= dmg;
        this.hitFlash = true;
        this.lastDamage = dmg;
        if (this.hp <= 0) { this.hp = 0; this.dead = true; }
    }

    public get hpRate(): number { return this.maxHp > 0 ? this.hp / this.maxHp : 0; }
}
