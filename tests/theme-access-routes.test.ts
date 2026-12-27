import { resetDbForTests } from "../db";
import assert from "node:assert/strict";
import * as nodeModule from "node:module";
import test from "node:test";

import { PGlite } from "@electric-sql/pglite";
import { eq } from "drizzle-orm";
import { drizzle } from "drizzle-orm/pglite";
import { migrate } from "drizzle-orm/pglite/migrator";
import { NextRequest } from "next/server";

import { themeAccessToken } from "../db/schema";
import { hashToken, verifyThemeAccessToken } from "../lib/theme-access-token";

const globalRef = globalThis as typeof globalThis & {
  __zthemeDb?: unknown;
  __testHeaders?: Headers;
};

const moduleWithHooks = nodeModule as typeof nodeModule & {
  registerHooks(hooks: {
    resolve: (
      specifier: string,
      context: unknown,
      nextResolve: (specifier: string, context: unknown) => unknown
    ) => unknown;
    load: (
      url: string,
      context: unknown,
      nextLoad: (url: string, context: unknown) => unknown
    ) => unknown;
  }): { deregister(): void };
};

const ORIGIN = "http://localhost:3001";

function postRequest(path = "/api/theme-access", origin: string | null = ORIGIN) {
  return new NextRequest(ORIGIN + path, {
    method: "POST",
    headers: origin ? { origin } : {},
  });
}

test("theme-access handler：跨站/登录校验、短时与长期令牌、配额、限流、列表与撤销", async (t) => {
  const hooks = moduleWithHooks.registerHooks({
    resolve(specifier, context, nextResolve) {
      if (specifier === "next/headers") {
        return { url: "test:next-headers", shortCircuit: true };
      }
      return nextResolve(specifier, context);
    },
    load(url, context, nextLoad) {
      if (url === "test:next-headers") {
        return {
          format: "module",
          source:
            "export async function headers() { return globalThis.__testHeaders ?? new Headers(); }",
          shortCircuit: true,
        };
      }
      return nextLoad(url, context);
    },
  });

  const client = new PGlite();
  const database = drizzle({ client });
  await migrate(database, { migrationsFolder: "drizzle" });
  resetDbForTests(database);
  process.env.BETTER_AUTH_SECRET = "theme-access-routes-test-secret-with-enough-length";

  t.after(async () => {
    delete globalRef.__testHeaders;
    resetDbForTests(null);
    hooks.deregister();
    await client.close();
  });

  const { auth } = await import("../lib/auth");
  const signUp = async (email: string) => {
    const response = await auth.api.signUpEmail({
      body: { name: email, email, password: "test-password-123" },
      asResponse: true,
    });
    assert.equal(response.status, 200);
    const cookie = response.headers.get("set-cookie")?.split(";")[0];
    assert.ok(cookie);
    const session = await auth.api.getSession({ headers: new Headers({ cookie }) });
    assert.ok(session?.user.id);
    return { userId: session.user.id, cookie };
  };

  const main = await signUp("theme-access-main@example.com");
  const capped = await signUp("theme-access-capped@example.com");
  const throttled = await signUp("theme-access-throttled@example.com");

  const { POST } = await import("../app/api/theme-access/route");
  const tokens = await import("../app/api/theme-access/tokens/route");

  const as = (cookie: string | null) => {
    if (cookie) globalRef.__testHeaders = new Headers({ cookie });
    else delete globalRef.__testHeaders;
  };

  // 1) 跨站与非 POST 语义：没有 Origin / 外站 Origin 一律 403，且不落任何行
  as(main.cookie);
  for (const origin of [null, "https://evil.example"]) {
    const response = await POST(postRequest("/api/theme-access", origin));
    assert.equal(response.status, 403, String(origin));
  }
  assert.equal((await database.select().from(themeAccessToken)).length, 0);

  // 2) 未登录 → 401
  as(null);
  const anonymous = await POST(postRequest());
  assert.equal(anonymous.status, 401);

  // 3) 短时链接：scope=read，1 小时过期，只给本人
  as(main.cookie);
  const shortRes = await POST(postRequest());
  assert.equal(shortRes.status, 200, await shortRes.clone().text());
  assert.equal(shortRes.headers.get("cache-control"), "no-store");
  const short = (await shortRes.json()) as {
    token: string;
    expiresAt: number;
    indexUrl: string;
  };
  const decoded = verifyThemeAccessToken(short.token);
  assert.ok(decoded, "签发的短时令牌必须可校验");
  assert.equal(decoded.userId, main.userId);
  assert.equal(decoded.scope, "read", "短时链接不得带 AI 能力");
  assert.ok(short.indexUrl.includes("/r/private/index.json?t="));
  assert.ok(short.indexUrl.includes(encodeURIComponent(short.token)));
  // 短时令牌的 expiresAt 是 Unix 秒（JSON 里没有日期序列化）
  const ttlMs = short.expiresAt * 1000 - Date.now();
  assert.ok(ttlMs > 55 * 60_000 && ttlMs <= 61 * 60_000, "短时链接应约 1 小时过期");

  // 4) 长期令牌：明文只回一次，库里只存指纹；scope 可显式降为 read
  const longRes = await POST(postRequest("/api/theme-access?kind=long"));
  assert.equal(longRes.status, 200, await longRes.clone().text());
  const long = (await longRes.json()) as { token: string; scope: string; expiresAt: string };
  assert.ok(long.token.startsWith("zpat_"));
  assert.equal(long.scope, "read,ai");
  const longTtlDays = (Date.parse(long.expiresAt) - Date.now()) / 86_400_000;
  assert.ok(longTtlDays > 89 && longTtlDays <= 90, "长期令牌默认 90 天");

  const readOnlyRes = await POST(postRequest("/api/theme-access?kind=long&scope=read"));
  assert.equal(readOnlyRes.status, 200, await readOnlyRes.clone().text());
  const readOnly = (await readOnlyRes.json()) as { token: string; scope: string };
  assert.equal(readOnly.scope, "read");

  const mainRows = await database
    .select()
    .from(themeAccessToken)
    .where(eq(themeAccessToken.userId, main.userId));
  assert.equal(mainRows.length, 2);
  for (const row of mainRows) {
    assert.notEqual(row.tokenHash, long.token);
    assert.notEqual(row.tokenHash, readOnly.token);
  }
  assert.ok(mainRows.some((row) => row.tokenHash === hashToken(long.token)));
  assert.ok(mainRows.some((row) => row.tokenHash === hashToken(readOnly.token)));

  // 5) 有效令牌达到上限 → 409；吊销一条后可以继续签发（吊销的不占配额）
  const now = new Date();
  await database.insert(themeAccessToken).values(
    Array.from({ length: 20 }, (_, index) => ({
      id: `capped-${index}`,
      userId: capped.userId,
      tokenHash: hashToken(`capped-token-${index}`),
      scope: "read",
      createdAt: now,
      expiresAt: new Date(now.getTime() + 86_400_000),
    }))
  );
  as(capped.cookie);
  const full = await POST(postRequest("/api/theme-access?kind=long"));
  assert.equal(full.status, 409, await full.clone().text());
  assert.match(((await full.json()) as { error: string }).error, /20/);

  await database
    .update(themeAccessToken)
    .set({ revokedAt: now })
    .where(eq(themeAccessToken.id, "capped-0"));
  const afterRevoke = await POST(postRequest("/api/theme-access?kind=long"));
  assert.equal(afterRevoke.status, 200, await afterRevoke.clone().text());

  // 6) 按用户限流：10 次/分钟，第 11 次 429 且带 Retry-After
  as(throttled.cookie);
  for (let index = 0; index < 10; index += 1) {
    const ok = await POST(postRequest());
    assert.equal(ok.status, 200, "第 " + (index + 1) + " 次不应被限流");
  }
  const blocked = await POST(postRequest());
  assert.equal(blocked.status, 429);
  assert.ok(Number(blocked.headers.get("retry-after")) > 0);

  // 7) 令牌列表：只有元数据，绝不含明文或指纹
  as(null);
  assert.equal((await tokens.GET()).status, 401);

  as(main.cookie);
  const listRes = await tokens.GET();
  assert.equal(listRes.status, 200);
  assert.equal(listRes.headers.get("cache-control"), "no-store");
  const listText = await listRes.clone().text();
  assert.equal(listText.includes(long.token), false, "列表不得包含明文令牌");
  assert.equal(listText.includes(readOnly.token), false, "列表不得包含明文令牌");
  assert.equal(listText.includes("tokenHash"), false);
  assert.equal(listText.includes("token_hash"), false);
  const items = ((await listRes.json()) as { items: { id: string }[] }).items;
  assert.equal(items.length, 2);
  assert.ok(items.every((item) => typeof item.id === "string"));

  // 8) 撤销：必须同源（缺 Origin / 外站 403），未登录 401，缺 id 400，他人的 404，自己的成功且幂等
  const deleteRequest = (id?: string, origin: string | null = ORIGIN) =>
    new NextRequest(ORIGIN + "/api/theme-access/tokens" + (id ? "?id=" + id : ""), {
      method: "DELETE",
      headers: origin ? { origin } : {},
    });

  as(null);
  assert.equal((await tokens.DELETE(deleteRequest("x"))).status, 401);

  as(main.cookie);
  assert.equal((await tokens.DELETE(deleteRequest("x", null))).status, 403);
  assert.equal((await tokens.DELETE(deleteRequest("x", "https://evil.example"))).status, 403);
  assert.equal((await tokens.DELETE(deleteRequest())).status, 400);

  const otherId = "capped-1";
  const otherRes = await tokens.DELETE(deleteRequest(otherId));
  assert.equal(otherRes.status, 404);
  const [otherRow] = await database
    .select()
    .from(themeAccessToken)
    .where(eq(themeAccessToken.id, otherId));
  assert.ok(otherRow);
  assert.equal(otherRow.revokedAt, null, "不能撤销他人的令牌");

  const ownId = items[0]!.id;
  const ownRes = await tokens.DELETE(deleteRequest(ownId));
  assert.equal(ownRes.status, 200);
  assert.deepEqual(await ownRes.json(), { ok: true });
  const [ownRow] = await database
    .select()
    .from(themeAccessToken)
    .where(eq(themeAccessToken.id, ownId));
  assert.ok(ownRow?.revokedAt, "撤销必须落库");

  const againRes = await tokens.DELETE(deleteRequest(ownId));
  assert.equal(againRes.status, 404, "重复撤销按不存在处理");
});
