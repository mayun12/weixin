import { Node, Prefab, instantiate } from "cc";

/**
 * 通用对象池：复用字将/敌军/特效节点，避免频繁 createNode 带来的卡顿与 GC。
 * 6.1 落地：战斗表现刷新时从池中取节点，离场回收而不是销毁。
 */
export class NodePool {
    private free: Node[] = [];
    private prefab: Prefab | null = null;
    private parent: Node;

    constructor(parent: Node, prefab: Prefab | null = null) {
        this.parent = parent;
        this.prefab = prefab;
    }

    /** 预填充若干实例 */
    preload(count: number): void {
        for (let i = 0; i < count; i++) this.free.push(this.create());
    }

    /** 取一个节点（激活状态） */
    get(): Node {
        const node = this.free.pop() ?? this.create();
        node.active = true;
        return node;
    }

    /** 回收节点（隐藏并放回池中） */
    put(node: Node): void {
        node.active = false;
        if (node.parent !== this.parent) node.setParent(this.parent);
        this.free.push(node);
    }

    private create(): Node {
        if (this.prefab) return instantiate(this.prefab);
        const node = new Node("pool-node");
        node.setParent(this.parent);
        return node;
    }

    /** 清空池 */
    clear(): void {
        this.free.forEach((n) => n.destroy());
        this.free = [];
    }
}
