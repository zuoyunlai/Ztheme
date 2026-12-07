import { resetDbForTests } from "../db";
import assert from "node:assert/strict";
import test from "node:test";

import { PGlite } from "@electric-sql/pglite";
import { drizzle } from "drizzle-orm/pglite";
import { migrate } from "drizzle-orm/pglite/migrator";
import { NextRequest } from "next/server";

import { user } from "../db/schema";

/**
 * resolvePrivateAccess 是私有主题三种凭证的唯一解析口：
 *   ?t= 短时签名（只读、≤1h） → Bearer zpat_ 入库令牌 → Bearer 签名令牌。
 *
 * 路由级测试（private-theme / private-index）覆盖了端到端结果，这里直接锁
 * 解析层的优先级与失败语义：顺序不能反、非法 ?t= 不能毒化合法 Bearer、
 * 长得像 zpat_ 但查不到的令牌不能回退成签名令牌去验。
 */

process.env.AUTH_SECRET = "private-access-test-secret-with-enough-length";

function request(path: string, bearer?: string) {
  return new NextRequest(`http://localhost${path}`, {
    headers: bearer ? { authorization: `Bearer ${bearer}` } : {},
  });
}

test("凭据解析顺序：?t= 优先，其次 PAT，最后签名令牌", async (t) => {
  const client = new PGlite();
  const database = drizzle({ client });
  await migrate(database, { migrationsFolder: "drizzle" });
  resetDbForTests(database);

  t.after(async () => {
    resetDbForTests(null);
    await client.close();
  });

  const now = new Date();
  await database.insert(user).values([
    {
      id: "access-owner",
      name: "持有者",
      email: "access-owner@example.com",
      emailVerified: false,
      createdAt: now,
      updatedAt: now,
    },
    {
      id: "access-other",
      name: "另一人",
      email: "access-other@example.com",
      emailVerified: false,
      createdAt: now,
      updatedAt: now,
    },
  ]);

  const { resolvePrivateAccess } = await import("../lib/private-access");
  const { createThemeAccessToken } = await import("../lib/theme-access-token");
  const { createDbToken } = await import("../lib/theme-access-db-token");

  // 无凭证 / 非法 ?t= / 无 Bearer
  assert.equal(await resolvePrivateAccess(request("/r/private/themes/x")), null);
  assert.equal(await resolvePrivateAccess(request("/r/private/themes/x?t=garbage")), null);

  // ?t= 短时只读令牌
  const shortRead = createThemeAccessToken("access-owner", { ttlSeconds: 3600, scope: "read" });
  assert.deepEqual(
    await resolvePrivateAccess(request(`/r/private/themes/x?t=${shortRead.token}`)),
    { userId: "access-owner", scope: "read" }
  );

  // ?t= 里塞 90 天令牌被时长上限挡下，且不会回退成「按 Bearer 验」
  const longLived = createThemeAccessToken("access-owner", {
    ttlSeconds: 90 * 24 * 3600,
    scope: "ai",
  });
  assert.equal(
    await resolvePrivateAccess(request(`/r/private/themes/x?t=${longLived.token}`)),
    null
  );

  // 非法 ?t= 不妨碍同一请求里合法的 Bearer 生效
  const aiBearer = createThemeAccessToken("access-other", { ttlSeconds: 3600, scope: "ai" });
  assert.deepEqual(
    await resolvePrivateAccess(
      request(`/r/private/themes/x?t=${longLived.token}`, aiBearer.token)
    ),
    { userId: "access-other", scope: "ai" }
  );

  // ?t= 与 Bearer 同时合法：?t= 优先
  assert.deepEqual(
    await resolvePrivateAccess(
      request(`/r/private/themes/x?t=${shortRead.token}`, aiBearer.token)
    ),
    { userId: "access-owner", scope: "read" }
  );

  // Bearer 签名令牌：v2 ai / v2 read 都按载荷 scope 返回
  assert.deepEqual(await resolvePrivateAccess(request("/r/private/themes/x", aiBearer.token)), {
    userId: "access-other",
    scope: "ai",
  });
  const readBearer = createThemeAccessToken("access-owner", { ttlSeconds: 60, scope: "read" });
  assert.deepEqual(await resolvePrivateAccess(request("/r/private/themes/x", readBearer.token)), {
    userId: "access-owner",
    scope: "read",
  });

  // 篡改签名：null
  assert.equal(
    await resolvePrivateAccess(
      request("/r/private/themes/x", `${readBearer.token.slice(0, -1)}x`)
    ),
    null
  );

  // Bearer 入库令牌：返回库里的 scope（默认 read,ai）
  const dbToken = await createDbToken("access-owner", "CLI");
  assert.deepEqual(await resolvePrivateAccess(request("/r/private/themes/x", dbToken.token)), {
    userId: "access-owner",
    scope: "read,ai",
  });

  // 长得像 zpat_ 但查不到：null，不得回退去按签名令牌验
  assert.equal(await resolvePrivateAccess(request("/r/private/themes/x", "zpat_not-a-real-token")), null);
});
