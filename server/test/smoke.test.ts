/**
 * 离线冒烟测试骨架：用内存仓储驱动，不连 MySQL/Redis/微信。
 * 运行：npm test（ts-node 或先 tsc 编译后跑 dist/test；骨架以 assert 断言，不引测试框架）。
 * 覆盖：建档、存档乐观锁合并、抽卡保底、货币原子扣减、关卡配置读取、会话 token。
 */
import assert from "node:assert";
import { ArchiveStore } from "../src/ArchiveStore";
import { MemoryArchiveRepository } from "../src/repository/MemoryArchiveRepository";
import { DrawService } from "../src/DrawService";
import { getStageConfig, stageRewardGold, starThresholds, resetStageConfigCache } from "../src/repository/db/stageConfig";
import { issueToken, resolveToken, revokeToken } from "../src/platform/SessionToken";
import { PlayerArchive } from "../src/types";

function baseArchive(openid: string): PlayerArchive {
    const a = ArchiveStore.defaultArchive(openid);
    a.user.gold = 1000;
    a.user.soul = 30;
    return a;
}

function testArchiveDefault(): void {
    const a = baseArchive("u1");
    assert.equal(a.version, 1, "默认存档版本号为 1");
    assert.ok(a.user.gold > 0, "初始金币非空");
    console.log("✓ 默认建档");
}

async function testOptimisticLock(): Promise<void> {
    const repo = new MemoryArchiveRepository();
    // 预置服务端存档（版本 5，金币 1000）
    const server = baseArchive("u2");
    server.version = 5;
    await repo.save(server);
    // 客户端版本过期 → 冲突，不覆盖
    const stale = { ...baseArchive("u2"), version: 3, user: { ...baseArchive("u2").user, gold: 1 } };
    const r1 = await repo.merge("u2", stale);
    assert.equal(r1.conflict, true, "过期版本应判冲突");
    assert.equal(r1.archive.user.gold, 1000, "冲突时保留服务端存档");
    // 版本不低于服务端 → 合并成功
    const fresh = { ...baseArchive("u2"), version: 6 };
    const r2 = await repo.merge("u2", fresh);
    assert.equal(r2.conflict, false, "同版本应合并");
    console.log("✓ 存档乐观锁冲突检测");
}

function testDrawPity(): void {
    const a = baseArchive("u3");
    a.user.soul = 100;
    const res = DrawService.draw(a, 1);
    assert.equal(res.ok, true, "将魂充足应抽卡成功");
    assert.ok(a.drawPity.epic >= 1 && a.drawPity.legend >= 1, "保底计数递增");
    console.log("✓ 抽卡保底计数");
}

function testCurrencyDeduct(): void {
    const a = baseArchive("u4");
    assert.equal(ArchiveStore.deductCurrency(a, "gold", 2000), false, "余额不足扣减失败");
    assert.equal(ArchiveStore.deductCurrency(a, "gold", 300), true, "余额充足扣减成功");
    assert.equal(a.user.gold, 700, "扣减后余额正确");
    console.log("✓ 货币原子扣减");
}

function testStageConfig(): void {
    resetStageConfigCache();
    const cfg = getStageConfig("stage_1_1");
    assert.ok(cfg, "示例关卡配置应可读");
    assert.equal(stageRewardGold("stage_1_1"), 120, "金币奖励读配置");
    const { two, three } = starThresholds("stage_1_1");
    assert.ok(three > two, "三星阈值高于两星");
    // 缺配置回退默认
    assert.equal(stageRewardGold("stage_not_exist"), 120, "缺配置回退默认金币");
    console.log("✓ 关卡配置读取与回退");
}

function testSessionToken(): void {
    const token = issueToken("u5");
    assert.equal(resolveToken(token), "u5", "token 解析 openid");
    assert.equal(resolveToken("bad_token"), null, "无效 token 返回 null");
    revokeToken(token);
    assert.equal(resolveToken(token), null, "注销后 token 失效");
    console.log("✓ 会话 token 签发/校验/注销");
}

async function main(): Promise<void> {
    testArchiveDefault();
    await testOptimisticLock();
    testDrawPity();
    testCurrencyDeduct();
    testStageConfig();
    testSessionToken();
    console.log("\n全部冒烟测试通过");
}

void main().catch((e) => { console.error("测试失败", e); process.exit(1); });
