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
  // AI 累计请求计数：占用额度时更新本行，借行锁串行化同一用户的并发请求。
  aiRequestsUsed: integer("ai_requests_used").notNull().default(0),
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
  },
  (table) => [index("ai_usage_user_idx").on(table.userId)]
);

export const subscription = pgTable(
  "subscription",
  {
    id: text("id").primaryKey(),
    createdAt: timestamp("createdAt").notNull(),
    modifiedAt: timestamp("modifiedAt"),
    amount: integer("amount").notNull(),
    currency: text("currency").notNull(),
    recurringInterval: text("recurringInterval").notNull(),
    status: text("status").notNull(),
    currentPeriodStart: timestamp("currentPeriodStart").notNull(),
    currentPeriodEnd: timestamp("currentPeriodEnd").notNull(),
    cancelAtPeriodEnd: boolean("cancelAtPeriodEnd").notNull().default(false),
    canceledAt: timestamp("canceledAt"),
    startedAt: timestamp("startedAt").notNull(),
    endsAt: timestamp("endsAt"),
    endedAt: timestamp("endedAt"),
    customerId: text("customerId").notNull(),
    productId: text("productId").notNull(),
    discountId: text("discountId"),
    checkoutId: text("checkoutId").notNull(),
    customerCancellationReason: text("customerCancellationReason"),
    customerCancellationComment: text("customerCancellationComment"),
    metadata: text("metadata"), // JSON string
    customFieldData: text("customFieldData"), // JSON string
    userId: text("userId").references(() => user.id),
  },
  (table) => [index("subscription_user_idx").on(table.userId)]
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

export const oauthAuthorizationCode = pgTable("oauth_authorization_code", {
  id: text("id").primaryKey(),
  code: text("code").notNull().unique(),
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
});

export const oauthToken = pgTable("oauth_token", {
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
});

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
    createdAt: timestamp("created_at").notNull(),
    lastUsedAt: timestamp("last_used_at"),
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
