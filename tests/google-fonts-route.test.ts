import assert from "node:assert/strict";
import test from "node:test";

import { NextRequest } from "next/server";

import { CJK_FONTS, SYSTEM_CJK_FONTS } from "../lib/cjk-fonts";
import type { PaginatedFontsResponse } from "../types/fonts";

/**
 * 字体代理端点的分页与分类契约：
 * - 拉取失败必须回退到 FALLBACK_FONTS，而不是 500；
 * - limit 上限 100，offset 越界返回空列表；
 * - 中文不受 category 过滤（否则「手写/标题」类中文在三个槽位都没有入口）。
 *
 * 单测里 unstable_cache 没有 Next incrementalCache，会直接走回退路径——
 * 这正好覆盖「目录不可用」时的降级契约。
 */

const URL_BASE = "http://localhost/api/google-fonts";

const CJK_FAMILIES = new Set(
  [...CJK_FONTS, ...SYSTEM_CJK_FONTS].map((font) => font.family)
);

async function fetchFonts(query: string) {
  const { GET } = await import("../app/api/google-fonts/route");
  const response = await GET(new NextRequest(`${URL_BASE}${query}`));
  assert.equal(response.status, 200);
  assert.match(response.headers.get("content-type") ?? "", /application\/json/);
  return (await response.json()) as PaginatedFontsResponse;
}

test("字体代理：回退、分页上限与中文不过滤", async () => {
  // 1. 默认：回退字体 + 分页字段一致
  const all = await fetchFonts("");
  assert.ok(all.fonts.length > 0);
  assert.equal(all.offset, 0);
  assert.equal(all.limit, 50);
  assert.equal(all.fonts.length, Math.min(50, all.total));
  assert.equal(all.hasMore, all.total > 50);
  assert.ok(all.fonts.every((font) => typeof font.family === "string" && font.family.length > 0));

  // 2. limit 被压到 100
  const capped = await fetchFonts("?limit=999");
  assert.equal(capped.limit, 100);
  assert.equal(capped.fonts.length, Math.min(100, capped.total));

  // 3. offset 越界：空列表且 hasMore=false，total 不变
  const beyond = await fetchFonts(`?offset=${all.total}`);
  assert.equal(beyond.fonts.length, 0);
  assert.equal(beyond.hasMore, false);
  assert.equal(beyond.total, all.total);

  // 3.1 非法分页参数（负数 / 非数字 / 小数）回落默认值或向下取整，不按倒数切片
  const negative = await fetchFonts("?limit=-5&offset=-3");
  assert.equal(negative.limit, 50);
  assert.equal(negative.offset, 0);
  assert.equal(negative.fonts.length, Math.min(50, all.total));
  const nonNumeric = await fetchFonts("?limit=abc&offset=xyz");
  assert.equal(nonNumeric.limit, 50);
  assert.equal(nonNumeric.offset, 0);
  const fractional = await fetchFonts("?limit=2.9&offset=1.9");
  assert.equal(fractional.limit, 2);
  assert.equal(fractional.offset, 1);
  assert.equal(fractional.fonts.length, 2);

  // 4. 搜索词同时匹配 family 与 label
  const inter = await fetchFonts("?q=inter");
  assert.ok(inter.total > 0);
  assert.ok(inter.total < all.total);
  for (const font of inter.fonts) {
    const haystack = `${font.family} ${font.label ?? ""}`.toLowerCase();
    assert.ok(haystack.includes("inter"), `${font.family} 不应出现在 q=inter 结果里`);
  }

  // 5. category 只过滤拉丁字体；中文必须仍在
  const serif = await fetchFonts("?category=serif");
  assert.ok(serif.fonts.some((font) => CJK_FAMILIES.has(font.family)), "中文不应被 category 过滤");
  for (const font of serif.fonts) {
    if (CJK_FAMILIES.has(font.family)) continue;
    assert.equal(font.category, "serif", `${font.family} 不属于 serif`);
  }

  // 6. 未知 category：拉丁全被过滤，只剩中文
  const unknown = await fetchFonts("?category=fantasy");
  assert.equal(unknown.total, CJK_FAMILIES.size);
  assert.ok(unknown.fonts.every((font) => CJK_FAMILIES.has(font.family)));
});
