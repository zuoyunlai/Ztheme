import assert from "node:assert/strict";
import { test } from "node:test";

import {
  HOME_OG,
  SITE_CONTACT_EMAIL,
  SITE_NAME,
  SITE_REPO,
  SITE_TITLE,
  SITE_URL,
  absoluteUrl,
  isLocalSiteUrl,
  resolveAuthBaseUrl,
  resolveSiteUrl,
  resolveTrustedOrigins,
} from "../lib/site";

test("站点身份常量与标题同源", () => {
  assert.equal(SITE_NAME, "Ztheme");
  assert.ok(SITE_TITLE.startsWith(SITE_NAME));
  assert.match(SITE_REPO, /^https:\/\/github\.com\//);
  assert.match(SITE_CONTACT_EMAIL, /^[^@\s]+@[^@\s]+$/);
});

test("absoluteUrl 以 SITE_URL 为基准解析相对路径", () => {
  assert.equal(absoluteUrl(), new URL("/", SITE_URL).toString());
  assert.equal(absoluteUrl("/themes/x"), new URL("/themes/x", SITE_URL).toString());
});

test("isLocalSiteUrl 与 SITE_URL 的 hostname 判定一致", () => {
  const host = new URL(SITE_URL).hostname;
  const expected = ["localhost", "127.0.0.1", "::1", "[::1]"].includes(host);
  assert.equal(isLocalSiteUrl(), expected);
});

test("resolveSiteUrl 按 NEXT_PUBLIC_SITE_URL → BASE_URL → 本机默认解析", () => {
  assert.equal(
    resolveSiteUrl({
      NEXT_PUBLIC_SITE_URL: " https://site.example.com ",
      BASE_URL: "https://base.example.com",
    }),
    "https://site.example.com"
  );
  assert.equal(resolveSiteUrl({ BASE_URL: "https://base.example.com" }), "https://base.example.com");
  assert.equal(resolveSiteUrl({}), "http://localhost:3001");
});

test("resolveAuthBaseUrl 优先 BETTER_AUTH_URL，其次与站点地址同源", () => {
  assert.equal(
    resolveAuthBaseUrl({
      BETTER_AUTH_URL: "https://auth.example.com",
      NEXT_PUBLIC_SITE_URL: "https://site.example.com",
    }),
    "https://auth.example.com"
  );
  assert.equal(
    resolveAuthBaseUrl({ NEXT_PUBLIC_SITE_URL: "https://site.example.com" }),
    "https://site.example.com"
  );
  assert.equal(resolveAuthBaseUrl({ BASE_URL: "https://base.example.com" }), "https://base.example.com");
});

test("resolveTrustedOrigins 合并站点地址、BETTER_AUTH_URL 与 AUTH_TRUSTED_ORIGINS", () => {
  assert.deepEqual(
    resolveTrustedOrigins({
      NODE_ENV: "production",
      NEXT_PUBLIC_SITE_URL: "https://ztheme.example.com/",
      BETTER_AUTH_URL: "https://auth.example.com",
      AUTH_TRUSTED_ORIGINS: "https://www.example.com, https://ztheme.example.com",
    }),
    ["https://ztheme.example.com", "https://auth.example.com", "https://www.example.com"]
  );
});

test("resolveTrustedOrigins 开发期放行本机入口，生产期不放行", () => {
  const dev = resolveTrustedOrigins({
    NODE_ENV: "development",
    NEXT_PUBLIC_SITE_URL: "http://localhost:3001",
  });
  assert.ok(dev.includes("http://localhost:3001"));
  assert.ok(dev.includes("http://127.0.0.1:3001"));
  // `npm run dev` 默认端口是 3100，也必须被信任，否则本地无法登录
  assert.ok(dev.includes("http://localhost:3100"));
  assert.ok(dev.includes("http://127.0.0.1:3100"));

  assert.deepEqual(
    resolveTrustedOrigins({
      NODE_ENV: "production",
      NEXT_PUBLIC_SITE_URL: "https://ztheme.example.com",
    }),
    ["https://ztheme.example.com"]
  );
});

test("首页 OG 文案字段齐全且非空", () => {
  for (const value of [HOME_OG.title, HOME_OG.titleAccent, HOME_OG.subtitle, HOME_OG.tag]) {
    assert.equal(typeof value, "string");
    assert.ok(value.trim().length > 0);
  }
});
