import { _decorator, Component, Node, director } from "cc";
import { BattleManager, BattleState, DeployEntry } from "./BattleManager";
import { BattleView } from "./BattleView";
import { PathConfig } from "./PathConfig";
import { Waypoint } from "../entity/Enemy";
import { getSession } from "../platform/Session";
import { getRemote } from "../platform/RemoteService";
import { sound } from "./SoundManager";
import { SettleUIController } from "./SettleUIController";
import { PerfMonitor } from "./PerfMonitor";

const { ccclass, property } = _decorator;

/**
 * 战斗场景视图组件：挂载到战斗场景根节点。
 * 负责初始化 BattleManager、驱动 tick、通过 BattleView 把逻辑实体同步到场景节点。
 */
@ccclass("BattleScene")
export class BattleScene extends Component {
    @property(Node) heroLayer: Node = null!;
    @property(Node) enemyLayer: Node = null!;
    /** 特效层（可选）：伤害数字/大招/死亡特效挂载；未配置则用 enemyLayer */
    @property(Node) fxLayer: Node = null!;
    /** 路径节点（可选）：按子节点顺序作为路点；未配置则用示例路径 */
    @property(Node) pathNode: Node = null!;

    private battle: BattleManager | null = null;
    private view: BattleView | null = null;
    private settleUI: SettleUIController | null = null;
    private defaultPath: Waypoint[] = [
        { x: -3, y: 0 }, { x: 0, y: 0 }, { x: 3, y: 0 }, { x: 3, y: 3 },
    ];

    onLoad() {
        // stageId / 编队由上一界面传参（director 跳转参数），骨架用默认值
        const stageId = "stage_1_1";
        const deploy: DeployEntry[] = this.readDeployFromSave();
        const path = this.resolvePath();
        this.battle = new BattleManager(stageId, deploy, path, 1.0);
        this.view = new BattleView(this.heroLayer, this.enemyLayer, this.fxLayer ?? this.enemyLayer);
        sound.ensureSource();
        PerfMonitor.start();
        this.battle.start();
    }

    onDestroy() {
        PerfMonitor.stop();
    }

    update(dt: number) {
        if (!this.battle) return;
        this.battle.tick(dt);
        this.view?.sync(this.battle);

        if (this.battle.state === BattleState.Victory || this.battle.state === BattleState.Defeat) {
            this.finish();
        }
    }

    /** 路径优先取场景 pathNode 子节点，其次关卡配置，最后示例路径 */
    private resolvePath(): Waypoint[] {
        if (this.pathNode?.children.length) {
            return PathConfig.fromNodes(this.pathNode.children.map((c) => ({ x: c.position.x, y: c.position.y })));
        }
        return PathConfig.fromStage("stage_1_1", this.defaultPath);
    }

    /** 从会话存档读取出战编队 */
    private readDeployFromSave(): DeployEntry[] {
        const save = getSession().current();
        return save.user.team.map((uid) => {
            const h = save.heroes.find((x) => x.heroUid === uid);
            return h ? { heroUid: h.heroUid, heroId: h.heroId, level: h.level, star: h.star } : null;
        }).filter(Boolean) as DeployEntry[];
    }

    private async finish() {
        if (!this.battle) return;
        const result = this.battle.buildResult();
        console.log("battle result", result);
        sound.play(result.victory ? "victory" : "defeat");

        const session = getSession();
        // 在线：上报服务端复核发奖，回写服务端最新存档；离线：本地兜底记档
        try {
            await this.reportSettle(result);
            await session.pullSync();
        } catch (e) {
            this.localFallback(result);
        }

        this.view?.release();
        // 结算弹窗数据由 SettleUIController 提供；预制体在编辑器绑定胜负标题/星级/血量/奖励
        this.settleUI = new SettleUIController(result);
        // 弹出结算界面预制体（Victory / Defeat），关闭后返回主界面
        director.loadScene("MainScene");
    }

    /** 上报结算：在线走服务端复核；离线/失败抛出由本地兜底 */
    private async reportSettle(result: ReturnType<BattleManager["buildResult"]>): Promise<void> {
        await getRemote().settle(result);
    }

    /** 结算弹窗数据（预制体绑定读取）；战斗结束前为 null */
    public get settleController(): SettleUIController | null { return this.settleUI; }

    /** 离线兜底：本地记星级/通关/金币（服务端不可用时的回退） */
    private localFallback(result: ReturnType<BattleManager["buildResult"]>): void {
        const save = getSession().current();
        if (result.victory) {
            const prev = save.stages[result.stageId];
            save.stages[result.stageId] = {
                stars: Math.max(prev?.stars ?? 0, result.stars),
                cleared: true,
                attempts: (prev?.attempts ?? 0) + 1,
            };
            save.user.gold += this.battle!.stage.reward.gold;
            getSession().markDirty();
        }
    }

    /** 暂停 / 继续 / 倍速 / 大招按钮回调 */
    public onClickPause() { this.battle?.setPaused(true); }
    public onClickResume() { this.battle?.setPaused(false); }
    public onClickSpeed() { this.battle?.setSpeed(this.battle["speed"] === 1 ? 2 : 1); }
    public onClickSkill(heroUid: string) {
        if (this.battle?.castSkill(heroUid)) sound.play("skill");
    }
}
