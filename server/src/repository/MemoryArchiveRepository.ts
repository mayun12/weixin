import { PlayerArchive } from "../types";
import { ArchiveRepository, MergeResult, mergeArchives } from "./ArchiveRepository";

/** 内存仓储演示：进程重启即清空。正式环境替换为云开发数据库或 MySQL 实现。 */
export class MemoryArchiveRepository implements ArchiveRepository {
    private store = new Map<string, PlayerArchive>();

    async get(openid: string): Promise<PlayerArchive | null> {
        return this.store.get(openid) ?? null;
    }

    async save(archive: PlayerArchive): Promise<void> {
        archive.updatedAt = Date.now();
        archive.version = (archive.version ?? 0) + 1;
        this.store.set(archive.user.openid, archive);
    }

    async merge(openid: string, incoming: PlayerArchive): Promise<MergeResult> {
        const server = this.store.get(openid) ?? incoming;
        const result = mergeArchives(server, incoming);
        if (!result.conflict) this.store.set(openid, result.archive);
        return result;
    }
}
