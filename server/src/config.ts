/** 服务端配置：环境变量读取，避免把密钥写进代码库。 */
export const serverConfig = {
    wx: {
        appid: process.env.WX_APPID ?? "",
        secret: process.env.WX_SECRET ?? "",
    },
    storage: {
        // memory | cloud | mysql，切换仓储实现
        driver: (process.env.STORAGE_DRIVER ?? "memory") as "memory" | "cloud" | "mysql",
    },
    rank: {
        driver: (process.env.RANK_DRIVER ?? "memory") as "memory" | "redis",
    },
    session: {
        // memory | redis，生产切 redis 做跨实例会话共享
        driver: (process.env.SESSION_DRIVER ?? "memory") as "memory" | "redis",
    },
    /** 风控阈值：可按上线数据调优；环境变量未设置时使用骨架硬编码默认值 */
    antiCheat: {
        /** 低等级编队打出三星记 warn 的平均等级下限 */
        suspiciousMinTeamLevel: Number(process.env.AC_MIN_TEAM_LEVEL ?? 5),
        /** 满血清剿阈值（wallHpRate >= 该值 + 全波次清空 → warn） */
        suspiciousClearRate: Number(process.env.AC_CLEAR_RATE ?? 1.0),
        /** 排行分数上限（超出直接拦截） */
        rankScoreMax: Number(process.env.AC_RANK_MAX ?? 10_000_000),
        /** 结算防重放时间窗（毫秒） */
        replayWindowMs: Number(process.env.AC_REPLAY_WINDOW_MS ?? 5 * 60 * 1000),
    },
    // 远程配置当前版本号（接运营后台后可由库表/配置中心覆盖）
    configVersion: Number(process.env.CONFIG_VERSION ?? 1),
};
