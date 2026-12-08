import { resetDbForTests } from "../db";
import assert from "node:assert/strict";
import { generateKeyPairSync } from "node:crypto";
import test from "node:test";

import { PGlite } from "@electric-sql/pglite";
import { drizzle } from "drizzle-orm/pglite";
import { migrate } from "drizzle-orm/pglite/migrator";
import { NextRequest } from "next/server";

import { paymentOrder } from "../db/schema";

/**
 * 生产环境的支付配置守卫：SITE_URL 指向本机时 notify_url 永远收不到通知，
 * 下单必须直接 503，而不是让用户付完钱却拿不到权益。
 *
 * 单独成文件：SITE_URL 是模块加载期常量，且 NODE_ENV 是进程级开关，
 * 必须在独立进程里以「production + localhost」启动，不能和正常下单测试共用。
 */

const { privateKey, publicKey } = generateKeyPairSync("rsa", {
  modulusLength: 2048,
  publicKeyEncoding: { type: "spki", format: "pem" },
  privateKeyEncoding: { type: "pkcs8", format: "pem" },
});

test("生产 + 本机 SITE_URL：拒绝创建支付订单", async (t) => {
  const client = new PGlite();
  const database = drizzle({ client });
  await migrate(database, { migrationsFolder: "drizzle" });
  resetDbForTests(database);

  const envKeys = [
    "NODE_ENV",
    "BETTER_AUTH_SECRET",
    "NEXT_PUBLIC_SITE_URL",
    "BASE_URL",
    "ALIPAY_APP_ID",
    "ALIPAY_PRIVATE_KEY",
    "ALIPAY_PUBLIC_KEY",
  ] as const;
  const savedEnv = Object.fromEntries(envKeys.map((key) => [key, process.env[key]]));
  // Node 类型把 NODE_ENV 声明为只读字面量；测试需要切换它来触达守卫分支
  const env = process.env as Record<string, string | undefined>;

  env.NODE_ENV = "development";
  process.env.BETTER_AUTH_SECRET = "payments-local-guard-secret-1234567890";
  process.env.NEXT_PUBLIC_SITE_URL = "http://localhost:3001";
  delete process.env.BASE_URL;
  process.env.ALIPAY_APP_ID = "2021000000000003";
  process.env.ALIPAY_PRIVATE_KEY = privateKey;
  process.env.ALIPAY_PUBLIC_KEY = publicKey;

  t.after(async () => {
    for (const key of envKeys) {
      if (savedEnv[key] === undefined) delete process.env[key];
      else env[key] = savedEnv[key];
    }
    resetDbForTests(null);
    await client.close();
  });

  const { auth } = await import("../lib/auth");
  const { POST } = await import("../app/api/payments/alipay/create/route");

  const signUp = async (email: string) => {
    const response = await auth.api.signUpEmail({
      body: { name: email, email, password: "test-password-123" },
      asResponse: true,
    });
    assert.equal(response.status, 200);
    const cookie = response.headers.get("set-cookie")?.split(";")[0];
    assert.ok(cookie);
    return cookie;
  };

  const cookie = await signUp("local-guard@example.com");

  // 注册策略在 auth 模块加载时已捕获（生产默认关闭注册），
  // 这里在会话建好后再切到 production，只触达下单路由的守卫分支。
  env.NODE_ENV = "production";
  const response = await POST(
    new NextRequest("http://localhost:3001/api/payments/alipay/create", {
      method: "POST",
      headers: { cookie },
    })
  );

  assert.equal(response.status, 503);
  assert.equal(
    ((await response.json()) as { error?: string }).error,
    "site_url_not_configured"
  );
  assert.equal((await database.select().from(paymentOrder)).length, 0);
});
