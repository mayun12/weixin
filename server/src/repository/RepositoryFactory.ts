import { ArchiveRepository } from "./ArchiveRepository";
import { MemoryArchiveRepository } from "./MemoryArchiveRepository";
import { MysqlArchiveRepository } from "./MysqlArchiveRepository";
import { CloudArchiveRepository } from "./CloudArchiveRepository";
import { RankRepository, MemoryRankRepository } from "./RankRepository";
import { RedisRankRepository } from "./RedisRankRepository";
import { serverConfig } from "../config";

/**
 * 仓储工厂：按 config.ts 的驱动配置实例化实现。
 * 新增存储实现时在此分支补充即可，业务层无需改动。
 * 云开发仓储的 cloud db 客户端由云函数上下文注入；自建服务在 cloud.init 后传入。
 */
export function createArchiveRepository(cloudDb?: unknown): ArchiveRepository {
    switch (serverConfig.storage.driver) {
        case "mysql":
            return new MysqlArchiveRepository();
        case "cloud":
            return new CloudArchiveRepository(cloudDb as any);
        default:
            return new MemoryArchiveRepository();
    }
}

export function createRankRepository(period = "all"): RankRepository {
    switch (serverConfig.rank.driver) {
        case "redis":
            return new RedisRankRepository(period);
        default:
            return new MemoryRankRepository();
    }
}
