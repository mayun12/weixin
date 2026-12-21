import { View, Text, Button } from "@tarojs/components";
import Taro, { useRouter } from "@tarojs/taro";
import { useEffect, useRef, useState } from "react";
import { settle, ApiError } from "../../services/api";
import {
  getStage, getEnemy, getHero, enemyEmoji, heroEmoji,
  HEROES, ENEMIES, STAGES,
  type EnemyDef, type HeroDef, type StageDef
} from "../../services/configLoader";
import "./index.scss";

// ============ 战斗实体 ============

interface Fighter {
  key: string;
  side: "ally" | "enemy";
  name: string;
  emoji: string;
  hp: number;
  maxHp: number;
  atk: number;
  armor: number;
  alive: boolean;
  isBoss?: boolean;
  isHero?: boolean;
  heroId?: string;
}

type BattleState = "ready" | "fighting" | "victory" | "defeat";

// ============ 默认关卡（兜底，永不为 undefined） ============
const FALLBACK_STAGE: StageDef = {
  stageId: "stage_1_1", chapter: 1, name: "边城初报", wallHp: 100,
  waves: [{ groups: [{ enemyId: "infantry", count: 4, interval: 1, delay: 0 }] }],
  starCondition: { twoStarHpRate: 0.5, threeStarHpRate: 0.8 },
  reward: { gold: 120, expItem: 3 }
};

// ============ 构造编队 ============

function buildAllies(): Fighter[] {
  // 拿配置表里前 3 个英雄做默认编队；如果拿不到就用硬编码兜底
  const ids = HEROES.slice(0, 3).map(h => h.heroId);
  if (ids.length === 0) return [
    { key: "ally_0", side: "ally", name: "默认武将", emoji: "⚔️", hp: 300, maxHp: 300, atk: 80, armor: 0, alive: true, isHero: true },
  ];
  return ids.map((id, i) => {
    const h = getHero(id);
    if (!h) return null;
    return {
      key: `ally_${i}`,
      side: "ally" as const,
      name: h.name,
      emoji: heroEmoji(h),
      hp: h.hp,
      maxHp: h.hp,
      atk: h.atk,
      armor: 0,
      alive: true,
      isHero: true,
      heroId: h.heroId
    } as Fighter;
  }).filter((x): x is Fighter => x !== null);
}

function buildEnemies(stage: StageDef): Fighter[] {
  const list: Fighter[] = [];
  let idx = 0;
  const waves = stage?.waves ?? [];
  waves.forEach((wave, wIdx) => {
    (wave?.groups ?? []).forEach(g => {
      const def = getEnemy(g.enemyId);
      if (!def) return;
      for (let i = 0; i < (g.count ?? 1); i++) {
        list.push({
          key: `wave${wIdx}_${idx++}`,
          side: "enemy",
          name: def.name,
          emoji: enemyEmoji(def.enemyId),
          hp: def.hp,
          maxHp: def.hp,
          atk: def.atk,
          armor: def.armor ?? 0,
          alive: true,
          isBoss: def.isBoss ?? def.enemyId.startsWith("boss_")
        });
      }
    });
  });
  // 兜底：如果没构造出任何敌军，放 2 个步兵占位
  if (list.length === 0) {
    const inf = ENEMIES.find(e => e.enemyId === "infantry");
    if (inf) {
      for (let i = 0; i < 2; i++) {
        list.push({
          key: `fallback_${i}`, side: "enemy", name: inf.name, emoji: enemyEmoji(inf.enemyId),
          hp: inf.hp, maxHp: inf.hp, atk: inf.atk, armor: inf.armor ?? 0, alive: true
        });
      }
    }
  }
  return list;
}

// ============ 伤害公式 ============

function calcDmg(atk: number, armor: number) {
  const raw = Math.max(1, atk - armor * 0.5);
  const jitter = 0.9 + Math.random() * 0.2;
  return Math.max(1, Math.round(raw * jitter));
}

// ============ 战斗页 ============

export default function BattlePage() {
  const router = useRouter();
  // 100% 确保 stageId 有值
  const rawStageId = (router.params as { stageId?: string })?.stageId;
  const stageId = rawStageId && getStage(rawStageId) ? rawStageId : "stage_1_1";
  // 100% 确保 stage 有值（否则用硬编码兜底）
  const stage = getStage(stageId) ?? FALLBACK_STAGE;

  const [battleState, setBattleState] = useState<BattleState>("ready");
  const waveIdx = useRef(0);
  const timerRef = useRef<ReturnType<typeof setInterval> | null>(null);

  // 初始化编队——永不返回 undefined
  const [allies, setAllies] = useState<Fighter[]>(buildAllies());
  const [enemies, setEnemies] = useState<Fighter[]>(() => buildEnemies(stage));

  const totalWaves = stage.waves?.length ?? 1;

  const startBattle = () => {
    const freshAllies = buildAllies();
    const freshEnemies = enemies.map(e => ({ ...e, alive: true, hp: e.maxHp }));
    // 防御性检查：至少有 1 个友军和 1 个敌军
    if (freshAllies.length === 0 || freshEnemies.length === 0) return;

    waveIdx.current = 0;
    setBattleState("fighting");
    setAllies(freshAllies);
    setEnemies(freshEnemies);

    timerRef.current = setInterval(() => {
      const alliesRef = freshAllies; // 每次都用同引用，但对象已在循环内修改 hp
      const enemiesRef = freshEnemies;
      // 改用闭包最新版 alliesRef/enemiesRef —— 但 React 不保证 setAllies 同步，直接操作引用
      // 实际上 setAllies/setEnemies 已经在循环末调用了

      const aliveA = alliesRef.filter(a => a.alive);
      const aliveE = enemiesRef.filter(e => e.alive);

      if (aliveA.length === 0 || aliveE.length === 0) {
        if (timerRef.current) { clearInterval(timerRef.current); timerRef.current = null; }
        setBattleState(aliveA.length > 0 ? "victory" : "defeat");
        return;
      }

      // 互攻
      for (const a of aliveA) {
        const t = aliveE[Math.floor(Math.random() * aliveE.length)];
        t.hp = Math.max(0, t.hp - calcDmg(a.atk, t.armor));
        if (t.hp <= 0) t.alive = false;
      }
      for (const e of aliveE) {
        const t = aliveA[Math.floor(Math.random() * aliveA.length)];
        t.hp = Math.max(0, t.hp - calcDmg(e.atk, t.armor));
        if (t.hp <= 0) t.alive = false;
      }

      waveIdx.current = Math.min(waveIdx.current + 0.05, Math.max(0, totalWaves - 1));
      setAllies([...alliesRef]);
      setEnemies([...enemiesRef]);
    }, 350);
  };

  useEffect(() => () => {
    if (timerRef.current) { clearInterval(timerRef.current); timerRef.current = null; }
  }, []);

  const submitSettle = async () => {
    try {
      await settle({ stageId, battleLog: { victory: battleState === "victory" } });
      Taro.showToast({ title: "结算已提交", icon: "success" });
    } catch (e: unknown) {
      const msg = e instanceof ApiError ? e.message : "网络异常";
      Taro.showToast({ title: msg, icon: "none" });
    }
  };

  // ============ 渲染 ============
  const reward = stage.reward ?? { gold: 0, expItem: 0 };

  return (
    <View className="container battle">
      <Text className="stage-label">关卡：{stage.name}</Text>
      <Text className="wave-label">波次：{battleState === "fighting" ? `${Math.min(1, Math.floor(waveIdx.current) + 1)}/${totalWaves}` : `${totalWaves} 波`}</Text>

      {/* 我方编队 */}
      <View className="team-section">
        <Text className="team-title">🛡️ 我方编队 ({allies.filter(a => a.alive).length}/{allies.length})</Text>
        <View className="team-list">
          {allies.map(a => <FighterCard key={a.key} f={a} />)}
          {allies.length === 0 && <Text className="empty-hint">（英雄列表为空）</Text>}
        </View>
      </View>

      <View className="vs-divider"><Text className="vs-text">⚔️ VS</Text></View>

      {/* 敌方编队 */}
      <View className="team-section">
        <Text className="team-title">👾 敌军 ({enemies.filter(e => e.alive).length}/{enemies.length})</Text>
        <View className="team-list">
          {enemies.map(e => <FighterCard key={e.key} f={e} />)}
          {enemies.length === 0 && <Text className="empty-hint">（没有敌军）</Text>}
        </View>
      </View>

      {/* 胜负 banner */}
      {battleState === "victory" && (
        <View className="result-banner victory">
          <Text className="result-text">🏆 胜利！</Text>
          <Text className="result-sub">金币 +{reward.gold} · 经验药 +{reward.expItem}</Text>
        </View>
      )}
      {battleState === "defeat" && (
        <View className="result-banner defeat">
          <Text className="result-text">💀 失败…</Text>
          <Text className="result-sub">再来一次？</Text>
        </View>
      )}

      {/* 按钮 */}
      <View className="battle-actions">
        {battleState === "ready" && allies.length > 0 && enemies.length > 0 && (
          <Button className="btn" onClick={startBattle}>⚔️ 开始战斗</Button>
        )}
        {(battleState === "victory" || battleState === "defeat") && (
          <>
            <Button className="btn" onClick={submitSettle}>📋 提交结算</Button>
            <Button className="btn btn-secondary" onClick={() => {
              if (timerRef.current) { clearInterval(timerRef.current); timerRef.current = null; }
              // 重建敌军状态
              setEnemies(buildEnemies(stage));
              setBattleState("ready");
            }}>🔄 重新开始</Button>
          </>
        )}
        {battleState === "fighting" && (
          <Button className="btn btn-secondary" onClick={() => {
            if (timerRef.current) { clearInterval(timerRef.current); timerRef.current = null; }
            setBattleState("ready");
          }}>⏹️ 取消</Button>
        )}
      </View>
    </View>
  );
}

// ============ 子组件 ============

function FighterCard({ f }: { f: Fighter }) {
  const hpRate = Math.max(0, Math.min(1, f.maxHp > 0 ? f.hp / f.maxHp : 0));
  const barColor = hpRate > 0.6 ? "#4ade80" : hpRate > 0.3 ? "#fbbf24" : "#ef4444";
  return (
    <View className={`fighter-card ${f.alive ? "" : "dead"} ${f.isBoss ? "boss" : ""} ${f.isHero ? "hero" : ""}`}>
      <Text className="fighter-emoji">{f.emoji}</Text>
      <Text className="fighter-name">{f.name}</Text>
      <View className="hp-bar-bg">
        <View className="hp-bar-fg" style={{ width: `${hpRate * 100}%`, backgroundColor: barColor }} />
      </View>
      <Text className="hp-text">{f.hp}/{f.maxHp}</Text>
    </View>
  );
}
