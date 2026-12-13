import assert from "node:assert/strict";
import { test } from "node:test";

import { staticSitemapRoutes } from "../lib/sitemap-routes";

const baseUrl = "https://example.com";
const routes = staticSitemapRoutes(baseUrl);
const urls = routes.map((route) => route.url);

test("静态 sitemap 包含索引页与隐私页", () => {
  for (const path of [
    "",
    "/themes",
    "/ai",
    "/community",
    "/pricing",
    "/figma",
    "/cli",
    "/extract",
    "/privacy-policy",
  ]) {
    assert.ok(urls.includes(`${baseUrl}${path}`), path);
  }
});

test("静态 sitemap 不包含编辑器页且不伪造 lastmod", () => {
  assert.ok(!urls.includes(`${baseUrl}/editor/theme`));
  assert.ok(routes.every((route) => route.lastModified === undefined));
});
