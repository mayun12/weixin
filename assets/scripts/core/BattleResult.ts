/** 战斗结算结果（上报服务端，由服务端复核后发奖） */
export interface BattleResult {
    stageId: string;
    victory: boolean;
    stars: number;
    wallHpRate: number;      // 0–1
    remainingHeroes: number;
    totalHeroes: number;
    wavesCleared: number;
    totalWaves: number;
    /** 出战编队（服务端复核归属与一致性） */
    team: { heroUid: string; heroId: string; level: number; star: number }[];
    timestamp: number;
}
