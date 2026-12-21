import { Node, Vec3, Label, Sprite, Color } from "cc";
import { BattleManager } from "./BattleManager";
import { NodePool } from "./NodePool";
import { Hero } from "../entity/Hero";
import { Enemy } from "../entity/Enemy";
import { EffectManager } from "./EffectManager";
import { sound } from "./SoundManager";

/**
 * 战斗表现同步组件：把逻辑实体状态刷新到场景节点。
 * 字将/敌军节点走对象池复用；坐标、血条、品质色、受击/死亡/大招反馈在此刷新。
 * 预制体（立绘/骨骼动画/血条）在 Cocos 编辑器中配置后绑定到对应节点。
 */
export class BattleView {
    private heroPool: NodePool;
    private enemyPool: NodePool;
    private effects: EffectManager;
    private heroNodes = new Map<string, Node>();
    private enemyNodes = new Map<Enemy, Node>();
    private prevEnemyDead = new Set<Enemy>();

    constructor(heroLayer: Node, enemyLayer: Node, fxLayer?: Node) {
        this.heroPool = new NodePool(heroLayer);
        this.enemyPool = new NodePool(enemyLayer);
        this.effects = new EffectManager(fxLayer ?? enemyLayer);
    }

    /** 每帧同步：新增取节点、离场回收、刷新坐标与血量 */
    sync(battle: BattleManager): void {
        this.syncHeroes(battle);
        this.syncEnemies(battle);
    }

    private heroKey(hero: Hero): string { return hero.heroUid || hero.cfg.heroId; }

    private syncHeroes(battle: BattleManager): void {
        const alive = new Set<string>();
        for (const hero of battle.heroes) {
            const key = this.heroKey(hero);
            alive.add(key);
            let node = this.heroNodes.get(key);
            if (!node) {
                node = this.heroPool.get();
                this.heroNodes.set(key, node);
            }
            this.refreshHero(node, hero);
        }
        // 回收离场字将（骨架：战斗内字将一般不离场，阵亡隐藏）
        this.heroNodes.forEach((node, id) => {
            if (!alive.has(id)) { this.heroPool.put(node); this.heroNodes.delete(id); }
        });
    }

    private refreshHero(node: Node, hero: Hero): void {
        node.setPosition(new Vec3(hero.slot.x, hero.slot.y, 0));
        // 血条 / 品质色 / 头像：按节点上挂的组件读取
        const hpBar = node.getChildByName("HpBar");
        if (hpBar) {
            const fill = hpBar.getChildByName("Fill")?.getComponent(Sprite);
            if (fill) fill.fillRange = hero.hpRate;
        }
        const body = node.getChildByName("Body")?.getComponent(Sprite);
        if (body) body.color = this.qualityColor(hero.cfg.quality);

        // 攻击动作反馈：攻击帧播一次攻击音效/受击闪烁标记，消费后复位
        if (hero.attackFlash) {
            sound.play("attack");
            this.effects.spawnFx("fx_skill", hero.slot);
            hero.attackFlash = false;
        }
        // 阵亡隐藏
        node.active = !hero.dead;
    }

    private syncEnemies(battle: BattleManager): void {
        const alive = new Set<Enemy>();
        for (const e of battle.enemies) {
            alive.add(e);
            let node = this.enemyNodes.get(e);
            if (!node) {
                node = this.enemyPool.get();
                this.enemyNodes.set(e, node);
            }
            this.refreshEnemy(node, e);
        }
        // 本帧死亡：播死亡特效 + 音效，再回收
        this.enemyNodes.forEach((node, e) => {
            if (!alive.has(e)) {
                if (e.dead && !this.prevEnemyDead.has(e)) {
                    this.effects.spawnFx("fx_dead", e.pos);
                    sound.play("enemy_dead");
                }
                this.enemyPool.put(node);
                this.enemyNodes.delete(e);
                this.prevEnemyDead.delete(e);
            }
        });
    }

    private refreshEnemy(node: Node, e: Enemy): void {
        node.setPosition(new Vec3(e.pos.x, e.pos.y, 0));
        const hpBar = node.getChildByName("HpBar");
        if (hpBar) {
            const fill = hpBar.getChildByName("Fill")?.getComponent(Sprite);
            if (fill) fill.fillRange = e.hpRate;
        }
        // 受击反馈：闪红 + 伤害数字
        if (e.hitFlash) {
            this.effects.flashHit(node);
            if (e.lastDamage > 0) {
                this.effects.spawnDamage(e.pos, `${Math.round(e.lastDamage)}`, new Color(255, 235, 150));
            }
            sound.play("hit");
            e.hitFlash = false;
            e.lastDamage = 0;
        }
        this.prevEnemyDead.add(e);
    }

    private qualityColor(q: string): Color {
        switch (q) {
            case "green": return new Color(91, 140, 90);
            case "blue": return new Color(63, 110, 165);
            case "yellow": return new Color(201, 154, 59);
            case "red": return new Color(139, 46, 31);
            default: return Color.WHITE;
        }
    }

    /** 战斗结束释放节点与特效 */
    release(): void {
        this.heroNodes.forEach((n) => this.heroPool.put(n));
        this.enemyNodes.forEach((n) => this.enemyPool.put(n));
        this.heroNodes.clear();
        this.enemyNodes.clear();
        this.prevEnemyDead.clear();
        this.effects.release();
    }
}
