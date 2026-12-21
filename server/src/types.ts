/** 服务端数据类型（与数据库设计文档对齐） */

export interface UserProfile {
    openid: string;
    nickname: string;
    avatar: string;
    level: number;
    rank: string;
    rankExp: number;
    gold: number;
    stamina: number;
    staminaTs: number;
    soul: number;
    team: string[];
}

export interface HeroRecord {
    heroUid: string;
    heroId: string;
    star: number;
    level: number;
    frag: number;
    skillLv: number;
    equipped: { weapon: string | null; armor: string | null; accessory: string | null };
    power: number;
    locked: boolean;
}

export interface StageRecord {
    stars: number;
    cleared: boolean;
    attempts: number;
}

/** 装备记录（对应 user_equip） */
export interface EquipRecord {
    equipUid: string;
    equipId: string;
    slot: string;
    quality: string;
    level: number;
    boundHero: string | null;
}

/** 签到状态（对应 user.sign_in） */
export interface SignInRecord {
    lastDate: string;
    consecutive: number;
    claimedDays: number[];
}

export interface PlayerArchive {
    user: UserProfile;
    heroes: HeroRecord[];
    equips: EquipRecord[];
    stages: Record<string, StageRecord>;
    drawPity: { epic: number; legend: number };
    /** 活动进度 {activityId:{joined,progress,claimed}} */
    activities?: Record<string, { joined: boolean; progress: number; claimed: boolean }>;
    /** 已领成就 {achId:1} */
    claimedAch?: Record<string, 1>;
    /** 无限波最佳波次 */
    bestEndlessWave?: number;
    /** 签到状态 */
    signIn?: SignInRecord;
    /** 存档版本号（乐观锁）：每次服务端写操作 +1；同步时带客户端版本做冲突检测 */
    version: number;
    updatedAt: number;
}

/** 客户端上报的战斗结果（需服务端复核） */
export interface SettleReport {
    stageId: string;
    victory: boolean;
    stars: number;
    wallHpRate: number;
    remainingHeroes: number;
    totalHeroes: number;
    wavesCleared: number;
    totalWaves: number;
    team: { heroUid: string; heroId: string; level: number; star: number }[];
    timestamp: number;
}

export interface ApiResult<T = unknown> {
    ok: boolean;
    code?: number;
    message?: string;
    data?: T;
}
