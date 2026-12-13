import assert from "node:assert/strict";
import { test } from "node:test";

import {
  SITE_ROBOTS,
  pageMetadata,
  themeSeoDescription,
  themeSeoDescriptionEn,
  verificationMetadata,
} from "../lib/seo";

test("pageMetadata 输出 canonical、OG 与 twitter", () => {
  const meta = pageMetadata({ title: "定价", description: "说明", path: "/pricing" });
  assert.equal(meta.title, "定价");
  assert.equal(meta.description, "说明");
  assert.deepEqual(meta.alternates, { canonical: "/pricing" });
  assert.equal(meta.openGraph?.url, "/pricing");
  assert.equal(meta.openGraph?.title, "定价");
  assert.equal(meta.openGraph?.description, "说明");
  assert.equal(meta.openGraph?.siteName, "Ztheme");
  assert.equal(meta.openGraph?.locale, "zh_CN");
  const twitter = meta.twitter && "card" in meta.twitter ? meta.twitter : null;
  assert.equal(twitter?.card, "summary_large_image");
  assert.equal(twitter?.title, "定价");
  assert.deepEqual(meta.twitter?.images, ["/og"]);
});

test("pageMetadata 可覆盖图片与 robots", () => {
  const meta = pageMetadata({
    title: "主题",
    description: "说明",
    path: "/themes/x",
    images: [{ url: "/custom.png", width: 1200, height: 630, alt: "主题预览" }],
    robots: { index: false, follow: true },
  });
  assert.deepEqual(meta.openGraph?.images, [
    { url: "/custom.png", width: 1200, height: 630, alt: "主题预览" },
  ]);
  assert.deepEqual(meta.twitter?.images, ["/custom.png"]);
  assert.deepEqual(meta.robots, { index: false, follow: true });
});

test("verificationMetadata 只在配置存在时输出", () => {
  assert.equal(verificationMetadata({}), undefined);
  assert.deepEqual(
    verificationMetadata({
      GOOGLE_SITE_VERIFICATION: "google-token",
      BING_SITE_VERIFICATION: "bing-token",
    }),
    { google: "google-token", other: { "msvalidate.01": "bing-token" } }
  );
  assert.deepEqual(
    verificationMetadata({ GOOGLE_SITE_VERIFICATION: "google-token" }),
    { google: "google-token" }
  );
  assert.deepEqual(
    verificationMetadata({ BING_SITE_VERIFICATION: "bing-token" }),
    { other: { "msvalidate.01": "bing-token" } }
  );
});

test("SITE_ROBOTS 允许大图预览与完整摘要", () => {
  assert.deepEqual(SITE_ROBOTS, {
    index: true,
    follow: true,
    googleBot: {
      index: true,
      follow: true,
      "max-image-preview": "large",
      "max-snippet": -1,
    },
  });
});

test("主题描述为中文并包含作者与标签", () => {
  const preset = themeSeoDescription({ name: "留白" });
  assert.match(preset, /留白/);
  assert.match(preset, /内置预设/);
  assert.match(preset, /对比度/);

  const community = themeSeoDescription({
    name: "晚霞",
    author: "小明",
    tags: ["warm", "dark"],
  });
  assert.match(community, /晚霞/);
  assert.match(community, /小明/);
  assert.match(community, /warm/);
  assert.match(community, /dark/);
});

test("pageMetadata 在指定 locale 时输出 hreflang 与本地化 canonical", () => {
  const languages = {
    "zh-CN": "/pricing",
    en: "/en/pricing",
    "x-default": "/pricing",
  };

  const zh = pageMetadata({
    title: "定价",
    description: "说明",
    path: "/pricing",
    locale: "zh-CN",
  });
  assert.deepEqual(zh.alternates, { canonical: "/pricing", languages });
  assert.equal(zh.openGraph?.locale, "zh_CN");
  assert.equal(zh.openGraph?.url, "/pricing");

  const en = pageMetadata({
    title: "Pricing",
    description: "Details",
    path: "/pricing",
    locale: "en",
  });
  assert.deepEqual(en.alternates, { canonical: "/en/pricing", languages });
  assert.equal(en.openGraph?.locale, "en_US");
  assert.equal(en.openGraph?.url, "/en/pricing");
  assert.deepEqual(en.openGraph?.images, [
    {
      url: "/en/og",
      width: 1200,
      height: 630,
      alt: "Ztheme — Visual Design System Editor",
    },
  ]);
});

test("英文主题描述使用英文模板", () => {
  const preset = themeSeoDescriptionEn({ name: "Modern Minimal" });
  assert.match(preset, /Modern Minimal/);
  assert.match(preset, /built in/);
  assert.match(preset, /contrast/);

  const community = themeSeoDescriptionEn({
    name: "Sunset",
    author: "Ming",
    tags: ["warm"],
  });
  assert.match(community, /Ming/);
  assert.match(community, /warm/);
});
