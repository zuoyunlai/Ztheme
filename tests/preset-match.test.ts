import assert from "node:assert/strict";
import test from "node:test";

import {
  hueFamily,
  rankPresets,
  shouldBypassShortlist,
  type PresetIndex,
} from "../utils/preset-match";

const item = (
  slug: string,
  family: "warm" | "fresh" | "cool" | "neutral",
  radius: "sharp" | "soft" | "round",
  intent: string
): PresetIndex["items"][number] => ({
  slug,
  label: slug,
  intent,
  hue: { family, peak: 0, chroma: family === "neutral" ? 0 : 0.1 },
  accent: null,
  radius,
  surfaces: { lightL: 0.97, darkL: 0.15 },
  fonts: { sans: "Inter, sans-serif", serif: "Lora, serif", mono: "JetBrains Mono, monospace" },
  tags: [],
  source: "curated",
});

const index: PresetIndex = {
  schemaVersion: 1,
  verifiedAt: "2026-11-28",
  count: 4,
  items: [
    item("coffee-house", "warm", "soft", "暖米色纸张底，咖啡色系，舒适"),
    item("fin-blue", "cool", "soft", "信任蓝，金融数据看板，信息密度高"),
    item("brutal-mono", "neutral", "sharp", "粗野主义，方角，等宽字，强对比"),
    item("zen-green", "fresh", "round", "健康冥想，柔和的绿色"),
  ],
};

test("色相族分类：色度太低归中性，其余按 70/170/320 分界", () => {
  assert.equal(hueFamily(30, 0.1), "warm");
  assert.equal(hueFamily(150, 0.1), "fresh");
  assert.equal(hueFamily(260, 0.1), "cool");
  assert.equal(hueFamily(30, 0.01), "neutral");
});

test("同一句 prompt 永远同一份候选（顺序与入参无关）", () => {
  const a = rankPresets("为我的咖啡品牌做一套主题，温暖的棕色", index);
  const b = rankPresets("为我的咖啡品牌做一套主题，温暖的棕色", {
    ...index,
    items: [...index.items].reverse(),
  });
  assert.deepEqual(
    a.map((x) => x.slug),
    b.map((x) => x.slug)
  );
  assert.equal(a[0]!.slug, "coffee-house");
});

test("圆角与明暗倾向也被读进去", () => {
  assert.equal(rankPresets("粗野主义方角 深色", index)[0]!.slug, "brutal-mono");
  assert.equal(rankPresets("健康冥想 柔和的绿色 圆润", index)[0]!.slug, "zen-green");
});

test("读不出信号时返回空数组，而不是瞎塞三套", () => {
  assert.deepEqual(rankPresets("帮我改一下", index), []);
  assert.deepEqual(rankPresets("", index), []);
});

test("用户显式给颜色时让位（不检索）", () => {
  assert.equal(shouldBypassShortlist("把主色改成 #3b82f6"), true);
  assert.equal(shouldBypassShortlist("背景用 oklch(0.98 0.01 80)"), true);
  assert.equal(shouldBypassShortlist("温暖的咖啡品牌"), false);
});

test("候选不全是同一色相族（避免每次被同一套带偏）", () => {
  const mono = ["a1", "a2", "a3"].map((s) => item(s, "warm", "soft", "温暖的咖啡 米色"));
  const other = item("b1", "cool", "soft", "温暖的咖啡 米色 蓝色点缀");
  const picked = rankPresets("温暖的咖啡", { ...index, items: [...mono, other] }, 3);
  assert.ok(new Set(picked.map((p) => p.slug)).size >= 2, JSON.stringify(picked));
  assert.equal(picked.length, 3);
});
