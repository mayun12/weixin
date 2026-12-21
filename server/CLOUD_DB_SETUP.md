# 云开发数据库：索引与权限集配置说明

对接 `CloudArchiveRepository` 时，在微信云开发控制台为下列集合建索引、配置权限集。
MySQL 模式下对应表结构见 `repository/db/schema.sql`，索引口径一致。

## 一、集合与索引

### archive_user（玩家主档）
| 字段 | 索引类型 | 说明 |
|---|---|---|
| `_openid` | 唯一索引 | 一名玩家一条主档，登录/同步按此查询 |

### archive_hero（拥有字将）
| 字段 | 索引类型 | 说明 |
|---|---|---|
| `heroUid` | 唯一索引 | 字将实例唯一，增量 upsert 与移除清理按此定位 |
| `_openid` | 普通索引 | 按玩家拉取全部字将 |
| `(_openid, heroUid)` | 复合索引 | 存档同步高频查询路径 |

### archive_equip（拥有装备）
| 字段 | 索引类型 | 说明 |
|---|---|---|
| `equipUid` | 唯一索引 | 装备实例唯一 |
| `_openid` | 普通索引 | 按玩家拉取装备 |
| `(_openid, equipUid)` | 复合索引 | 存档同步高频查询路径 |

### archive_stage（关卡进度）
| 字段 | 索引类型 | 说明 |
|---|---|---|
| `(_openid, stageId)` | 复合唯一索引 | 一名玩家一关一条，星级取高 |

### rank_record（周期榜结算记录，MySQL 模式）
| 字段 | 索引类型 | 说明 |
|---|---|---|
| `(board, period, period_key, openid)` | 唯一索引 | 周期内一名玩家一条，重复结算幂等 |
| `(board, period, period_key)` | 普通索引 | 历史榜单回查 |

### pay_order / ad_reward / event_log
- `pay_order`：`order_no` 唯一；`openid` 普通索引。
- `ad_reward`：`(openid, ad_unit, idem_key)` 唯一，防重复到账。
- `event_log`：`openid`、`(event, ts)` 普通索引，便于按事件与时间检索。

## 二、权限集建议

存档/订单/广告/埋点集合**禁止客户端直连写**，全部经云函数/服务端复核后落库。

| 集合 | 客户端可读 | 客户端可写 | 说明 |
|---|---|---|---|
| archive_user | 否 | 否 | 仅服务端读写，敏感货币/体力不下发原始值给客户端改写 |
| archive_hero | 否 | 否 | 服务端按存档同步 |
| archive_equip | 否 | 否 | 服务端按存档同步 |
| archive_stage | 否 | 否 | 星级/通关由服务端复核 |
| rank_record | 是（只读榜单字段） | 否 | 昵称/分数/名次可出榜，openid 不下发前端 |
| pay_order | 否 | 否 | 服务端状态机维护 |
| ad_reward | 否 | 否 | 服务端幂等入账 |
| event_log | 否 | 否 | 服务端埋点写入 |

云开发权限集选择「仅创建者可读写」时，仍需在云函数内以管理员端（`cloud.database()`）绕过权限校验；
前端不持有任何写集合的 SDK 实例。

## 三、接入校验清单

- [ ] 四个存档集合唯一索引建好，重复 upsert 不产生脏数据。
- [ ] 权限集已按上表收紧，客户端无法直接 `collection().add/update/remove` 存档集合。
- [ ] 云函数注入 `cloud.database()`，`CloudArchiveRepository` 工厂 `cloud` 分支生效。
- [ ] 历史榜单只返回榜单展示字段，隐藏 openid 等内部标识。
