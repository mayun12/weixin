import { Waypoint } from "../entity/Enemy";

/**
 * 路径配置：从关卡配置或场景节点读取路点坐标。
 * 6.1 落地：路径不再写死在 BattleScene，改为由关卡表/场景节点提供。
 */
export class PathConfig {

    /** 从关卡配置读取路径（stage_config 可扩展 path 字段）；缺省返回示例路径 */
    static fromStage(stageId: string, fallback: Waypoint[]): Waypoint[] {
        // TODO: 读取 stage_config.path；配置缺失时回退 fallback
        return fallback;
    }

    /** 由场景路径节点序列生成路点（挂在路径父节点上的子节点按顺序排列） */
    static fromNodes(nodes: { x: number; y: number }[]): Waypoint[] {
        return nodes.map((n) => ({ x: n.x, y: n.y }));
    }
}
