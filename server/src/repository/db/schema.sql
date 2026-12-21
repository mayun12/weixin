-- 《字将守城》存档表结构（MySQL 8.0，utf8mb4）
-- 与《数据库表结构与存档字段设计》对齐；仓储实现见 MysqlArchiveRepository.ts

CREATE TABLE IF NOT EXISTS `user` (
  `openid`      VARCHAR(64)  NOT NULL COMMENT '微信 openid，主键',
  `nickname`    VARCHAR(64)  NOT NULL DEFAULT '',
  `avatar`      VARCHAR(255) NOT NULL DEFAULT '',
  `level`       INT          NOT NULL DEFAULT 1,
  `rank`        VARCHAR(16)  NOT NULL DEFAULT 'wu_zhang',
  `rank_exp`    INT          NOT NULL DEFAULT 0,
  `gold`        BIGINT       NOT NULL DEFAULT 0,
  `stamina`     INT          NOT NULL DEFAULT 30,
  `stamina_ts`  BIGINT       NOT NULL DEFAULT 0,
  `soul`        INT          NOT NULL DEFAULT 0,
  `team`        JSON         NULL COMMENT '出战 heroUid 列表',
  `draw_pity`   JSON         NULL COMMENT '抽卡保底 {epic,legend}',
  `sign_in`     JSON         NULL COMMENT '签到状态 {lastDate,consecutive}',
  `activities`  JSON         NULL COMMENT '活动进度 {id:{progress,claimed}}',
  `claimed_ach` JSON         NULL COMMENT '已领成就 {achId:1}',
  `best_endless_wave` INT    NOT NULL DEFAULT 0,
  `version`     INT          NOT NULL DEFAULT 1 COMMENT '存档版本号（乐观锁，写操作 +1）',
  `created_at`  BIGINT       NOT NULL,
  `updated_at`  BIGINT       NOT NULL,
  PRIMARY KEY (`openid`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

CREATE TABLE IF NOT EXISTS `user_hero` (
  `id`         BIGINT       NOT NULL AUTO_INCREMENT,
  `openid`     VARCHAR(64)  NOT NULL,
  `hero_uid`   VARCHAR(40)  NOT NULL,
  `hero_id`    VARCHAR(32)  NOT NULL,
  `star`       TINYINT      NOT NULL DEFAULT 1,
  `level`      INT          NOT NULL DEFAULT 1,
  `frag`       INT          NOT NULL DEFAULT 0,
  `skill_lv`   TINYINT      NOT NULL DEFAULT 1,
  `equipped`   JSON         NULL COMMENT '装备槽 {weapon,armor,accessory}',
  `power`      INT          NOT NULL DEFAULT 0,
  `locked`     TINYINT      NOT NULL DEFAULT 0,
  `updated_at` BIGINT       NOT NULL,
  PRIMARY KEY (`id`),
  UNIQUE KEY `uk_hero_uid` (`hero_uid`),
  KEY `idx_openid` (`openid`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

CREATE TABLE IF NOT EXISTS `user_equip` (
  `id`         BIGINT       NOT NULL AUTO_INCREMENT,
  `openid`     VARCHAR(64)  NOT NULL,
  `equip_uid`  VARCHAR(40)  NOT NULL,
  `equip_id`   VARCHAR(32)  NOT NULL,
  `slot`       VARCHAR(16)  NOT NULL,
  `quality`    VARCHAR(8)   NOT NULL,
  `level`      INT          NOT NULL DEFAULT 1,
  `attrs`      JSON         NULL COMMENT '词条 [{attr,value}]',
  `bound_hero` VARCHAR(40)  NULL,
  `updated_at` BIGINT       NOT NULL,
  PRIMARY KEY (`id`),
  UNIQUE KEY `uk_equip_uid` (`equip_uid`),
  KEY `idx_openid` (`openid`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

CREATE TABLE IF NOT EXISTS `user_stage` (
  `id`           BIGINT      NOT NULL AUTO_INCREMENT,
  `openid`       VARCHAR(64) NOT NULL,
  `stage_id`     VARCHAR(32) NOT NULL,
  `stars`        TINYINT     NOT NULL DEFAULT 0,
  `best_hp_rate` TINYINT    NOT NULL DEFAULT 0,
  `cleared`      TINYINT     NOT NULL DEFAULT 0,
  `cleared_at`   BIGINT      NULL,
  `attempts`     INT         NOT NULL DEFAULT 0,
  `reward_claimed` JSON      NULL,
  PRIMARY KEY (`id`),
  UNIQUE KEY `uk_open_stage` (`openid`,`stage_id`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

-- 周期榜结算记录：Redis ZSET 在周期结束时固化落库，供历史榜单/领奖回查。
-- period 取值 daily/weekly/all；period_key 为周期标识（日 YYYYMMDD、周 YYYYWW）。
CREATE TABLE IF NOT EXISTS `rank_record` (
  `id`         BIGINT       NOT NULL AUTO_INCREMENT,
  `board`      VARCHAR(32)  NOT NULL COMMENT '榜单类型 power/stage/endless',
  `period`     VARCHAR(8)   NOT NULL DEFAULT 'all',
  `period_key` VARCHAR(16)  NOT NULL COMMENT '周期标识 daily=YYYYMMDD, weekly=YYYYWW',
  `openid`     VARCHAR(64)  NOT NULL,
  `nickname`   VARCHAR(64)  NOT NULL DEFAULT '',
  `score`      BIGINT       NOT NULL DEFAULT 0,
  `rank_no`    INT          NOT NULL DEFAULT 0,
  `ext`        JSON         NULL,
  `settled_at` BIGINT       NOT NULL,
  PRIMARY KEY (`id`),
  UNIQUE KEY `uk_board_period_open` (`board`,`period`,`period_key`,`openid`),
  KEY `idx_board_period` (`board`,`period`,`period_key`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

-- 付费订单：下单→支付回调→发货状态机；回调验签通过后幂等发货，防重复到账。
CREATE TABLE IF NOT EXISTS `pay_order` (
  `id`          BIGINT       NOT NULL AUTO_INCREMENT,
  `order_no`    VARCHAR(40)  NOT NULL COMMENT '业务订单号',
  `openid`      VARCHAR(64)  NOT NULL,
  `product_id`  VARCHAR(32)  NOT NULL COMMENT '商品/礼包 id',
  `amount`      INT          NOT NULL COMMENT '支付金额（分）',
  `currency`    VARCHAR(16)  NOT NULL COMMENT '发放货币 gold/soul/stamina',
  `reward`      JSON         NULL COMMENT '发货内容 {currency,amount,extra}',
  `status`      VARCHAR(16)  NOT NULL DEFAULT 'created' COMMENT 'created/paid/delivered/closed/failed',
  `wx_order_no` VARCHAR(64)  NULL COMMENT '微信支付单号',
  `paid_at`     BIGINT       NULL,
  `delivered_at` BIGINT      NULL,
  `created_at`  BIGINT       NOT NULL,
  `updated_at`  BIGINT       NOT NULL,
  PRIMARY KEY (`id`),
  UNIQUE KEY `uk_order_no` (`order_no`),
  KEY `idx_openid` (`openid`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

-- 广告激励发放：看完广告发奖励；按激励位 + 玩家 + 幂等键防重复到账。
CREATE TABLE IF NOT EXISTS `ad_reward` (
  `id`         BIGINT       NOT NULL AUTO_INCREMENT,
  `openid`     VARCHAR(64)  NOT NULL,
  `ad_unit`    VARCHAR(32)  NOT NULL COMMENT '激励位，如 stamina_refill / revive',
  `reward`     JSON         NULL,
  `idem_key`   VARCHAR(64)  NOT NULL COMMENT '幂等键（广告回调 transactionId/展示 id）',
  `granted_at` BIGINT       NOT NULL,
  PRIMARY KEY (`id`),
  UNIQUE KEY `uk_idem` (`openid`,`ad_unit`,`idem_key`),
  KEY `idx_openid` (`openid`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

-- 埋点事件日志：登录/结算/抽卡/领奖/排行/装备等关键事件，供留存与平衡分析。
CREATE TABLE IF NOT EXISTS `event_log` (
  `id`      BIGINT       NOT NULL AUTO_INCREMENT,
  `event`   VARCHAR(24)  NOT NULL COMMENT '事件类型 login/battle_settle/draw/reward_claim/rank_submit/equip_op',
  `openid`  VARCHAR(64)  NOT NULL,
  `payload` JSON         NULL COMMENT '事件负载，按事件类型约定',
  `ts`      BIGINT       NOT NULL,
  PRIMARY KEY (`id`),
  KEY `idx_openid` (`openid`),
  KEY `idx_event_ts` (`event`,`ts`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;
