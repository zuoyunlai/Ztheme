import { resetDbForTests } from "../db";
import assert from "node:assert/strict";
import { createRequire } from "node:module";
import test from "node:test";

import { PGlite } from "@electric-sql/pglite";
import { drizzle } from "drizzle-orm/pglite";
import { migrate } from "drizzle-orm/pglite/migrator";
import { NextRequest } from "next/server";

import { defaultThemeState } from "../config/theme";
import { aiFeatureQuota, theme, user } from "../db/schema";

/**
 * AI 端点的统一守卫（R-02 / R-06）：
 * - 无凭证 401；
 * - 只读短链（scope=read）放进 Authorization 不能当 AI 身份（401）；
 * - ai scope 通过身份关后，坏输入在调用模型前被 400 挡下；
 * - 免费额度耗尽 402；他人主题 404。
 */

const SECRET = "ai-endpoints-guard-secret-with-enough-length";

// AI 路由经由 providers 导入 server-only；测试运行器没有 Next 的 RSC 条件，
// 这里把标记包替换成空模块（只影响本进程）。
const testRequire = createRequire(import.meta.url);
const serverOnlyPath = testRequire.resolve("server-only");
(testRequire.cache as Record<string, unknown>)[serverOnlyPath] = {
  id: serverOnlyPath,
  filename: serverOnlyPath,
  loaded: true,
  exports: {},
};
const ENDPOINT_URL = "http://localhost/api/ai/test";

type AiPost = (req: NextRequest) => Promise<Response>;

test("AI 入口：身份、scope、输入校验与额度", async (t) => {
  const client = new PGlite();
  const database = drizzle({ client });
  await migrate(database, { migrationsFolder: "drizzle" });
  resetDbForTests(database);

  const savedSecret = process.env.AUTH_SECRET;
  process.env.AUTH_SECRET = SECRET;
  // 开发态跳过用户/IP 限流：IP 维度依赖 next/headers，单测没有请求作用域
  const env = process.env as Record<string, string | undefined>;
  const savedNodeEnv = env.NODE_ENV;
  env.NODE_ENV = "development";

  t.after(async () => {
    if (savedSecret === undefined) delete process.env.AUTH_SECRET;
    else process.env.AUTH_SECRET = savedSecret;
    if (savedNodeEnv === undefined) delete env.NODE_ENV;
    else env.NODE_ENV = savedNodeEnv;
    resetDbForTests(null);
    await client.close();
  });

  const { createThemeAccessToken } = await import("../lib/theme-access-token");
  const endpoints: Array<{ name: string; post: AiPost; invalidBody: string }> = [
    {
      name: "derive-brand",
      post: (await import("../app/api/ai/derive-brand/route")).POST,
      invalidBody: "{}",
    },
    {
      name: "audit/explain",
      post: (await import("../app/api/audit/explain/route")).POST,
      invalidBody: "{}",
    },
    {
      name: "community/suggest-tags",
      post: (await import("../app/api/community/suggest-tags/route")).POST,
      invalidBody: "{}",
    },
    {
      name: "enhance-prompt",
      post: (await import("../app/api/enhance-prompt/route")).POST,
      invalidBody: "{}",
    },
    {
      name: "generate-theme",
      post: (await import("../app/api/generate-theme/route")).POST,
      invalidBody: "{}",
    },
    {
      name: "theme/extract",
      post: (await import("../app/api/theme/extract/route")).POST,
      invalidBody: "{}",
    },
  ];

  const call = (post: AiPost, body: string, token?: string) =>
    post(
      new NextRequest(ENDPOINT_URL, {
        method: "POST",
        headers: {
          "content-type": "application/json",
          ...(token ? { authorization: `Bearer ${token}` } : {}),
        },
        body,
      })
    );

  const errorOf = async (response: Response, label: string) => {
    const body = (await response.json()) as { code?: string; message?: string };
    assert.ok(body.code, `${label}：错误体应带 code`);
    return body;
  };

  const readToken = createThemeAccessToken("ai-user", { scope: "read" });
  const aiToken = createThemeAccessToken("ai-user", { scope: "ai" });

  for (const endpoint of endpoints) {
    // 1. 无凭证：模型调用之前就 401
    const anonymous = await call(endpoint.post, "{}");
    assert.equal(anonymous.status, 401, `${endpoint.name}：匿名必须 401`);
    assert.equal((await errorOf(anonymous, endpoint.name)).code, "UNAUTHORIZED");

    // 2. 只读短链不能当 AI 身份
    const readOnly = await call(endpoint.post, "{}", readToken.token);
    assert.equal(readOnly.status, 401, `${endpoint.name}：read scope 必须 401`);
    assert.equal((await errorOf(readOnly, endpoint.name)).code, "UNAUTHORIZED");

    // 3. ai scope 通过身份关，坏输入在调模型前 400
    const invalid = await call(endpoint.post, endpoint.invalidBody, aiToken.token);
    assert.equal(invalid.status, 400, `${endpoint.name}：坏输入必须 400`);
    assert.equal((await errorOf(invalid, endpoint.name)).code, "VALIDATION_ERROR");
  }

  // 4. derive-brand 的 16KB 体积上限
  const oversizedBody = JSON.stringify({ goal: "a".repeat(20 * 1024) });
  const oversized = await call(endpoints[0]!.post, oversizedBody, aiToken.token);
  assert.equal(oversized.status, 400);
  assert.equal(((await oversized.json()) as { message?: string }).message, "请求体过大");

  // 5. suggest-tags：别人的主题 404，不进入模型调用
  const now = new Date();
  await database.insert(user).values({
    id: "tag-owner",
    name: "主题作者",
    email: "tag-owner@example.com",
    emailVerified: false,
    createdAt: now,
    updatedAt: now,
  });
  await database.insert(theme).values({
    id: "foreign-theme",
    userId: "tag-owner",
    name: "别人的主题",
    styles: defaultThemeState.styles,
    createdAt: now,
    updatedAt: now,
  });
  const suggestTags = endpoints.find((endpoint) => endpoint.name === "community/suggest-tags");
  assert.ok(suggestTags);
  const foreign = await call(
    suggestTags.post,
    JSON.stringify({ themeId: "foreign-theme" }),
    aiToken.token
  );
  assert.equal(foreign.status, 404);
  assert.equal((await errorOf(foreign, "suggest-tags")).code, "THEME_NOT_FOUND");

  // 6. 免费额度耗尽后进入积分核销：测试环境未配置支付凭证时为 503（不放行模型），
  //    已配置但余额不足时返回 402 的路径由 nowpay 计费单测覆盖。
  await database.insert(user).values({
    id: "quota-user",
    name: "额度用户",
    email: "quota-user@example.com",
    emailVerified: false,
    createdAt: now,
    updatedAt: now,
  });
  await database.insert(aiFeatureQuota).values({
    userId: "quota-user",
    feature: "derive-brand",
    used: 1,
    updatedAt: now,
  });
  const exhaustedToken = createThemeAccessToken("quota-user", { scope: "ai" });
  const exhausted = await call(
    endpoints[0]!.post,
    JSON.stringify({ goal: "更暖的橙色", base: { light: {}, dark: {} } }),
    exhaustedToken.token
  );
  assert.equal(exhausted.status, 503);
  assert.equal((await errorOf(exhausted, "quota")).code, "POINTS_UNAVAILABLE");
});
