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

test("首页 OG 文案字段齐全且非空", () => {
  for (const value of [HOME_OG.title, HOME_OG.titleAccent, HOME_OG.subtitle, HOME_OG.tag]) {
    assert.equal(typeof value, "string");
    assert.ok(value.trim().length > 0);
  }
});
