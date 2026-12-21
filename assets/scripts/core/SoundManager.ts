import { AudioClip, AudioSource, resources, director, Node } from "cc";

/**
 * 音效管理器骨架：按 key 延迟加载音频资源，缺失或未配置时静默降级，不阻塞战斗。
 *
 * 编辑器接入：
 *  - 音频文件放入 assets/resources/audio/ ，命名与 KEY 对齐（如 audio/attack）。
 *  - 首次播放对应 key 时 resources.load 加载 AudioClip；命中后缓存复用。
 *  - 全局 AudioSource 挂在常驻节点上，避免场景切换时被销毁。
 */
export type SoundKey =
    | "attack" | "skill" | "hit" | "enemy_dead"
    | "leak" | "victory" | "defeat" | "draw" | "reward" | "click";

const AUDIO_DIR = "audio/";

class SoundManager {
    private source: AudioSource | null = null;
    private clips = new Map<SoundKey, AudioClip | null>();
    private muted = false;

    /** 确保常驻 AudioSource 存在（在 Bootstrap 中调用一次） */
    ensureSource(): void {
        if (this.source) return;
        const scene = director.getScene();
        if (!scene) return;
        let holder = scene.getChildByName("__sound__");
        if (!holder) {
            holder = new Node("__sound__");
            scene.addChild(holder);
            director.addPersistRootNode(holder);
        }
        this.source = holder.getComponent(AudioSource) ?? holder.addComponent(AudioSource);
        this.source.playOnAwake = false;
    }

    setMuted(m: boolean): void { this.muted = m; }
    get isMuted(): boolean { return this.muted; }

    /** 播放音效；资源未加载时先异步加载，加载完成后播放；加载失败静默忽略 */
    play(key: SoundKey): void {
        if (this.muted) return;
        this.ensureSource();
        if (!this.source) return;

        const cached = this.clips.get(key);
        if (cached) { this.source.playOneShot(cached, 1); return; }

        resources.load(`${AUDIO_DIR}${key}`, AudioClip, (err, clip) => {
            if (err) { this.clips.set(key, null); return; }
            this.clips.set(key, clip ?? null);
            if (!this.muted && this.source && clip) this.source.playOneShot(clip, 1);
        });
    }

    /** 清空缓存（切场景/热更新时可选调用） */
    clear(): void { this.clips.clear(); }
}

export const sound = new SoundManager();
