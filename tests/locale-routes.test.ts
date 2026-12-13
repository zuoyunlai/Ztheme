import assert from "node:assert/strict";
import { test } from "node:test";

import { alternateLocalePath, isMirroredPath, localeAlternates, localizedPath } from "../lib/locale-routes";

test("localizedPath 生成 /en 前缀且中文路径保持不变", () => {
  assert.equal(localizedPath("zh-CN", "/pricing"), "/pricing");
  assert.equal(localizedPath("en", "/pricing"), "/en/pricing");
  assert.equal(localizedPath("en", "/"), "/en");
  assert.equal(localizedPath("zh-CN", "/"), "/");
});

test("localizedPath 对已带 /en 的路径幂等", () => {
  assert.equal(localizedPath("en", "/en/pricing"), "/en/pricing");
  assert.equal(localizedPath("zh-CN", "/en/pricing"), "/pricing");
  assert.equal(localizedPath("en", "/en"), "/en");
  assert.equal(localizedPath("zh-CN", "/en"), "/");
});

test("isMirroredPath 覆盖营销页与主题详情", () => {
  for (const path of [
    "/",
    "/themes",
    "/themes/modern-minimal",
    "/pricing",
    "/ai",
    "/figma",
    "/cli",
    "/extract",
    "/community",
  ]) {
    assert.equal(isMirroredPath(path), true, path);
  }
  for (const path of ["/editor/theme", "/themes/x/audit", "/privacy-policy", "/settings"]) {
    assert.equal(isMirroredPath(path), false, path);
  }
});

test("localeAlternates 双向互链且 canonical 自指", () => {
  const languages = {
    "zh-CN": "/pricing",
    en: "/en/pricing",
    "x-default": "/pricing",
  };
  assert.deepEqual(localeAlternates("zh-CN", "/pricing"), {
    canonical: "/pricing",
    languages,
  });
  assert.deepEqual(localeAlternates("en", "/pricing"), {
    canonical: "/en/pricing",
    languages,
  });
  assert.equal(localeAlternates("en", "/editor/theme"), undefined);
});

test("语言切换保留当前页面的镜像路径", () => {
  assert.equal(alternateLocalePath("/en/pricing", "zh-CN"), "/pricing");
  assert.equal(alternateLocalePath("/pricing", "en"), "/en/pricing");
  assert.equal(alternateLocalePath("/en/themes/modern-minimal", "zh-CN"), "/themes/modern-minimal");
  assert.equal(alternateLocalePath("/themes/modern-minimal", "en"), "/en/themes/modern-minimal");
  assert.equal(alternateLocalePath("/editor/theme", "en"), "/en");
  assert.equal(alternateLocalePath("/en/editor/theme", "zh-CN"), "/");
});
