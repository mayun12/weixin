import { View, Text, Button } from "@tarojs/components";
import Taro from "@tarojs/taro";
import { useState } from "react";
import { draw, ApiError } from "../../services/api";
import "./index.scss";

/** 抽卡页面：骨架可跑，卡面 UI 留 TODO */
export default function DrawPage() {
  const [result, setResult] = useState<string[]>([]);
  const [gold, setGold] = useState(0);
  const [loading, setLoading] = useState(false);

  const doDraw = async (times: 1 | 10) => {
    setLoading(true);
    try {
      const res = await draw(times);
      // @ts-expect-error 简化：已知后端返回 heroes 数组
      const names: string[] = (res?.heroes ?? []).map((h: { name: string }) => h.name);
      setResult(names);
      Taro.showToast({ title: times === 1 ? "单抽完成" : "十连完成", icon: "success" });
    } catch (e: unknown) {
      const msg = e instanceof ApiError ? e.message : "网络异常，请稍后重试";
      Taro.showToast({ title: msg, icon: "none" });
    } finally {
      setLoading(false);
    }
  };

  return (
    <View className="container draw">
      <View className="card pool-info">
        <Text className="pool-title">名将招募</Text>
        <Text className="pool-desc">消耗金币抽取武将，保底 10 连必出稀有★</Text>
      </View>

      <View className="draw-actions">
        <Button className="btn" loading={loading} onClick={() => doDraw(1)}>单抽（消耗金币）</Button>
        <Button className="btn btn-secondary" loading={loading} onClick={() => doDraw(10)}>十连（消耗金币）</Button>
      </View>

      {result.length > 0 && (
        <View className="card result">
          <Text className="result-title">本次获得：</Text>
          {result.map((name, i) => (
            <Text key={i} className="result-item">🎖️ {name}</Text>
          ))}
        </View>
      )}
    </View>
  );
}
