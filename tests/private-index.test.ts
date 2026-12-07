import { resetDbForTests } from "../db";
import assert from "node:assert/strict";
import test from "node:test";

import { PGlite } from "@electric-sql/pglite";
import { drizzle } from "drizzle-orm/pglite";
import { migrate } from "drizzle-orm/pglite/migrator";

import { defaultThemeState } from "../config/theme";
import { communityTheme, theme, user } from "../db/schema";

test("私有索引只列未发布主题，且 Bearer 访问不返回空的 ?t=", async (t) => {
  const client = new PGlite();
  const database = drizzle({ client });
  await migrate(database, { migrationsFolder: "drizzle" });

  resetDbForTests(database);
  process.env.AUTH_SECRET = "private-index-test-secret-with-enough-length";

  t.after(async () => {
    resetDbForTests(null);
    await client.close();
  });

  const now = new Date();
  await database.insert(user).values({
    id: "private-owner",
    name: "私有主题作者",
    email: "private-owner@example.com",
    emailVerified: false,
    createdAt: now,
    updatedAt: now,
  });
  await database.insert(theme).values([
    {
      id: "private-theme",
      userId: "private-owner",
      name: "未发布主题",
      styles: defaultThemeState.styles,
      createdAt: now,
      updatedAt: now,
    },
    {
      id: "published-theme",
      userId: "private-owner",
      name: "已发布主题",
      styles: defaultThemeState.styles,
      createdAt: now,
      updatedAt: now,
    },
  ]);
  await database.insert(communityTheme).values({
    id: "community-row",
    themeId: "published-theme",
    userId: "private-owner",
    publishedAt: now,
  });

  const { createThemeAccessToken } = await import("../lib/theme-access-token");
  const { token } = createThemeAccessToken("private-owner");
  const { GET } = await import("../app/r/private/index.json/route");

  const viaQuery = await GET(
    new Request(`http://localhost/r/private/index.json?t=${encodeURIComponent(token)}`)
  );
  assert.equal(viaQuery.status, 200);
  const queryBody = (await viaQuery.json()) as {
    count: number;
    items: { id: string; url: string }[];
  };
  assert.deepEqual(
    queryBody.items.map((item) => item.id),
    ["private-theme"]
  );
  assert.ok(queryBody.items[0]!.url.endsWith(`/r/private/themes/private-theme?t=${token}`));

  const viaBearer = await GET(
    new Request("http://localhost/r/private/index.json", {
      headers: { authorization: `Bearer ${token}` },
    })
  );
  assert.equal(viaBearer.status, 200);
  const bearerBody = (await viaBearer.json()) as {
    items: { id: string; url: string }[];
  };
  assert.deepEqual(
    bearerBody.items.map((item) => item.id),
    ["private-theme"]
  );
  assert.equal(bearerBody.items[0]!.url.includes("?t="), false, bearerBody.items[0]!.url);

  // §5.3 #6：索引链接按 SITE_URL 拼，不跟请求 Host
  const forgedHost = await GET(
    new Request("http://evil.example/r/private/index.json", {
      headers: { authorization: `Bearer ${token}` },
    })
  );
  const forgedBody = (await forgedHost.json()) as { items: { url: string }[] };
  assert.equal(forgedHost.status, 200);
  assert.ok(
    forgedBody.items[0]!.url.startsWith("http://localhost:3001/r/private/themes/"),
    forgedBody.items[0]!.url
  );
  assert.ok(!forgedBody.items[0]!.url.includes("evil.example"));

  const anonymous = await GET(new Request("http://localhost/r/private/index.json"));
  assert.equal(anonymous.status, 401);
});
