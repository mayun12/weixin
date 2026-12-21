import { View, Text, Button } from "@tarojs/components";
import Taro, { useRouter } from "@tarojs/taro";
import { useEffect, useRef, useState } from "react";
import { settle, ApiError } from "../../services/api";
import {
  getStage, getEnemy, getHero, enemyEmoji, heroEmoji,
  type EnemyDef, type HeroDef, type StageDef
} from "../../services/configLoader";
import "./index.scss";

// ============ 战斗实体 ============

interface Fighter {
  key: string;       // React key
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
type BattleTick = { fighters: Fighter[]; waveIdx: number; log: string };

// ============ 构造编队 ============

function buildAllies(): Fighter[] {
  // 先尝试读存档里的编队；如果没存档就默认 3 英雄
  // 骨架阶段简化：直接拿 hero_config 里前 3 个当默认编队
  const fallbackIds = ["hero_lv", "hero_zhang", "hero_liu"];
  return fallbackIds.map((id, i) => {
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
  }).filter(Boolean) as Fighter[];
}

function buildEnemies(stage: StageDef): Fighter[] {
  const list: Fighter[] = [];
  let idx = 0;
  stage.waves.forEach((wave, wIdx) => {
    wave.groups.forEach(g => {
      const def = getEnemy(g.enemyId);
      if (!def) return;
      for (let i = 0; i < g.count; i++) {
        list.push({
          key: `wave${wIdx}_${idx++}`,
          side: "enemy",
          name: def.name,
          emoji: enemyEmoji(def.enemyId),
          hp: def.hp,
          maxHp: def.hp,
          atk: def.atk,
          armor: def.armor,
          alive: true,
          isBoss: def.isBoss ?? def.enemyId.startsWith("boss_")
        });
      }
    });
  });
  return list;
}

// ============ 伤害公式（简化版） ============

function calcDmg(atk: number, armor: number) {
  const raw = Math.max(1, atk - armor * 0.5);
  // ±10% 随机
  const jitter = 0.9 + Math.random() * 0.2;
  return Math.max(1, Math.round(raw * jitter));
}

// ============ 战斗页 ============

export default function BattlePage() {
  const router = useRouter();
  const stageId = router.params.stageId || "stage_1_1";
  const stage = getStage(stageId);

  const [battleState, setBattleState] = useState<BattleState>("ready");
  const [tick, setTick] = useState<BattleTick | null>(null);
  const waveIdx = useRef(0);
  const timerRef = useRef<ReturnType<typeof setInterval> | null>(null);

  // 初始化编队（stage 不存在时用 stage_1_1 的敌军）
  const [allies, setAllies] = useState<Fighter[]>(buildAllies());
  const [enemies, setEnemies] = useState<Fighter[]>(
    stage ? buildEnemies(stage) : buildEnemies({
      stageId: "stage_1_1", chapter: 1, name: "边城初报", wallHp: 100,
      waves: [{ groups: [{ enemyId: "infantry", count: 4, interval: 1, delay: 0 }] }],
      starCondition: { twoStarHpRate: 0.5, threeStarHpRate: 0.8 },
      reward: { gold: 120, expItem: 3 }
    })
  );

  const totalWaves = stage?.waves.length ?? 1;

  // 开始战斗
  const startBattle = () => {
    setAllies(buildAllies());
    setEnemies(enemies.map(e => ({ ...e, alive: true, hp: e.maxHp })));
    waveIdx.current = 0;
    setBattleState("fighting");
    setTick({ fighters: [...buildAllies(), ...enemies.map(e => ({ ...e }))], waveIdx: 0, log: "⚔️ 战斗开始！" });

    let alliesRef = buildAllies();
    let enemiesRef = enemies.map(e => ({ ...e }));

    timerRef.current = setInterval(() => {
      // 双方各选一个活着的目标攻击
      const aliveAllies = alliesRef.filter(a => a.alive);
      const aliveEnemies = enemiesRef.filter(e => e.alive);

      if (aliveAllies.length === 0 || aliveEnemies.length === 0) {
        // 战斗结束
        if (timerRef.current) { clearInterval(timerRef.current); timerRef.current = null; }
        const victory = aliveAllies.length > 0;
        setBattleState(victory ? "victory" : "defeat");
        setTick({
          fighters: [...alliesRef, ...enemiesRef],
          waveIdx: waveIdx.current,
          log: victory ? "🏆 胜利！" : "💀 失败…"
        });
        return;
      }

      // 我方攻击（3 个英雄各打一个）
      for (const a of aliveAllies) {
        const target = aliveEnemies[Math.floor(Math.random() * aliveEnemies.length)];
        const dmg = calcDmg(a.atk, target.armor);
        target.hp = Math.max(0, target.hp - dmg);
        if (target.hp <= 0) { target.alive = false; }
      }
      // 敌方攻击
      for (const e of aliveEnemies) {
        const target = aliveAllies[Math.floor(Math.random() * aliveAllies.length)];
        const dmg = calcDmg(e.atk, target.armor);
        target.hp = Math.max(0, target.hp - dmg);
        if (target.hp <= 0) { target.alive = false; }
      }

      waveIdx.current = Math.min(waveIdx.current + 0.05, totalWaves - 1);

      setTick({
        fighters: [...alliesRef, ...enemiesRef],
        waveIdx: waveIdx.current,
        log: `HP 交换中…`
      });
      setAllies([...alliesRef]);
      setEnemies([...enemiesRef]);
    }, 350);
  };

  // 组件卸载清理定时器
  useEffect(() => () => {
    if (timerRef.current) { clearInterval(timerRef.current); timerRef.current = null; }
  }, []);

  // 战斗结束后调结算接口
  const submitSettle = async () => {
    try {
      await settle({ stageId, battleLog: { victory: battleState === "victory" } });
      Taro.showToast({ title: "结算已提交", icon: "success" });
    } catch (e: unknown) {
      const msg = e instanceof ApiError ? e.message : "网络异常";
      Taro.showToast({ title: msg, icon: "none" });
    }
  };

  return (
    <View className="container battle">
      <Text className="stage-label">关卡：{stage?.name ?? stageId}</Text>
      <Text className="wave-label">波次：{stage ? `${Math.min(1, Math.floor(waveIdx.current) + 1)}/${totalWaves}` : "?"}</Text>

      {/* 我方编队 */}
      <View className="team-section">
        <Text className="team-title">🛡️ 我方编队</Text>
        <View className="team-list">
          {allies.map(a => <FighterCard key={a.key} f={a} />)}
        </View>
      </View>

      {/* 分割 */}
      <View className="vs-divider"><Text className="vs-text">⚔️ VS</Text></View>

      {/* 敌方编队 */}
      <View className="team-section">
        <Text className="team-title">👾 敌军（{enemies.filter(e => e.alive).length}/{enemies.length}）</Text>
        <View className="team-list">
          {enemies.map(e => <FighterCard key={e.key} f={e} />)}
        </View>
      </View>

      {/* 战斗状态 */}
      {battleState === "fighting" && tick && (
        <Text className="battle-log">{tick.log}</Text>
      )}

      {battleState === "victory" && (
        <View className="result-banner victory">
          <Text className="result-text">🏆 胜利！</Text>
          {stage && <Text className="result-sub">金币 +{stage.reward.gold} · 经验药 +{stage.reward.expItem}</Text>}
        </View>
      )}
      {battleState === "defeat" && (
        <View className="result-banner defeat">
          <Text className="result-text">💀 失败…</Text>
          <Text className="result-sub">再来一次？</Text>
        </View>
      )}

      {/* 操作按钮 */}
      <View className="battle-actions">
        {battleState === "ready" && (
          <Button className="btn" onClick={startBattle}>⚔️ 开始战斗</Button>
        )}
        {(battleState === "victory" || battleState === "defeat") && (
          <>
            <Button className="btn" onClick={submitSettle}>📋 提交结算</Button>
            <Button className="btn btn-secondary" onClick={() => {
              setBattleState("ready");
              setTick(null);
            }}>🔄 重新开始</Button>
          </>
        )}
        {battleState === "fighting" && (
          <Button className="btn btn-secondary" onClick={() => {
            if (timerRef.current) { clearInterval(timerRef.current); timerRef.current = null; }
            setBattleState("ready"); setTick(null);
          }}>⏹️ 取消</Button>
        )}
      </View>
    </View>
  );
}

// ============ 子组件 ============

function FighterCard({ f }: { f: Fighter }) {
  const hpRate = Math.max(0, Math.min(1, f.hp / f.maxHp));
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
