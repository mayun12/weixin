# 《字将守城》Cocos Creator 代码骨架

微信小游戏 / Cocos Creator 3.8 + TypeScript。本骨架只包含可运行的核心逻辑与目录结构，
美术节点、预制体、UI 绑定按 TODO 接入；数值与字段对应《玩法与数值设计文档》《数据库表结构与存档字段设计》。

## 一、目录结构

```
assets/
├─ config/                       # 静态配置表（JSON，可热更新下发），GameConfig 统一加载
│  ├─ hero_config.json           # 字将：品质/职业/阵营/基础属性/成长/星级系数
│  ├─ enemy_config.json          # 敌军：类型/血量/攻击/护甲/移速/关卡缩放
│  ├─ stage_config.json          # 关卡：波次/格位/城墙血量/星级条件/奖励
│  ├─ equip_config.json          # 装备：槽位/基础属性/强化消耗/上限
│  ├─ arena_config.json          # 演武场试炼限制与无限波递增系数
│  ├─ achievement_config.json    # 成就条件与奖励
│  └─ activity_config.json       # 活动：有效期/目标/进度口径/奖励
└─ scripts/
   ├─ data/
   │  └─ GameConfig.ts          # 配置表加载与按 id 查表（单例）
   ├─ entity/
   │  ├─ Hero.ts                # 字将：索敌/攻击节拍/士气/大招/属性成长
   │  └─ Enemy.ts               # 敌军：路径推进/承伤/漏怪判定
   ├─ core/
   │  ├─ DamageFormula.ts       # 伤害公式：减法防御+暴击+溅射+浮动
   │  ├─ WaveManager.ts          # 波次刷怪：组内间隔/波次间歇/全部出完
   │  ├─ BattleManager.ts        # 战斗主循环：刷怪→攻击→移动→胜负判定→结算
   │  ├─ BattleResult.ts         # 结算结果结构（上报服务端复核）
   │  ├─ BattleScene.ts          # Cocos 视图组件：初始化/驱动 tick/同步表现/写存档
   │  ├─ HeroService.ts          # 编队上阵/下阵/交换、碎片合成、战力计算
   │  ├─ DrawService.ts          # 客户端抽卡演示：权重随机+双保底+碎片入库
   │  ├─ EquipService.ts         # 装备穿戴/卸下/强化/属性汇总
   │  ├─ EquipUIController.ts    # 装备穿戴/卸下/强化对接层封装
   │  ├─ DrawUIController.ts     # 抽卡在线/离线兜底对接层封装
   │  ├─ StaminaService.ts       # 体力离线恢复/消耗/补充
   │  ├─ SignInService.ts        # 每日签到领奖与连续天数
   │  ├─ RankService.ts          # 评分口径与排行提交/拉取封装
   │  ├─ ArenaManager.ts        # 演武场/无限波战斗变体：职业限制、递增波次、结算
   │  ├─ AchievementService.ts   # 成就进度判定与领奖
   │  ├─ AchievementUIController.ts # 成就列表与领奖对接层封装
   │  ├─ CodexService.ts        # 图鉴收集进度与未解锁占位
   │  ├─ ActivityService.ts      # 活动进度、有效期与领奖状态
   │  ├─ PathConfig.ts          # 路径配置化：场景节点/关卡表/示例回退
   │  ├─ NodePool.ts            # 字将/敌军/特效通用对象池
   │  ├─ SoundManager.ts         # 音效延迟加载/常驻 AudioSource/静音开关（缺失静默降级）
   │  ├─ EffectManager.ts        # 伤害数字/受击闪红/大招死亡特效，对象池复用
   │  ├─ PerfMonitor.ts        # FPS/内存/节点计数采样，低帧高内存告警钩子（不阻塞主循环）
   │  ├─ TeamDragHandler.ts     # 编队拖拽手势：交换槽位/拖入上阵，对接 TeamUIController
   │  ├─ BattleView.ts          # 战斗表现同步：坐标/血条/品质色/受击死亡特效/节点回收
   │  ├─ TeamUIController.ts    # 编队列表/上阵/下阵/拖拽交换
   │  ├─ SettleUIController.ts  # 结算弹窗：胜负/星级/血量/奖励
   │  ├─ SignInUIController.ts  # 签到日历格子与今日状态
   │  ├─ CodexUIController.ts   # 图鉴进度与条目
   │  ├─ ActivityUIController.ts # 活动卡片状态与领奖
   │  ├─ StaminaUIController.ts # 体力上限/倒计时展示
   │  └─ Bootstrap.ts           # 启动：先加载配置再进主界面
   ├─ data/
   │  ├─ PoolConfig.ts          # 卡池配置：权重/消耗/保底抽数/公示概率
   │  └─ EquipConfig.ts         # 装备配置表与强化属性成长
   ├─ platform/
   │  ├─ ApiClient.ts           # 服务端请求适配层（登录 code/统一请求/错误处理）
   │  ├─ SessionManager.ts       # 登录拉档/云端覆盖本地/脏标记同步/前后台拉取
   │  ├─ RemoteService.ts       # 业务对接层：在线走服务端复核发奖，离线回退本地 Service
   │  ├─ AssetBundles.ts        # 分包/远程 bundle 按需加载与缓存预留
   │  └─ Session.ts             # 全局会话单例
   └─ save/
      └─ SaveData.ts             # 本地缓存存档读写（微信 storage / localStorage 兼容）
server/                          # 服务端接口骨架（TS，可换云函数/Node 服务）
└─ src/
   ├─ types.ts                  # 存档/上报/接口返回类型
   ├─ ArchiveStore.ts           # 存档存储抽象、货币原子扣减（内存 Map 演示）
   ├─ StageService.ts            # 战斗结算复核：防重放/编队一致性/服务端评星发奖
   ├─ DrawService.ts            # 服务端抽卡：概率保底发奖全部在服务端
   ├─ EquipService.ts           # 装备穿戴/卸下/强化服务端校验
   ├─ RankService.ts            # 排行提交/榜单/名次（内存 Map，可换 Redis ZSET）
   ├─ StaminaService.ts         # 体力离线恢复复核与原子扣减
   ├─ SignInService.ts           # 签到日期判定与服务端发奖
   ├─ AchievementService.ts      # 成就指标重算与服务端发奖
   ├─ ActivityService.ts         # 活动有效期/进度校验与服务端发奖
   ├─ repository/               # 仓储抽象：存档/排行可切换内存/云开发/MySQL/Redis
   │  ├─ ArchiveRepository.ts    # 存档仓储接口 + 字段级合并规则
   │  ├─ MemoryArchiveRepository.ts
   │  ├─ MysqlArchiveRepository.ts  # MySQL 完整实现：连接池/事务/多表组装 upsert
   │  ├─ CloudArchiveRepository.ts  # 微信云开发骨架：云数据库集合 get/save/merge
   │  ├─ RepositoryFactory.ts    # 按配置装配仓储（memory/cloud/mysql、memory/redis）
   │  ├─ db/schema.sql           # user/hero/equip/stage 建表语句
   │  ├─ db/pool.ts              # mysql2 连接池与事务包裹
   │  ├─ db/redis.ts             # Redis 客户端单例与 key 规范
   │  ├─ RankRepository.ts       # 排行仓储接口 + 内存实现
   │  ├─ RedisRankRepository.ts  # Redis ZSET 排行：最高分/前 N/名次/信息 Hash
   │  ├─ RankRecordRepository.ts # 周期榜固化落库：ZSET→rank_record upsert + 清周期 key
   │  ├─ db/rankPeriod.ts        # 周期标识：daily=YYYYMMDD、weekly=ISO 周号
   ├─ AntiCheat.ts              # 结算反作弊：时效防重放/事件去重/编队一致性/数值合法性复核
   ├─ PayService.ts             # 付费订单/广告激励：创建/回调发货状态机 + 幂等入账
   ├─ repository/PayRepository.ts # 订单/广告奖励仓储：pay_order、ad_reward 落库与幂等
   ├─ repository/db/productCatalog.ts # 商品目录骨架：定价与发货内容
   ├─ schedule/RankScheduler.ts   # 周期榜定时结算调度（日榜/周榜触发）
   ├─ repository/db/trackEvent.ts # 埋点事件骨架：事件结构 + event_log 落库（失败不阻塞主流程）
   ├─ repository/db/remoteConfig.ts # 远程配置下发：按版本号决定是否覆盖各配置表
   ├─ repository/db/stageConfig.ts  # 关卡配置表读取（缓存 + 缺条目回退默认：奖励/星级阈值）
   ├─ platform/WxAuth.ts         # code2session 换 openid 占位
   ├─ platform/SessionToken.ts    # 会话 token：签发/解析/注销，TTL 7 天（预留换 Redis）
   ├─ config.ts                  # 环境变量配置（appid/secret/存储驱动/排行驱动）
   ├─ httpServer.ts              # 控制器装配与鉴权流程（Bearer token 优先，回退 code）
   ├─ healthcheck.ts             # 启动前环境自检：驱动合法性 + MySQL/Redis 连通性探测
   ├─ cloudFunction.ts           # 云函数 action 分发入口（20 条路由）
   ├─ index.ts                   # Express 常驻入口：自检 + JSON 解析 + action 分发 + 定时调度
   └─ api.ts                    # 控制器：仓储注入后的 20 个业务方法
server/test/                     # 离线冒烟测试（不连 MySQL/Redis/微信）
├─ smoke.test.ts                # 建档/乐观锁/抽卡保底/货币扣减/关卡配置/token 断言
└─ tsconfig.json                # 测试独立编译配置（编译到 dist-test，node 直接执行）
```

## 二、核心数据流

1. `Bootstrap` 启动 → `GameConfig.load()` 统一加载字将/敌军/关卡/装备/演武场/成就/活动配置表。
2. 进入战斗场景 → `BattleScene` 从本地存档读取出战编队，构造 `BattleManager`。
3. `BattleManager.tick(dt)` 每帧：
   - `WaveManager` 按波次配置生成 `Enemy`；
   - `Hero` 索敌并按攻速攻击，伤害走 `DamageFormula`；
   - `Enemy` 沿路径移动，到终点扣城墙血量；
   - 城墙归零判负，全波次清空且无残敌判胜。
4. 结算 `BattleResult` → 上报服务端复核发奖 → 本地存档记录星级与金币。

## 三、关键规则落点

| 玩法/数值 | 代码位置 |
|---|---|
| 攻击/生命/攻速/范围 | `Hero` 构造函数，由配置表 + 等级/星级系数计算 |
| 索敌（最靠前） | `Hero.acquireTarget` |
| 伤害公式 | `DamageFormula.calcDamage` |
| 大招士气与释放 | `Hero.morale` / `castSkill`，`BattleManager.castSkill` |
| 波次与刷怪节奏 | `WaveManager.tick` |
| 星级评价 | `BattleManager.buildResult`（对照 starCondition） |
| 城墙血量/漏怪伤害 | `BattleManager.wallHp` / `leakDamage` |
| 本地存档 | `SaveData.ts` |
| 编队上阵/下阵/合成 | `HeroService.ts` |
| 抽卡概率与保底（客户端演示） | `DrawService.ts` / `PoolConfig.ts` |
| 结算复核与服务端发奖 | `server/src/StageService.ts` |
| 服务端抽卡发奖 | `server/src/DrawService.ts` |
| 接口路由 | `server/src/api.ts` |

## 四、接入清单（TODO）

### 6.1 客户端表现与交互（骨架已就位，待编辑器绑定）
- [x] 路径配置化：`PathConfig` 支持场景节点 / 关卡表 / 示例回退。
- [x] 通用对象池：`NodePool` 复用字将/敌军/特效节点。
- [x] 战斗表现同步：`BattleView` 刷新坐标、血条、品质色，离场回收节点。
- [x] 编队/结算/签到/图鉴/活动/体力界面控制器：`*UIController.ts`。
- [x] 拖拽手势骨架：`TeamDragHandler` 按下/拖动/落点交换与上阵，落点 UITransform 判定。
- [x] 受击/死亡/大招特效与音效骨架：`EffectManager`（伤害数字/闪红/特效池）、`SoundManager`（attack/skill/hit/dead/victory/defeat/draw/reward/click）。
- [ ] 编辑器内绑定：列表项/弹窗预制体、立绘与骨骼动画、拖拽落点槽位引用、按钮事件连线。
- [ ] 接入真实立绘/骨骼动画剪辑与特效预制体（`resources/prefabs/fx_*`）、音频文件（`resources/audio/`）。

### 6.2 服务端落地（骨架已就位，待接真实存储）
- [x] 仓储抽象：`ArchiveRepository` / `RankRepository`，内存实现可替换云开发/MySQL/Redis。
- [x] 存档字段级合并：`mergeArchives` 按主键 upsert、星级取高、资源以服务端为准。
- [x] 鉴权：`WxAuth` code2session 占位；`httpServer` / `cloudFunction` 双入口分发。
- [x] 客户端 `ApiClient` 适配层：登录 code 留存、统一请求与错误处理。
- [x] 业务对接层 `RemoteService`：抽卡/装备/签到/成就/活动/排行在线先走服务端复核，成功后 `pullSync` 回写存档；离线或服务端异常回退本地 Service。
- [x] `MysqlArchiveRepository` 完整 SQL：连接池、事务 upsert、多表组装存档（schema.sql 建表）。
- [x] 英雄/装备同步改为增量 upsert：按 uid 唯一键写入 + 清理已移除项（MySQL / 云开发一致）。
- [x] `RedisRankRepository`：ZSET 最高分、ZREVRANGE 前 N、ZREVRANK 名次，信息存 Hash。
- [x] 周期榜（daily/weekly）按周期建 key，`RankRecordRepository` 把 ZSET 固化到 `rank_record`，`RankScheduler` 定时结算；all 累计榜不落周期记录。
- [x] 周期结算带指数退避重试（3 次），成功/失败写 `rank_settle` 结算日志事件。
- [x] 云开发仓储 `CloudArchiveRepository`：云数据库集合 get/save/merge，工厂 cloud 分支接入；云函数注入 `cloud.database()`。
- [x] 云数据库索引/权限集说明见 `server/CLOUD_DB_SETUP.md`。
- [ ] 配置 `STORAGE_DRIVER=mysql` 并填数据库环境变量；云开发权限集按说明在控制台落地。
- [x] 会话 token 机制：登录签发 token 下发，请求头 `Authorization: Bearer <token>` 解析 openid；未带 token 回退 code2session；默认内存 TTL 7 天，生产切 `SESSION_DRIVER=redis` 即走 `RedisSessionStore` 多实例共享（工厂 `platform/SessionStoreFactory.ts`）。
- [ ] 环境变量填入 appid/secret；微信支付 V3 验签骨架已就位（`platform/WxPayVerify.ts`），需填入商户号/APIv3Key/私钥后接入 `PayService` 回调入口；真实广告位 adUnitId 对接后填 `productCatalog`；风控阈值（`AC_MIN_TEAM_LEVEL` / `AC_CLEAR_RATE` / `AC_RANK_MAX` / `AC_REPLAY_WINDOW_MS`）可按上线数据在环境变量调优。
- [x] 埋点事件骨架：登录/结算/抽卡/领奖/排行/装备事件落 `event_log`，失败不阻塞主流程；落库后可选 webhook 转发到数仓（`repository/db/eventRelay.ts`），配 `EVENT_WEBHOOK_URL` 即启用，批量/过滤/失败隔离。
- [x] 反作弊骨架：`AntiCheat` 集中复核时效防重放、事件去重、编队一致性、数值合法性；风控阈值已接入 `serverConfig.antiCheat` 可环境变量调优；可疑事件写 `anti_cheat_warn/block` 埋点。
- [x] 付费订单/广告回调骨架：`pay_order` 状态机（created→paid→delivered）、回调幂等发货、`ad_reward` 幂等激励入账。
- [x] 付费兜底骨架：15 分钟超时关单扫描、已支付未发货对账补发（5 分钟定时，幂等）；广告位奖励由服务端配置复核。
- [x] 反作弊强度校验：编队等级/星级越界与高于存档拦截、低等级三星/满血全清可疑标记落库、排行分数上限拦截；可疑事件写 `anti_cheat_warn/block` 埋点。
- [x] 存档乐观锁：`version` 版本号每次服务端写操作 +1；同步时客户端版本过期拒绝覆盖，返回服务端最新存档并记 `archive_conflict` 埋点；MySQL `user.version` 列落库。
- [x] 埋点事件字典：`EVENT_DICTIONARY` 固化 12 类事件与负载字段；客户端 `clientTrack` 通道上报性能告警/异常，服务端校验事件类型后落库。
- [x] 存储接入自检：`healthcheck.ts` 启动前校验驱动合法性并探测 MySQL/Redis 连通性；接入清单见 `server/DEPLOY_CHECKLIST.md`。
- [x] 结算奖励/星级阈值配置化：`stageConfig.ts` 读关卡配置表（带缓存），缺条目回退默认金币/两星/三星阈值；去除示例固定值。
- [x] 离线冒烟测试：`npm test` 编译并执行 `test/smoke.test.ts`，覆盖建档、乐观锁冲突、抽卡保底、货币扣减、关卡配置回退、token 签发校验注销。
- [ ] 真实广告位 adUnitId 对接后填 `productCatalog`；上线后风控阈值按数据调优；埋点 webhook 接真实数仓 endpoint。

### 6.3 内容与平衡
- [x] 扩充字将至 12 个（4 职业 × 3 品质覆盖近战/远程/法师/辅助），敌军 9 种（含术士 + 4 章节 Boss），关卡 8 个（4 章节 × 普通关/章末 Boss），装备 21 件（3 槽位 × 4 品质）；数值按《玩法与数值设计文档》品质基准表格 10 + 职业系数表格 4 构造。
- [ ] 活动/成就/图鉴：当前骨架只给字段结构与 Service 实现，需按运营节奏扩充 activity_config / achievement_config 条目；按通关率、留存回测数值。
- [x] 图鉴全量接入配置表遍历：`GameConfig.allHeroes()` 生成条目，未解锁占位置灰；活动运营后台可配。
- [x] 配置表热更新：`GameConfig.reload` 按版本覆盖远程配置 + 变更回调；服务端 `configPull` 按版本下发；`AssetBundles` 分包按需加载预留。
- [x] 性能监控预留：`PerfMonitor` 周期采样 FPS/内存/节点计数，连续低帧与高内存告警钩子；战斗场景启停。
- [ ] 性能：首包资源分包落地（立绘/特效/音频入 bundle）、内存与帧率监控接入埋点。

## 五、运行说明

### 5.1 客户端（Cocos Creator）
1. 用 Cocos Creator 3.8 新建项目，将 `assets` 下内容拷入对应目录。
2. 场景：`Bootstrap` 挂启动场景；`BattleScene` 挂战斗场景，绑定 heroLayer / enemyLayer。
3. 构建发布选择微信小游戏；`SaveData.ts` 已对 `wx.getStorageSync` 与浏览器 localStorage 做兼容。

### 5.2 服务端
```bash
cd server
npm install

# 离线冒烟测试（memory 驱动，不连 MySQL/Redis/微信）
npm test

# 类型检查
npm run typecheck

# 常驻启动（默认 memory 驱动）
npm start
```

### 5.3 本地 MySQL + Redis 环境（Docker Compose）
```bash
cd server

# 启动（schema.sql 会在 MySQL 首次启动时自动建表）
docker compose up -d

# 复制环境变量（本地默认 memory 驱动；切 mysql/redis 修改对应项）
copy .env.example .env
# 编辑 .env：STORAGE_DRIVER=mysql  RANK_DRIVER=redis  SESSION_DRIVER=redis

# 启动服务
npm start
```

### 5.4 Node 版本要求
当前机器默认 Node 版本较低，请先升级到 **Node.js ≥ 18**（推荐 20 LTS）：
- 官网：https://nodejs.org/
- 或用 nvm-windows 管理多版本：https://github.com/coreybutler/nvm-windows

### 5.5 环境变量速查（server/.env.example）

| 变量 | 默认 | 说明 |
|------|------|------|
| `STORAGE_DRIVER` | memory | memory / cloud / mysql |
| `RANK_DRIVER` | memory | memory / redis |
| `SESSION_DRIVER` | memory | memory / redis（生产必切） |
| `DB_HOST/PORT/USER/PASSWORD/DB_NAME` | — | MySQL 连接（docker 默认密码 `zijiang`） |
| `REDIS_URL` | — | Redis 连接串 |
| `WX_APPID / WX_SECRET` | — | 微信开放平台 |
| `AC_*` 风控阈值 | 文档默认 | AntiCheat 可按数据调优 |
| `EVENT_WEBHOOK_URL` | — | 配了就数仓转发，不配空转 |
