import { resetDbForTests } from "../db";
import assert from "node:assert/strict";
import * as nodeModule from "node:module";
import test from "node:test";

import { PGlite } from "@electric-sql/pglite";
import { drizzle } from "drizzle-orm/pglite";
import { migrate } from "drizzle-orm/pglite/migrator";
import { NextRequest } from "next/server";

import { oauthApp, oauthAuthorizationCode } from "../db/schema";
import { validateRequestedScopes } from "../lib/oauth";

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

test("请求 scope 必须是应用注册 scope 的子集", () => {
  assert.equal(validateRequestedScopes(["themes:read"], ["themes:read"]), true);
  assert.equal(validateRequestedScopes(["themes:read", "profile:read"], ["themes:read"]), true);
  assert.equal(validateRequestedScopes(["themes:read"], ["themes:write"]), false);
  assert.equal(validateRequestedScopes(["themes:read"], ["themes:read", "themes:write"]), false);
});

test("授权 GET 不再直接签发授权码，必须经过同意页", async (t) => {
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
  process.env.BETTER_AUTH_SECRET = "oauth-consent-test-secret-with-enough-length";

  const now = new Date();
  const clientId = "consent-client";
  const redirectUri = "https://client.example.com/callback";
  await database.insert(oauthApp).values({
    id: "consent-app",
    name: "只读客户端",
    clientId,
    clientSecretHash: "unused",
    redirectUris: [redirectUri],
    scopes: ["themes:read", "profile:read"],
    createdAt: now,
    updatedAt: now,
  });

  t.after(async () => {
    delete globalRef.__testHeaders;
    resetDbForTests(null);
    hooks.deregister();
    await client.close();
  });

  const { auth } = await import("../lib/auth");
  const signUp = await auth.api.signUpEmail({
    body: { name: "同意页用户", email: "oauth-consent@example.com", password: "test-password-123" },
    asResponse: true,
  });
  assert.equal(signUp.status, 200);
  const cookie = signUp.headers.get("set-cookie")?.split(";")[0];
  assert.ok(cookie);
  globalRef.__testHeaders = new Headers({ cookie });

  const { GET, POST } = await import("../app/api/oauth/authorize/route");

  const params = new URLSearchParams({
    client_id: clientId,
    redirect_uri: redirectUri,
    response_type: "code",
    scope: "themes:read",
    state: "state-123",
  });

  const getResponse = await GET(
    new NextRequest("http://localhost/api/oauth/authorize?" + params.toString())
  );
  assert.equal(getResponse.status, 302);
  const location = getResponse.headers.get("location") ?? "";
  assert.ok(location.includes("/oauth/authorize?"));
  assert.equal(location.startsWith(redirectUri), false, "GET 不得直接跳回客户端");
  assert.equal((await database.select().from(oauthAuthorizationCode)).length, 0);

  const approve = (scope: string, withSession = true) => {
    const body = new FormData();
    body.set("client_id", clientId);
    body.set("redirect_uri", redirectUri);
    body.set("response_type", "code");
    body.set("scope", scope);
    body.set("state", "state-123");
    body.set("decision", "approve");
    if (withSession) globalRef.__testHeaders = new Headers({ cookie });
    else delete globalRef.__testHeaders;
    return POST(
      new NextRequest("http://localhost/api/oauth/authorize", {
        method: "POST",
        // 同意动作要求本站 Origin（CSRF 防线）
        headers: { origin: "http://localhost", "sec-fetch-site": "same-origin" },
        body,
      })
    );
  };

  // 只读应用请求 themes:write → 拒绝，且不签发 code
  const escalated = await approve("themes:write");
  assert.equal(escalated.status, 403);
  assert.equal((await database.select().from(oauthAuthorizationCode)).length, 0);

  // 无会话不得签发
  const anonymous = await approve("themes:read", false);
  assert.equal(anonymous.status, 401);
  assert.equal((await database.select().from(oauthAuthorizationCode)).length, 0);

  // 同意后跳回客户端并签发 code
  const granted = await approve("themes:read");
  assert.equal(granted.status, 302);
  const grantedLocation = granted.headers.get("location") ?? "";
  assert.ok(grantedLocation.startsWith(redirectUri));
  assert.ok(grantedLocation.includes("code="));
  const codes = await database.select().from(oauthAuthorizationCode);
  assert.equal(codes.length, 1);
  assert.equal(codes[0]!.redirectUri, redirectUri);
});
