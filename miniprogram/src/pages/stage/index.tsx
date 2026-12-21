import { View, Text } from "@tarojs/components";
import Taro, { useDidShow } from "@tarojs/taro";
import { useState } from "react";
import { stageList, ApiError } from "../../services/api";
import "./index.scss";

interface Stage {
  stageId: string;
  name: string;
  chapter: number;
  locked: boolean;
  cleared: boolean;
  bestStars?: number;
}

/** 关卡选择：展示章节 → 关卡列表 */
export default function StagePage() {
  const [stages, setStages] = useState<Stage[]>([]);

  useDidShow(async () => {
    try {
      const data = await stageList();
      setStages(data as Stage[]);
    } catch {
      // 后端没返回时用假数据，保证骨架可展示
      setStages([
        { stageId: "stage_1_1", name: "第一关 · 边城初报", chapter: 1, locked: false, cleared: true, bestStars: 3 },
        { stageId: "stage_1_10", name: "第一章 · 边城告急·关底", chapter: 1, locked: false, cleared: false },
        { stageId: "stage_11_1", name: "第二关 · 烽烟骤起", chapter: 2, locked: false, cleared: false },
        { stageId: "stage_11_10", name: "第二章 · 烽烟四起·关底", chapter: 2, locked: false, cleared: false }
      ]);
    }
  });

  return (
    <View className="container stage">
      <Text className="chapter-title">第一章 · 黄巾之乱</Text>
      <View className="stage-list">
        {stages.map((s) => (
          <View
            key={s.stageId}
            className={`stage-item ${s.locked ? "locked" : ""} ${s.cleared ? "cleared" : ""}`}
            onClick={() => {
              if (s.locked) {
                Taro.showToast({ title: "未解锁", icon: "none" });
                return;
              }
              Taro.navigateTo({ url: `/pages/battle/index?stageId=${s.stageId}` });
            }}
          >
            <Text className="stage-name">{s.name}</Text>
            <Text className="stage-stars">{s.cleared ? "★★★" : s.locked ? "🔒" : "未通关"}</Text>
          </View>
        ))}
      </View>
    </View>
  );
}
