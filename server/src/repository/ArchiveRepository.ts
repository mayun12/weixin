import { PlayerArchive } from "../types";

/**
 * 存档仓储接口：上层 Service 只依赖此抽象，不关心底层是内存、云开发还是 MySQL。
 * 落地 6.2：实现 MemoryArchiveRepository（现有内存演示）/ CloudArchiveRepository / MysqlArchiveRepository 三选一或切换。
 */
export interface ArchiveRepository {
    get(openid: string): Promise<PlayerArchive | null>;
    save(archive: PlayerArchive): Promise<void>;
    /**
     * 字段级合并：以服务端存档为基准，合并客户端增量，解决并发冲突。
     * 乐观锁：incoming.version 早于服务端版本视为过期覆盖，拒绝合并并返回冲突结果。
     */
    merge(openid: string, incoming: PlayerArchive): Promise<MergeResult>;
}

/** 合并结果：conflict=true 表示客户端版本过期，未执行合并，需以服务端存档为准重新拉取 */
export interface MergeResult {
    archive: PlayerArchive;
    conflict: boolean;
}

/**
 * 存档合并规则（骨架）：
 * - 资源类（gold/soul/stamina）取服务端最新值为准，客户端增量需走对应 Service 扣减/发放，不直接覆盖。
 * - 集合类（heroes/stages/equips/activities）按主键 upsert，不删除服务端已有记录。
 * - 乐观锁：incoming.version 早于服务端版本判定为过期覆盖，不合并，直接返回服务端存档。
 */
export function mergeArchives(server: PlayerArchive, incoming: PlayerArchive): MergeResult {
    const serverVersion = server.version ?? 0;
    const incomingVersion = incoming.version ?? 0;
    if (incomingVersion < serverVersion) {
        return { archive: server, conflict: true };
    }
    const merged: PlayerArchive = JSON.parse(JSON.stringify(server));

    // 基础信息：昵称头像可覆盖，等级/段位以服务端为准
    merged.user.nickname = incoming.user.nickname || merged.user.nickname;
    merged.user.avatar = incoming.user.avatar || merged.user.avatar;

    // heroes 按 heroUid upsert
    const heroMap = new Map(merged.heroes.map((h) => [h.heroUid, h]));
    incoming.heroes.forEach((h) => heroMap.set(h.heroUid, h));
    merged.heroes = Array.from(heroMap.values());

    // stages 按 stageId upsert，星级取高
    Object.entries(incoming.stages).forEach(([sid, rec]) => {
        const prev = merged.stages[sid];
        merged.stages[sid] = {
            stars: Math.max(prev?.stars ?? 0, rec.stars),
            cleared: (prev?.cleared ?? false) || rec.cleared,
            attempts: Math.max(prev?.attempts ?? 0, rec.attempts),
        };
    });

    // equips 按 equipUid upsert
    const equipMap = new Map(merged.equips.map((e) => [e.equipUid, e]));
    incoming.equips.forEach((e) => equipMap.set(e.equipUid, e));
    merged.equips = Array.from(equipMap.values());

    // 活动进度按 activityId upsert
    merged.activities = merged.activities ?? {};
    Object.entries(incoming.activities ?? {}).forEach(([id, rec]) => {
        const prev = merged.activities![id];
        merged.activities![id] = {
            joined: (prev?.joined ?? false) || rec.joined,
            progress: Math.max(prev?.progress ?? 0, rec.progress),
            claimed: (prev?.claimed ?? false) || rec.claimed,
        };
    });

    // 已领成就取并集
    merged.claimedAch = merged.claimedAch ?? {};
    Object.assign(merged.claimedAch, incoming.claimedAch ?? {});

    // 无限波最佳波次取高
    merged.bestEndlessWave = Math.max(merged.bestEndlessWave ?? 0, incoming.bestEndlessWave ?? 0);

    // 签到状态：以服务端为准；仅补齐 claimedDays
    if (incoming.signIn) {
        merged.signIn = incoming.signIn;
    }

    merged.updatedAt = Math.max(server.updatedAt, incoming.updatedAt);
    merged.version = Math.max(serverVersion, incomingVersion) + 1;
    return { archive: merged, conflict: false };
}
