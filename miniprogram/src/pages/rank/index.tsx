import { View, Text } from "@tarojs/components";
import { useDidShow } from "@tarojs/taro";
import { useState } from "react";
import { rankList, ApiError } from "../../services/api";
import "./index.scss";

interface RankItem { rank: number; openid: string; nickname: string; score: number; stageId: string; }

/** 排行榜：服务端 Redis ZSET → /api/rankList */
export default function RankPage() {
  const [list, setList] = useState<RankItem[]>([]);

  useDidShow(async () => {
    try {
      const data = await rankList();
      setList((data as RankItem[]) || []);
    } catch {
      // 假数据保证骨架可展示
      setList([
        { rank: 1, openid: "bot_1", nickname: "第一名·吕布", score: 9800, stageId: "stage_1_9" },
        { rank: 2, openid: "bot_2", nickname: "第二名·貂蝉", score: 9200, stageId: "stage_1_9" },
        { rank: 3, openid: "bot_3", nickname: "第三名·赵云", score: 8700, stageId: "stage_1_9" }
      ]);
    }
  });

  return (
    <View className="container rank">
      <Text className="rank-title">🏆 本周排行榜</Text>
      <View className="rank-list">
        {list.map((r) => (
          <View key={r.openid} className="rank-item">
            <Text className={`rank-num rank-${r.rank}`}>{r.rank}</Text>
            <Text className="rank-name">{r.nickname}</Text>
            <Text className="rank-score">{r.score}</Text>
          </View>
        ))}
      </View>
    </View>
  );
}
