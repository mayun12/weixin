import { _decorator, Component, Node, Vec3, EventTouch, UITransform } from "cc";
import { TeamUIController } from "./TeamUIController";

const { ccclass, property } = _decorator;

/**
 * 编队拖拽手势组件：挂到编队槽位或可上阵列表项节点。
 * 按下记录拖拽起点，拖动时跟随手指，松手时判定落点：
 *  - 落在另一个编队槽位上 → 交换两个槽位（TeamUIController.swap）；
 *  - 落在编队区外 → 按绑定的 heroUid 下阵；
 *  - 从可上阵列表项拖入槽位 → 上阵（deploy）。
 *
 * 编辑器接入：
 *  - 槽位节点填 slotIndex；可上阵列表项填 heroUid。
 *  - 拖拽跟随的是本节点自身位置；落点命中由 dropTargets 上的 UITransform 判定。
 */
@ccclass("TeamDragHandler")
export class TeamDragHandler extends Component {
    @property({ tooltip: "编队槽位下标；可上阵列表项留 -1" })
    slotIndex = -1;

    @property({ tooltip: "绑定的字将 heroUid；槽位模式可留空" })
    heroUid = "";

    /** 可作为落点的槽位节点（交换/上阵目标） */
    @property([Node])
    dropTargets: Node[] = [];

    private controller = new TeamUIController();
    private dragging = false;
    private origin = new Vec3();
    private dragOffset = new Vec3();

    onLoad() {
        this.node.on(Node.EventType.TOUCH_START, this.onTouchStart, this);
        this.node.on(Node.EventType.TOUCH_MOVE, this.onTouchMove, this);
        this.node.on(Node.EventType.TOUCH_END, this.onTouchEnd, this);
        this.node.on(Node.EventType.TOUCH_CANCEL, this.onTouchEnd, this);
    }

    onDestroy() {
        this.node.off(Node.EventType.TOUCH_START, this.onTouchStart, this);
        this.node.off(Node.EventType.TOUCH_MOVE, this.onTouchMove, this);
        this.node.off(Node.EventType.TOUCH_END, this.onTouchEnd, this);
        this.node.off(Node.EventType.TOUCH_CANCEL, this.onTouchEnd, this);
    }

    private onTouchStart(e: EventTouch) {
        this.dragging = true;
        this.origin = this.node.position.clone();
        const loc = e.getUILocation();
        const world = this.node.getWorldPosition();
        this.dragOffset.set(loc.x - world.x, loc.y - world.y, 0);
    }

    private onTouchMove(e: EventTouch) {
        if (!this.dragging) return;
        const loc = e.getUILocation();
        this.node.setWorldPosition(new Vec3(loc.x - this.dragOffset.x, loc.y - this.dragOffset.y, this.node.worldPosition.z));
    }

    private onTouchEnd(e: EventTouch) {
        if (!this.dragging) return;
        this.dragging = false;
        this.node.setPosition(this.origin);

        const loc = e.getUILocation();
        const target = this.hitTarget(loc);

        if (this.slotIndex >= 0) {
            // 槽位拖拽：落到另一槽位交换，否则还原
            if (target !== null && target !== this.slotIndex) {
                this.controller.swap(this.slotIndex, target);
            }
        } else if (this.heroUid) {
            // 列表项拖入槽位上阵
            if (target !== null) this.controller.deploy(this.heroUid);
        }
    }

    /** 判定落点命中的槽位下标；未命中返回 null */
    private hitTarget(loc: { x: number; y: number }): number | null {
        for (const node of this.dropTargets) {
            const ut = node.getComponent(UITransform);
            if (!ut) continue;
            if (this.contains(ut, loc)) {
                const idx = Number(node.name.replace(/\D/g, ""));
                return Number.isFinite(idx) ? idx : null;
            }
        }
        return null;
    }

    private contains(ut: UITransform, loc: { x: number; y: number }): boolean {
        const p = ut.convertToNodeSpaceAR(new Vec3(loc.x, loc.y, 0));
        return Math.abs(p.x) <= ut.contentSize.width / 2 && Math.abs(p.y) <= ut.contentSize.height / 2;
    }
}
