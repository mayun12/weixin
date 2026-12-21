import { View, Text, Button } from "@tarojs/components";
import Taro, { useRouter } from "@tarojs/taro";
import { useState } from "react";
import { settle, ApiError } from "../../services/api";
import "./index.scss";

/**
 * 战斗页面 —— ⚠️ 小程序版是 **UI 模拟战斗**（非 Canvas 游戏）。
 *
 * 核心逻辑：
 *   1. 玩家编队 → 展示头像 + HP 条
 *   2. 点"开战"后，本地用 DamageFormula.ts 跑自动战斗（每 500ms 刷一次状态）
 *   3. 战斗结束 → 调 /api/settle → 服务端 AntiCheat 校验 → 返回奖励
 *
 * TODO：实际战斗模拟（DamageFormula 搬过来 + UI 血条动画）
 * TODO：技能释放、手动/自动切换
 */
export default function BattlePage() {
  const router = useRouter();
  const stageId = router.params.stageId || "";
  const [battleState, setBattleState] = useState<"ready" | "fighting" | "end">("ready");
  const [autoMode, setAutoMode] = useState(true);

  const handleSettle = async () => {
    try {
      // 真实项目里这里传完整战斗日志，服务端 AntiCheat 校验
      await settle({ stageId, battleLog: "TODO" });
      Taro.showToast({ title: "结算成功", icon: "success" });
      setBattleState("end");
    } catch (e: unknown) {
      const msg = e instanceof ApiError ? e.message : "网络异常，请稍后重试";
      Taro.showToast({ title: msg, icon: "none" });
    }
  };

  return (
    <View className="container battle">
      <Text className="stage-label">关卡：{stageId || "(未指定)"}</Text>

      <View className="battle-field card">
        <Text className="field-title">⚔️ 战场</Text>
        <Text className="field-tip">
          战斗模拟 TODO：编队头像列表 + HP 血条 + 每波敌军 + 自动战斗进度
        </Text>
        <View className="placeholder-army">
          <Text>我方：[关羽] [张飞] [辅助]</Text>
          <Text style={{ marginTop: 16 }}>敌方：[步兵] [步兵] [快马]</Text>
        </View>
      </View>

      <View className="battle-actions">
        {battleState === "ready" && (
          <>
            <Button className="btn" onClick={() => setBattleState("fighting")}>开始战斗</Button>
            <Button className="btn btn-secondary" onClick={() => setAutoMode(!autoMode)}>
              {autoMode ? "自动战斗：开" : "自动战斗：关"}
            </Button>
          </>
        )}
        {battleState === "fighting" && (
          <Button className="btn" onClick={handleSettle}>提交结算（模拟）</Button>
        )}
        {battleState === "end" && (
          <Button className="btn" onClick={() => Taro.navigateBack()}>返回关卡</Button>
        )}
      </View>
    </View>
  );
}
