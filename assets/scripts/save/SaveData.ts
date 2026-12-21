/** 本地缓存存档结构（与云端主档对齐，详见数据库设计文档第四章） */
export interface HeroSave {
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

export interface StageSave {
    stars: number;
    cleared: boolean;
    attempts: number;
}

/** 装备背包条目（对应服务端 user_equip） */
export interface EquipSave {
    equipUid: string;
    equipId: string;
    slot: string;
    quality: string;
    level: number;
    boundHero: string | null;
}

/** 抽卡保底计数 */
export interface DrawPitySave { epic: number; legend: number }

export interface SaveData {
    schemaVer: number;
    openid: string;
    user: {
        level: number;
        rank: string;
        rankExp: number;
        gold: number;
        stamina: number;
        staminaTs: number;
        soul: number;
        team: string[];
    };
    heroes: HeroSave[];
    equips: EquipSave[];
    stages: Record<string, StageSave>;
    drawPity: DrawPitySave;
    /** 活动进度 {activityId:{joined,progress,claimed}} */
    activities?: Record<string, { joined: boolean; progress: number; claimed: boolean }>;
    /** 已领成就 {achId:1} */
    claimedAch?: Record<string, 1>;
    /** 无限波最佳波次 */
    bestEndlessWave?: number;
    /** 签到状态 */
    signIn?: { lastDate: string; consecutive: number; claimedDays: number[] };
    /** 存档版本号（乐观锁，与服务端 version 对齐；同步时回写服务端最新值） */
    version?: number;
    meta: { lastSyncAt: number; clientVer: string };
}

const STORAGE_KEY = "zijiang_save";
const SCHEMA_VER = 1;

/** 读取本地存档；不存在或版本不符时返回默认空存档 */
export function loadLocalSave(): SaveData {
    // 微信小游戏用 wx.getStorageSync；Cocos 原生可用 sys.localStorage，此处做兼容抽象
    let raw = "";
    try {
        // @ts-ignore 微信环境存在 wx
        raw = typeof wx !== "undefined" ? wx.getStorageSync(STORAGE_KEY) : localStorage.getItem(STORAGE_KEY) || "";
    } catch (e) { raw = ""; }

    if (raw) {
        try {
            const data = JSON.parse(raw) as SaveData;
            if (data.schemaVer === SCHEMA_VER) return data;
        } catch (e) { /* 结构损坏则重建 */ }
    }
    return defaultSave();
}

export function writeLocalSave(data: SaveData): void {
    const raw = JSON.stringify(data);
    try {
        // @ts-ignore
        if (typeof wx !== "undefined") wx.setStorageSync(STORAGE_KEY, raw);
        else localStorage.setItem(STORAGE_KEY, raw);
    } catch (e) { /* 存储满等异常由上层提示 */ }
}

function defaultSave(): SaveData {
    return {
        schemaVer: SCHEMA_VER,
        openid: "",
        user: {
            level: 1, rank: "wu_zhang", rankExp: 0,
            gold: 1200, stamina: 30, staminaTs: Date.now(), soul: 30, team: [],
        },
        heroes: [],
        equips: [],
        stages: {},
        drawPity: { epic: 0, legend: 0 },
        meta: { lastSyncAt: 0, clientVer: "1.0.0" },
    };
}
