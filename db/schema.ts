import { ThemeStyles } from "@/types/theme";
import {
  pgTable,
  json,
  timestamp,
  boolean,
  text,
  integer,
  primaryKey,
  index,
  uniqueIndex,
} from "drizzle-orm/pg-core";

export const user = pgTable("user", {
  id: text("id").primaryKey(),
  name: text("name").notNull(),
  email: text("email").notNull().unique(),
  emailVerified: boolean("email_verified").notNull(),
  image: text("image"),
  createdAt: timestamp("created_at").notNull(),
  updatedAt: timestamp("updated_at").notNull(),
});

export const session = pgTable("session", {
  id: text("id").primaryKey(),
  expiresAt: timestamp("expires_at").notNull(),
  token: text("token").notNull().unique(),
  createdAt: timestamp("created_at").notNull(),
  updatedAt: timestamp("updated_at").notNull(),
  ipAddress: text("ip_address"),
  userAgent: text("user_agent"),
  userId: text("user_id")
    .notNull()
    .references(() => user.id, { onDelete: "cascade" }),
});

export const account = pgTable("account", {
  id: text("id").primaryKey(),
  accountId: text("account_id").notNull(),
  providerId: text("provider_id").notNull(),
  userId: text("user_id")
    .notNull()
    .references(() => user.id, { onDelete: "cascade" }),
  accessToken: text("access_token"),
  refreshToken: text("refresh_token"),
  idToken: text("id_token"),
  accessTokenExpiresAt: timestamp("access_token_expires_at"),
  refreshTokenExpiresAt: timestamp("refresh_token_expires_at"),
  scope: text("scope"),
  password: text("password"),
  createdAt: timestamp("created_at").notNull(),
  updatedAt: timestamp("updated_at").notNull(),
});

export const verification = pgTable("verification", {
  id: text("id").primaryKey(),
  identifier: text("identifier").notNull(),
  value: text("value").notNull(),
  expiresAt: timestamp("expires_at").notNull(),
  createdAt: timestamp("created_at"),
  updatedAt: timestamp("updated_at"),
});

export const theme = pgTable(
  "theme",
  {
    id: text("id").primaryKey(),
    userId: text("user_id")
      .notNull()
      .references(() => user.id, { onDelete: "cascade" }),
    name: text("name").notNull(),
    styles: json("styles").$type<ThemeStyles>().notNull(),
    createdAt: timestamp("created_at").notNull(),
    updatedAt: timestamp("updated_at").notNull(),
  },
  (table) => [index("theme_user_idx").on(table.userId)]
);

/**
 * 主题版本快照（2026-11-26，P1 切片）。
 *
 * 每次保存/回滚都写一条整份 styles，保留最近 N 版（策略在 actions 层）。
 * 与 theme 分表存放：历史不该让主表每次查询都背着；styles 是整份 JSON，
 * 回滚就是「把某一版写回去」，不必做字段级 diff。
 */
export const themeVersion = pgTable(
  "theme_version",
  {
    id: text("id").primaryKey(),
    themeId: text("theme_id")
      .notNull()
      .references(() => theme.id, { onDelete: "cascade" }),
    version: integer("version").notNull(),
    name: text("name").notNull(),
    styles: json("styles").$type<ThemeStyles>().notNull(),
    createdAt: timestamp("created_at").notNull(),
  },
  (table) => [
    // 必须唯一：recordThemeVersion 是「读 max + 1 再插」，
    // 普通索引下并发保存会写进两条同号版本，回滚按 version 取就会随机命中
    uniqueIndex("theme_version_theme_idx").on(table.themeId, table.version),
  ]
);

export const aiUsage = pgTable(
  "ai_usage",
  {
    id: text("id").primaryKey(),
    userId: text("user_id")
      .notNull()
      .references(() => user.id, { onDelete: "cascade" }),
    modelId: text("model_id").notNull(),
    promptTokens: text("prompt_tokens").notNull().default("0"),
    completionTokens: text("completion_tokens").notNull().default("0"),
    daysSinceEpoch: text("days_since_epoch").notNull(),
    createdAt: timestamp("created_at").notNull(),
    /**
     * 这一行用量归属哪一档：free（占用免费额度）/ pro（订阅期，不占免费额度）。
     * 免费额度计数器是 user.ai_requests_used，只在 free 档递增；
     * 否则 Pro 期间的用量会把用户降级后的免费额度提前吃光。
     */
    tier: text("tier").notNull().default("free"),
    /**
     * 这次调用属于哪个 AI 功能（AiFeature）。退款时用它把额度还回
     * ai_feature_quota 的对应行，统计时也能按功能拆开看成本。
     */
    feature: text("feature"),
  },
  (table) => [
    index("ai_usage_user_idx").on(table.userId),
    index("ai_usage_feature_idx").on(table.userId, table.feature),
    // R-08：过期清理按 createdAt 滚动删除，没有索引就是全表扫
    index("ai_usage_created_at_idx").on(table.createdAt),
  ]
);

/**
 * 按功能分档的免费额度占用。
 *
 * 为什么不能继续只用 user.ai_requests_used：
 * 那是**一个**计数器，所有 AI 功能共用。按功能分档必须能分别回答
 * 「这个人用了几次生成」和「用了几次润色」——一个总计数器回答不了。
 *
 * 复合主键 (user_id, feature) 让「占用」可以写成一条原子的
 * INSERT ... ON CONFLICT DO UPDATE ... WHERE used < quota，
 * 由数据库行锁串行化同一用户同一功能的并发请求。
 */
export const aiFeatureQuota = pgTable(
  "ai_feature_quota",
  {
    userId: text("user_id")
      .notNull()
      .references(() => user.id, { onDelete: "cascade" }),
    /** AiFeature 的字符串值。用 text 而不是枚举，加功能不必改表。 */
    feature: text("feature").notNull(),
    /** 已占用的免费次数。 */
    used: integer("used").notNull().default(0),
    updatedAt: timestamp("updated_at").notNull(),
  },
  (table) => [
    primaryKey({ columns: [table.userId, table.feature] }),
    index("ai_feature_quota_user_idx").on(table.userId),
  ]
);

export const subscription = pgTable(
  "subscription",
  {
    id: text("id").primaryKey(),
    createdAt: timestamp("createdAt").notNull(),
    modifiedAt: timestamp("modifiedAt"),
    // 以下字段来自 Polar 的订阅模型。支付通道已移除（见 ADR-0001），
    // 微信/支付宝与手动开通都不产出这些值，因此一律可空——
    // 保留列是为了不丢历史数据，不再是必填契约。
    amount: integer("amount"),
    currency: text("currency"),
    recurringInterval: text("recurringInterval"),
    status: text("status").notNull(),
    currentPeriodStart: timestamp("currentPeriodStart").notNull(),
    currentPeriodEnd: timestamp("currentPeriodEnd").notNull(),
    cancelAtPeriodEnd: boolean("cancelAtPeriodEnd").notNull().default(false),
    canceledAt: timestamp("canceledAt"),
    startedAt: timestamp("startedAt").notNull(),
    endsAt: timestamp("endsAt"),
    endedAt: timestamp("endedAt"),
    customerId: text("customerId"),
    productId: text("productId"),
    discountId: text("discountId"),
    checkoutId: text("checkoutId"),
    customerCancellationReason: text("customerCancellationReason"),
    customerCancellationComment: text("customerCancellationComment"),
    metadata: text("metadata"), // JSON string
    customFieldData: text("customFieldData"), // JSON string
    userId: text("userId").references(() => user.id),
    /**
     * 开通来源：manual（管理员手动开通）/ wechat / alipay / polar。
     * 与支付服务商解耦——权益判定不关心来源，只看 status 与到期时间。
     */
    source: text("source").notNull().default("manual"),
    /** 权益档位。目前只有 pro；留出扩展位以免将来改表。 */
    plan: text("plan").notNull().default("pro"),
    /** 手动开通时的操作者标识，便于事后审计。 */
    grantedBy: text("granted_by"),
    /** 备注：订单号、微信/支付宝流水号、开通原因等。 */
    note: text("note"),
  },
  (table) => [index("subscription_user_idx").on(table.userId)]
);

/**
 * 支付宝时长包订单。
 *
 * `id` 就是商户订单号 out_trade_no；金额只由服务端价格表写入，
 * 回调侧按 `tradeNo` 唯一约束保证一笔支付宝交易只能被一行订单认领。
 */
export const paymentOrder = pgTable(
  "payment_order",
  {
    id: text("id").primaryKey(),
    /**
     * 下单用户；user 删除后置空（onDelete: set null）。
     *
     * 支付订单必须保留金额、交易号与状态——删号后回调仍要能认领并对账，
     * 不能跟着用户一起物理删除（见 actions/account.ts 的删号流程）。
     */
    userId: text("userId").references(() => user.id, { onDelete: "set null" }),
    provider: text("provider").notNull().default("alipay"),
    plan: text("plan").notNull().default("pro"),
    days: integer("days").notNull(),
    amountCents: integer("amountCents").notNull(),
    /** created | paid | closed | failed | refunded */
    status: text("status").notNull().default("created"),
    /** 支付宝交易号；同一笔交易只能对应一行订单。 */
    tradeNo: text("tradeNo").unique(),
    paidAt: timestamp("paidAt"),
    /** 订单未支付的有效期，过期后应关单。 */
    expiresAt: timestamp("expiresAt").notNull(),
    /** 验签通过的原始通知，JSON 字符串，用于审计与对账。 */
    rawNotify: text("rawNotify"),
    /** 实际退给用户的金额（分）。退款按未使用天数比例计算，见 lib/refund-policy.ts。 */
    refundCents: integer("refundCents"),
    /** 支付宝退款请求号。部分退款必须唯一，用于防止重复退款。 */
    refundOutRequestNo: text("refundOutRequestNo"),
    /**
     * 预占退款时的报价快照。
     *
     * 退款是「预占 → 问网关 → 落库」，网关超时后可能隔几天才恢复。
     * 如果恢复时按当天重算，超过 7 天窗口会把未使用天数算成 0，
     * 后续订阅就不会被前移——用户白拿被退订单的天数。
     * 因此报价在预占那一刻落库，恢复以快照为准。
     */
    refundRemainingDays: integer("refundRemainingDays"),
    refundUsedDays: integer("refundUsedDays"),
    refundQuotedAt: timestamp("refundQuotedAt"),
    refundedAt: timestamp("refundedAt"),
    createdAt: timestamp("createdAt").notNull(),
    updatedAt: timestamp("updatedAt").notNull(),
  },
  (table) => [
    index("payment_order_user_idx").on(table.userId),
    index("payment_order_status_idx").on(table.status),
  ]
);

/**
 * 即刻收（NowPay）直连模式：购买入口请求流水。
 *
 * `id` 是 purchase.create 的 out_request_no，不是支付宝交易号。请求号在调用前
 * 落库，超时重试沿用原值与原参数（sku、callback_url 必须一致）。
 * 用户删除后置空 userId、保留 buyerId 与流水，便于对账。
 */
export const nowpayPurchase = pgTable(
  "nowpay_purchase",
  {
    id: text("id").primaryKey(),
    userId: text("userId").references(() => user.id, { onDelete: "set null" }),
    /** 调接口时的 external_buyer_id 快照。 */
    buyerId: text("buyerId").notNull(),
    productId: text("productId").notNull(),
    skuId: text("skuId"),
    /** created | ready | failed | unknown */
    status: text("status").notNull().default("created"),
    purchaseUrl: text("purchaseUrl"),
    purchaseQrCode: text("purchaseQrCode"),
    expireAt: timestamp("expireAt"),
    callbackUrl: text("callbackUrl"),
    lastErrorCode: text("lastErrorCode"),
    createdAt: timestamp("createdAt").notNull(),
    updatedAt: timestamp("updatedAt").notNull(),
  },
  (table) => [
    index("nowpay_purchase_user_idx").on(table.userId),
    index("nowpay_purchase_status_idx").on(table.status),
  ]
);

/**
 * 即刻收积分核销流水。
 *
 * `id` 是 quota.verify / quota.refresh 的 out_request_no。一次 AI 调用对应一行：
 * 先写 pending，再核销；只有拿回 `SUCCEEDED` 才记 succeeded 并写 ai_usage。
 * 超时或 PROCESSING 保留 pending，后续只用原请求号 refresh，绝不换号重扣。
 * `compensatedAt` 非空表示「钱已扣、服务失败，已按同功能一次免费额度补偿」。
 */
export const nowpayConsumption = pgTable(
  "nowpay_consumption",
  {
    id: text("id").primaryKey(),
    userId: text("userId").references(() => user.id, { onDelete: "set null" }),
    /** 调接口时的 external_buyer_id 快照；用户删号后仍可用它复查原核销。 */
    buyerId: text("buyerId").notNull(),
    productId: text("productId").notNull(),
    feature: text("feature").notNull(),
    modelId: text("modelId").notNull(),
    amount: integer("amount").notNull(),
    reason: text("reason").notNull(),
    /** pending（含待确认）| succeeded | failed */
    status: text("status").notNull().default("pending"),
    consumed: integer("consumed"),
    remainingAfter: integer("remainingAfter"),
    lastErrorCode: text("lastErrorCode"),
    attempts: integer("attempts").notNull().default(0),
    /** 核销成功后写入的 ai_usage 行，供补偿与对账定位。 */
    aiUsageId: text("aiUsageId"),
    compensatedAt: timestamp("compensatedAt"),
    confirmedAt: timestamp("confirmedAt"),
    createdAt: timestamp("createdAt").notNull(),
    updatedAt: timestamp("updatedAt").notNull(),
  },
  (table) => [
    index("nowpay_consumption_user_idx").on(table.userId, table.status),
    index("nowpay_consumption_created_idx").on(table.createdAt),
  ]
);

/** 签名有效但处理失败的 webhook；只死信已验证事件，避免公开端点被用来灌库。 */
export const webhookDeadLetter = pgTable("webhook_dead_letter", {
  id: text("id").primaryKey(),
  eventId: text("event_id").unique(),
  eventType: text("event_type").notNull(),
  payload: json("payload").$type<unknown>().notNull(),
  error: text("error").notNull(),
  status: text("status").notNull().default("pending"),
  attempts: integer("attempts").notNull().default(1),
  createdAt: timestamp("created_at").notNull(),
  updatedAt: timestamp("updated_at").notNull(),
  replayedAt: timestamp("replayed_at"),
});

// OAuth 2.0 tables

export const oauthApp = pgTable("oauth_app", {
  id: text("id").primaryKey(),
  name: text("name").notNull(),
  description: text("description"),
  clientId: text("client_id").notNull().unique(),
  clientSecretHash: text("client_secret_hash").notNull(),
  redirectUris: json("redirect_uris").$type<string[]>().notNull(),
  scopes: json("scopes").$type<string[]>().notNull(),
  isActive: boolean("is_active").notNull().default(true),
  createdAt: timestamp("created_at").notNull(),
  updatedAt: timestamp("updated_at").notNull(),
});

export const oauthAuthorizationCode = pgTable(
  "oauth_authorization_code",
  {
    id: text("id").primaryKey(),
    /**
     * 只存授权码的 SHA-256 指纹，与 access/refresh token 的安全基线一致。
     * 列名保持 code（历史命名），内容已是哈希，不再存明文。
     */
    codeHash: text("code").notNull().unique(),
    appId: text("app_id")
      .notNull()
      .references(() => oauthApp.id, { onDelete: "cascade" }),
    userId: text("user_id")
      .notNull()
      .references(() => user.id, { onDelete: "cascade" }),
    scopes: json("scopes").$type<string[]>().notNull(),
    redirectUri: text("redirect_uri").notNull(),
    codeChallenge: text("code_challenge"),
    codeChallengeMethod: text("code_challenge_method"),
    expiresAt: timestamp("expires_at").notNull(),
    usedAt: timestamp("used_at"),
    createdAt: timestamp("created_at").notNull(),
  },
  // R-08：过期授权码按 expiresAt 清理，没有索引就是全表扫
  (table) => [index("oauth_authorization_code_expires_at_idx").on(table.expiresAt)]
);

export const oauthToken = pgTable(
  "oauth_token",
  {
    id: text("id").primaryKey(),
    accessTokenHash: text("access_token_hash").notNull().unique(),
    refreshTokenHash: text("refresh_token_hash").unique(),
    appId: text("app_id")
      .notNull()
      .references(() => oauthApp.id, { onDelete: "cascade" }),
    userId: text("user_id")
      .notNull()
      .references(() => user.id, { onDelete: "cascade" }),
    scopes: json("scopes").$type<string[]>().notNull(),
    accessTokenExpiresAt: timestamp("access_token_expires_at").notNull(),
    refreshTokenExpiresAt: timestamp("refresh_token_expires_at"),
    revokedAt: timestamp("revoked_at"),
    createdAt: timestamp("created_at").notNull(),
    updatedAt: timestamp("updated_at").notNull(),
  },
  (table) => [
    // R-08：过期令牌按 accessTokenExpiresAt 清理
    index("oauth_token_expires_at_idx").on(table.accessTokenExpiresAt),
  ]
);

// Community themes

export const communityTheme = pgTable(
  "community_theme",
  {
    id: text("id").primaryKey(),
    themeId: text("theme_id")
      .notNull()
      .unique()
      .references(() => theme.id, { onDelete: "cascade" }),
    userId: text("user_id")
      .notNull()
      .references(() => user.id, { onDelete: "cascade" }),
    publishedAt: timestamp("published_at").notNull(),
    likeCount: integer("like_count").notNull().default(0),
    /**
     * 社区主题的来源与许可（社区溯源，方案见 docs/plans/社区主题许可与来源-实施方案-20261204.md）。
     *
     * 三列均可空：历史行读侧按 `unknown` 展示，下次编辑时补；不参与任何权限/额度判定，
     * 只作为「这套从哪来、能不能再分发」的取证线索。内置预设那条线在 data/preset-licenses.json。
     */
    sourceUrl: text("source_url"),
    license: text("license"),
    attribution: text("attribution"),
  },
  (table) => [
    index("community_theme_published_at_idx").on(table.publishedAt),
    index("community_theme_like_count_idx").on(table.likeCount),
    index("community_theme_user_idx").on(table.userId),
  ]
);

/**
 * 长期访问令牌（PAT）：只存 SHA-256 哈希，明文只在创建时返回一次。
 * 入库的目的就是「可逐个吊销」——签名式令牌做不到这一点。
 */
export const themeAccessToken = pgTable(
  "theme_access_token",
  {
    id: text("id").primaryKey(),
    userId: text("user_id")
      .notNull()
      .references(() => user.id, { onDelete: "cascade" }),
    tokenHash: text("token_hash").notNull().unique(),
    label: text("label"),
    /**
     * 这条令牌能做什么：read（读私有主题）/ ai（作为 AI 身份消耗额度）。
     * 逗号分隔。短时链接令牌不在库里，scope 直接写在签名载荷里。
     */
    scope: text("scope").notNull().default("read,ai"),
    createdAt: timestamp("created_at").notNull(),
    lastUsedAt: timestamp("last_used_at"),
    /** 到期时间；null 只可能是迁移前的历史行（迁移已回填 createdAt + 90 天）。 */
    expiresAt: timestamp("expires_at"),
    revokedAt: timestamp("revoked_at"),
  },
  (table) => [index("theme_access_token_user_idx").on(table.userId)]
);

export const communityThemeTag = pgTable(
  "community_theme_tag",
  {
    communityThemeId: text("community_theme_id")
      .notNull()
      .references(() => communityTheme.id, { onDelete: "cascade" }),
    tag: text("tag").notNull(),
  },
  (table) => [
    primaryKey({ columns: [table.communityThemeId, table.tag] }),
    index("community_theme_tag_tag_idx").on(table.tag),
  ]
);

export const themeLike = pgTable(
  "theme_like",
  {
    userId: text("user_id")
      .notNull()
      .references(() => user.id, { onDelete: "cascade" }),
    themeId: text("theme_id")
      .notNull()
      .references(() => communityTheme.id, { onDelete: "cascade" }),
    createdAt: timestamp("created_at").notNull(),
  },
  (table) => [primaryKey({ columns: [table.userId, table.themeId] })]
);
