import { _decorator, Component, director } from "cc";
import { GameConfig } from "../data/GameConfig";
import { initSession, getSession } from "../platform/Session";
import { sound } from "./SoundManager";
import { getRemote } from "../platform/RemoteService";

const { ccclass } = _decorator;

/**
 * 启动脚本：先加载配置表 → 登录同步存档 → 进入主界面。
 * 服务端地址为空时 SessionManager 自动走本地单机模式。
 */
@ccclass("Bootstrap")
export class Bootstrap extends Component {
    async onLoad() {
        // 全局未捕获异常上报（client_error），不中断游戏
        const reportError = (message: string) => {
            void getRemote().track("client_error", {
                scene: director.getScene()?.name ?? "",
                message,
            });
        };
        window.onerror = (msg) => reportError(String(msg));
        window.addEventListener("unhandledrejection", (ev) =>
            reportError(ev.reason instanceof Error ? ev.reason.message : String(ev.reason)));
        await GameConfig.load();
        sound.ensureSource();
        // 服务端地址从配置/环境注入；骨架留空走本地
        initSession("");
        // 登录后按会话内的服务端地址尝试拉取远程配置（版本更高则重载）；离线/失败沿用本地配置
        await getSession().boot();
        try {
            const remote = await getSession().apiClient.configPull(GameConfig.configVersion);
            if (remote) await GameConfig.reload(remote);
        } catch (e) {
            console.warn("远程配置拉取失败，沿用本地配置", e);
        }
        director.loadScene("MainScene");

        // 切回前台时拉取云端存档（断线重连/多端同步）
        // @ts-ignore 微信环境
        if (typeof wx !== "undefined") {
            wx.onShow(async () => { await getSession().pullSync(); });
        }
    }
}
