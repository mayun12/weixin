import { View, Text, Button } from "@tarojs/components";
import Taro, { useDidShow } from "@tarojs/taro";
import { useCallback, useState } from "react";
import { login, ApiError, LoginResult } from "../../services/api";
import { setToken, setArchive, setOpenid, getArchive, clearAll } from "../../services/session";
import "./index.scss";

interface ArchiveUser {
  openid: string;
  nickname?: string;
  level: number;
  rank: string;
  gold: number;
  stamina: number;
  soul: number;
}

interface ArchiveFull extends LoginResult {
  archive: { user: ArchiveUser; [key: string]: unknown };
}

/** 主城首页：展示玩家资料 + 快捷入口 */
export default function HomePage() {
  const [user, setUser] = useState<ArchiveUser | null>(null);
  const [loading, setLoading] = useState(false);

  /** 登录成功后统一处理：存 token / openid / 存档缓存 */
  const applyLogin = useCallback((res: ArchiveFull) => {
    setToken(res.token);
    setOpenid(res.archive.user.openid);
    setArchive(res.archive);
    setUser(res.archive.user);
    Taro.showToast({ title: "登录成功", icon: "success" });
  }, []);

  /** 微信一键登录：自动走 wx.login → code2Session → 建档 */
  const doWxLogin = useCallback(async () => {
    setLoading(true);
    try {
      const res = (await login()) as ArchiveFull;
      applyLogin(res);
    } catch (e: unknown) {
      const msg = e instanceof ApiError ? e.message : "网络异常，请稍后重试";
      Taro.showToast({ title: msg, icon: "none" });
    } finally {
      setLoading(false);
    }
  }, [applyLogin]);

  /**
   * 本地调试登录：不走 wx.login，直接带固定 openid 走 X-Local-Openid 旁路。
   * 要求服务端同时设 LOCAL_DEV=true 才生效。
   */
  const doLocalLogin = useCallback(async () => {
    setLoading(true);
    try {
      const res = (await login({ localOpenid: "dev_user_" + Math.floor(Math.random() * 10000) })) as ArchiveFull;
      applyLogin(res);
    } catch (e: unknown) {
      const msg = e instanceof ApiError ? e.message : "本地登录失败，请确认服务端已启动且 LOCAL_DEV=true";
      Taro.showToast({ title: msg, icon: "none" });
    } finally {
      setLoading(false);
    }
  }, [applyLogin]);

  useDidShow(() => {
    const cached = getArchive<ArchiveFull>();
    if (cached?.archive?.user) setUser(cached.archive.user);
  });

  const handleLogout = () => {
    clearAll();
    setUser(null);
    Taro.showToast({ title: "已退出", icon: "success" });
  };

  return (
    <View className="container home">
      <View className="card user-card">
        {user ? (
          <>
            <Text className="user-name">{user.nickname || "未命名武将"}</Text>
            <Text className="user-level">Lv.{user.level} · {user.rank}</Text>
            <View className="resources">
              <Text className="res gold">💰 {user.gold}</Text>
              <Text className="res stamina">⚡ {user.stamina}/30</Text>
              <Text className="res soul">💎 {user.soul}</Text>
            </View>
          </>
        ) : (
          <>
            <Text className="welcome">欢迎来到字将守城</Text>
            <Button className="btn" loading={loading} onClick={doWxLogin}>
              微信一键登录
            </Button>
            <Button className="btn btn-secondary local-login" loading={loading} onClick={doLocalLogin}>
              本地调试登录（LOCAL_DEV）
            </Button>
          </>
        )}
      </View>

      {user && (
        <>
          <View className="quick-grid">
            <View className="quick-item" onClick={() => Taro.switchTab({ url: "/pages/draw/index" })}>
              <Text className="quick-icon">🎴</Text>
              <Text className="quick-label">抽卡招募</Text>
            </View>
            <View className="quick-item" onClick={() => Taro.switchTab({ url: "/pages/stage/index" })}>
              <Text className="quick-icon">⚔️</Text>
              <Text className="quick-label">出征关卡</Text>
            </View>
            <View className="quick-item" onClick={() => Taro.switchTab({ url: "/pages/rank/index" })}>
              <Text className="quick-icon">🏆</Text>
              <Text className="quick-label">排行榜</Text>
            </View>
            <View className="quick-item" onClick={handleLogout}>
              <Text className="quick-icon">🚪</Text>
              <Text className="quick-label">退出登录</Text>
            </View>
          </View>
        </>
      )}
    </View>
  );
}
