import { director, Director, sys } from "cc";
import { getRemote } from "../platform/RemoteService";

/**
 * 性能与内存监控预留：
 *  - 周期性采样 FPS、内存（微信环境可用 wx.getPerformance）、场景节点/组件计数；
 *  - 连续低帧或内存超阈值时触发告警回调，供埋点上报或界面提示；
 *  - 采样在主循环外做，不阻塞战斗 tick；骨架默认关闭，进入战斗/加载界面时可 start。
 */

interface PerfSample {
    fps: number;
    memoryMB: number;
    nodeCount: number;
    componentCount: number;
    ts: number;
}

export interface PerfAlert {
    kind: "low_fps" | "high_memory";
    sample: PerfSample;
}

const SAMPLE_INTERVAL_MS = 2000;
const LOW_FPS_THRESHOLD = 30;
const LOW_FPS_STREAK = 3;          // 连续 3 次采样低于阈值才告警
const HIGH_MEMORY_MB = 300;        // 微信小游戏内存告警阈值（骨架，按机型调优）

export class PerfMonitor {
    private static timer: number | null = null;
    private static lowFpsStreak = 0;
    private static alertCallbacks: ((alert: PerfAlert) => void)[] = [];
    private static lastSample: PerfSample | null = null;
    private static frameCount = 0;
    private static windowStart = 0;

    /** 注册告警回调（低帧/高内存），骨架可在此接埋点上报 */
    static onAlert(cb: (alert: PerfAlert) => void): void {
        this.alertCallbacks.push(cb);
    }

    /** 开始周期采样 */
    static start(): void {
        if (this.timer !== null) return;
        this.frameCount = 0;
        this.windowStart = performance.now();
        director.on(Director.EVENT_AFTER_DRAW, this.countFrame, this);
        this.timer = window.setInterval(() => this.sample(), SAMPLE_INTERVAL_MS);
    }

    private static countFrame(): void { this.frameCount += 1; }

    /** 停止采样（切后台/离开重界面时调用） */
    static stop(): void {
        if (this.timer !== null) {
            window.clearInterval(this.timer);
            this.timer = null;
        }
        director.off(Director.EVENT_AFTER_DRAW, this.countFrame, this);
        this.lowFpsStreak = 0;
        this.frameCount = 0;
    }

    /** 最近一次采样结果（界面调试/面板读取） */
    static get last(): PerfSample | null { return this.lastSample; }

    private static sample(): void {
        const now = performance.now();
        const elapsed = Math.max(1, now - this.windowStart);
        const fps = Math.round((this.frameCount * 1000) / elapsed);
        this.frameCount = 0;
        this.windowStart = now;
        const memoryMB = this.readMemoryMB();
        const scene = director.getScene();
        let nodeCount = 0;
        let componentCount = 0;
        scene?.walk((node) => {
            nodeCount += 1;
            componentCount += node.components.length;
        });

        const sample: PerfSample = { fps, memoryMB, nodeCount, componentCount, ts: Date.now() };
        this.lastSample = sample;

        // 连续低帧判定
        if (fps < LOW_FPS_THRESHOLD) {
            this.lowFpsStreak += 1;
            if (this.lowFpsStreak >= LOW_FPS_STREAK) {
                this.emit({ kind: "low_fps", sample });
                this.lowFpsStreak = 0;
            }
        } else {
            this.lowFpsStreak = 0;
        }

        if (memoryMB > HIGH_MEMORY_MB) {
            this.emit({ kind: "high_memory", sample });
        }
    }

    private static readMemoryMB(): number {
        // @ts-ignore 微信环境
        if (typeof wx !== "undefined" && wx.getPerformance) {
            try {
                // @ts-ignore
                const perf = wx.getPerformance();
                const used = perf.memory?.usedJSHeapSize ?? 0;
                return Math.round(used / 1024 / 1024);
            } catch (e) { return 0; }
        }
        // 浏览器/原生：无直接内存读数，返回 0 占位
        return 0;
    }

    private static emit(alert: PerfAlert): void {
        // 预留上报：性能告警经对接层写服务端 perf_alert 事件，离线静默
        void getRemote().track("perf_alert", {
            kind: alert.kind,
            fps: alert.sample.fps,
            memoryMB: alert.sample.memoryMB,
            nodeCount: alert.sample.nodeCount,
            componentCount: alert.sample.componentCount,
            scene: director.getScene()?.name ?? "",
        });
        this.alertCallbacks.forEach((cb) => { try { cb(alert); } catch (e) { console.error(e); } });
    }

    /** 环境能力探测（分包/内存监控接入前可用于降级判断） */
    static get platform(): string { return sys.platform; }
}
