import { Node, Vec3, Label, Sprite, Color, tween } from "cc";

/**
 * 战斗特效管理器骨架：漂浮伤害数字、受击闪红、大招/死亡特效。
 * 节点走对象池复用；预制体未配置时退化为代码生成的最简节点，保证逻辑可跑。
 *
 * 编辑器接入：
 *  - 伤害数字预制体：resources/prefabs/damage_label（含 Label）。
 *  - 死亡/大招特效预制体：resources/prefabs/fx_dead / fx_skill。
 *  - 特效层级挂在战斗场景 fxLayer 下。
 */
export class EffectManager {
    private fxLayer: Node;
    private dmgPool: Node[] = [];
    private fxPool = new Map<string, Node[]>();

    constructor(fxLayer: Node) {
        this.fxLayer = fxLayer;
    }

    /** 漂浮伤害数字 */
    spawnDamage(pos: { x: number; y: number }, text: string, color?: Color): void {
        const node = this.dmgPool.pop() ?? this.createLabelNode();
        node.setParent(this.fxLayer);
        node.setPosition(new Vec3(pos.x, pos.y + 0.6, 0));
        node.active = true;
        const label = node.getComponent(Label);
        if (label) {
            label.string = text;
            if (color) label.color = color;
        }
        // 上浮 + 淡出，结束回收
        tween(node)
            .to(0.6, { position: new Vec3(pos.x, pos.y + 1.3, 0) })
            .call(() => { node.active = false; this.dmgPool.push(node); })
            .start();
    }

    /** 受击闪红：对目标节点做一次短暂红色闪烁 */
    flashHit(node: Node): void {
        const body = node.getChildByName("Body")?.getComponent(Sprite) ?? node.getComponent(Sprite);
        if (!body) return;
        const orig = body.color.clone();
        body.color = new Color(255, 90, 90);
        tween(node)
            .delay(0.12)
            .call(() => { body.color = orig; })
            .start();
    }

    /** 大招/死亡特效：按 fxKey 取预制体，播放一次后回收 */
    spawnFx(fxKey: "fx_dead" | "fx_skill", pos: { x: number; y: number }): void {
        const pool = this.fxPool.get(fxKey) ?? [];
        const node = pool.pop() ?? this.createFxNode(fxKey);
        node.setParent(this.fxLayer);
        node.setPosition(new Vec3(pos.x, pos.y, 0));
        node.active = true;
        tween(node)
            .delay(0.4)
            .call(() => { node.active = false; this.recycle(fxKey, node); })
            .start();
    }

    private recycle(fxKey: string, node: Node): void {
        const list = this.fxPool.get(fxKey) ?? [];
        list.push(node);
        this.fxPool.set(fxKey, list);
    }

    private createLabelNode(): Node {
        const node = new Node("dmg");
        const label = node.addComponent(Label);
        label.fontSize = 22;
        label.color = Color.WHITE;
        return node;
    }

    private createFxNode(fxKey: string): Node {
        // 骨架：未接入预制体时生成半透明方块占位；编辑器把 fxKey 对应预制体挂到 fxLayer 下即可替换
        const node = new Node(fxKey);
        const sp = node.addComponent(Sprite);
        sp.color = new Color(255, 220, 120, 120);
        return node;
    }

    /** 战斗结束回收全部特效节点 */
    release(): void {
        this.dmgPool.forEach((n) => n.destroy());
        this.dmgPool = [];
        this.fxPool.forEach((list) => list.forEach((n) => n.destroy()));
        this.fxPool.clear();
    }
}
