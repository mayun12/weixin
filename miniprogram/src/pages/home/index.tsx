import { View, Text, Button } from "@tarojs/components";
import Taro, { useDidShow } from "@tarojs/taro";
import { useCallback, useState } from "react";
import { login, ApiError } from "../../services/api";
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

/** 主城首页：展示玩家资料 + 快捷入口 */
export default function HomePage() {
  const [user, setUser] = useState<ArchiveUser | null>(null);
  const [loading, setLoading] = useState(false);

  const doLogin = useCallback(async () => {
    setLoading(true);
    try {
      // 微信登录拿 code → 服务端换 openid + 建档 + 发 token
      // 如果后端没填 WX_APPID/WX_SECRET，LOCAL_DEV 模式下可以直接用 X-Local-Openid
      // 这里先调 login 接口，失败就提示用户
      const res = await login();
      setToken(res.token);
      // @ts-expect-error archive 字段我们知道有 user
      setOpenid(res.archive.user.openid);
      setArchive(res.archive);
      // @ts-expect-error 类型简化
      setUser(res.archive.user as ArchiveUser);
    } catch (e: unknown) {
      const msg = e instanceof ApiError ? e.message : "网络异常，请稍后重试";
      Taro.showToast({ title: msg, icon: "none" });
    } finally {
      setLoading(false);
    }
  }, []);

  useDidShow(() => {
    const cached = getArchive<{ user?: ArchiveUser }>();
    if (cached?.user) setUser(cached.user);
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
            <Button className="btn" loading={loading} onClick={doLogin}>
              微信一键登录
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
