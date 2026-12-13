import assert from "node:assert/strict";
import { test } from "node:test";

import {
  breadcrumbJsonLd,
  organizationJsonLd,
  themeCreativeWorkJsonLd,
  websiteJsonLd,
} from "../lib/structured-data";
import { SITE_NAME, SITE_REPO, SITE_URL } from "../lib/site";

test("Organization 与 WebSite 指向站点身份", () => {
  const organization = organizationJsonLd();
  assert.equal(organization["@type"], "Organization");
  assert.equal(organization["@id"], `${SITE_URL}/#organization`);
  assert.equal(organization.name, SITE_NAME);
  assert.equal(organization.url, SITE_URL);
  assert.deepEqual(organization.sameAs, [SITE_REPO]);

  const website = websiteJsonLd();
  assert.equal(website["@type"], "WebSite");
  assert.equal(website.name, SITE_NAME);
  assert.equal(website.url, SITE_URL);
  assert.equal(website.inLanguage, "zh-CN");
  assert.equal(website.publisher.name, SITE_NAME);
  assert.equal(website.publisher["@id"], `${SITE_URL}/#organization`);
});

test("WebSite 与 CreativeWork 支持英文语言标记", () => {
  assert.equal(websiteJsonLd("en").inLanguage, "en");
  const work = themeCreativeWorkJsonLd({
    name: "Modern Minimal",
    path: "/en/themes/modern-minimal",
    language: "en",
  });
  assert.equal(work.inLanguage, "en");
  assert.equal(work.url, `${SITE_URL}/en/themes/modern-minimal`);
});

test("BreadcrumbList 位置从 1 开始", () => {
  const ld = breadcrumbJsonLd([
    { name: "首页", path: "/" },
    { name: "主题目录", path: "/themes" },
  ]);
  const first = ld.itemListElement[0];
  const second = ld.itemListElement[1];
  assert.ok(first);
  assert.ok(second);
  assert.equal(ld["@type"], "BreadcrumbList");
  assert.equal(ld.itemListElement.length, 2);
  assert.equal(first.position, 1);
  assert.equal(first.item, `${SITE_URL}/`);
  assert.equal(second.position, 2);
  assert.equal(second.item, `${SITE_URL}/themes`);
});

test("CreativeWork 区分预设与社区作者", () => {
  const preset = themeCreativeWorkJsonLd({ name: "留白", path: "/themes/modern-minimal" });
  assert.equal(preset["@type"], "CreativeWork");
  assert.equal(preset.author.name, SITE_NAME);
  assert.equal(preset.url, `${SITE_URL}/themes/modern-minimal`);

  const community = themeCreativeWorkJsonLd({
    name: "晚霞",
    path: "/themes/abc",
    author: "小明",
    datePublished: "2026-12-01T00:00:00.000Z",
    image: `${SITE_URL}/themes/abc/opengraph-image`,
  });
  assert.equal(community.author["@type"], "Person");
  assert.equal(community.author.name, "小明");
  assert.equal(community.datePublished, "2026-12-01T00:00:00.000Z");
  assert.equal(community.image, `${SITE_URL}/themes/abc/opengraph-image`);
});
