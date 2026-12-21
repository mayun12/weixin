# 存储接入与部署校验清单

服务端按环境变量选择仓储驱动；启动时 `healthcheck.ts` 自动打印驱动与连通性自检结果。
本清单用于从骨架切换到真实 MySQL / Redis / 云开发时逐项核对。

## 一、环境变量（.env.example）

| 变量 | 用途 | 默认/必填 |
|---|---|---|
| `WX_APPID` / `WX_SECRET` | code2session 换 openid | 上线必填；本地单机可留空 |
| `STORAGE_DRIVER` | 存档驱动：`memory` / `cloud` / `mysql` | 默认 `memory` |
| `RANK_DRIVER` | 排行驱动：`memory` / `redis` | 默认 `memory` |
| `DB_HOST` / `DB_PORT` / `DB_USER` / `DB_PASSWORD` / `DB_NAME` | MySQL 连接（`STORAGE_DRIVER=mysql`） | mysql 模式必填 |
| `REDIS_URL` | Redis 连接（`RANK_DRIVER=redis`） | redis 模式必填 |
| `CONFIG_VERSION` | 远程配置版本号，高于客户端本地才下发 | 默认 1 |
| `CONFIG_DIR` | 远程配置目录，默认 `../assets/config` | 可选 |
| `PORT` | Express 监听端口 | 默认 3000 |

## 二、MySQL 接入（STORAGE_DRIVER=mysql）

1. 建库建表：执行 `repository/db/schema.sql`（utf8mb4；`user.version` 乐观锁列已含）。
2. 填 `DB_*` 环境变量；连接池见 `repository/db/pool.ts`（连接上限 10，事务 `withTransaction`）。
3. 启动自检：`mysql.ping` 通过即连通；失败检查账号/密码/网络/库是否存在。
4. 校验：
   - [ ] `user / user_hero / user_equip / user_stage / rank_record / pay_order / ad_reward / event_log` 八张表已建。
   - [ ] 唯一键生效：`hero_uid`、`equip_uid`、`(openid,stage_id)`、`uk_order_no`、`uk_idem`、`uk_board_period_open`。
   - [ ] 字符集 utf8mb4，排序规则避免 `utf8mb4_bin` 导致的中文排序冲突。
   - [ ] 存档同步走增量 upsert，移除项被清理；`version` 每次写操作 +1。

## 三、Redis 接入（RANK_DRIVER=redis）

1. 填 `REDIS_URL`；客户端单例见 `repository/db/redis.ts`。
2. key 规范：`rank:{board}:{period}`（ZSET）、`rank:info:{board}:{period}`（Hash）。
3. 启动自检：`redis.ping` 返回 PONG 即连通。
4. 校验：
   - [ ] ZADD/ZREVRANGE/ZREVRANK 排行读写正常；周期榜固化到 `rank_record`。
   - [ ] 日榜次日 00:05、周榜周一 00:10 由 `RankScheduler` 触发。
   - [ ] Redis 持久化/淘汰策略按排行数据容量评估；非排行榜数据不落 Redis。

## 四、微信云开发接入（STORAGE_DRIVER=cloud）

1. 集合/索引/权限集见 `CLOUD_DB_SETUP.md`。
2. 云函数注入 `cloud.database()`；`CloudArchiveRepository` 工厂 `cloud` 分支生效。
3. 校验：
   - [ ] 客户端无直写存档集合的 SDK 实例；权限集已收紧。
   - [ ] 历史榜单只返回展示字段，隐藏 openid。
   - [ ] 云函数超时/内存配额满足批量存档写入。

## 五、上线前通用检查

- [ ] 服务端 `npx tsc --noEmit --incremental false --skipLibCheck` 0 错误。
- [ ] 微信支付回调验签（V3 签名 + 金额/商品核对）已接入；回调密钥不入代码库。
- [ ] 广告位 `adUnitId` 替换为真实位；广告位奖励由服务端配置复核。
- [ ] 反作弊阈值（等级/星级越界、低等级三星、满血全清、分数上限）按上线数据调优。
- [ ] 埋点事件字典（`trackEvent.ts` 的 `EVENT_DICTIONARY`）与数仓/BI 表字段对齐。
- [ ] 远程配置接运营后台/配置中心；`CONFIG_VERSION` 随发版递增。
