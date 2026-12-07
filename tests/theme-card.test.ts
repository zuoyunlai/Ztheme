import assert from "node:assert/strict";
import test from "node:test";

import { renderThemeCard } from "../utils/theme-card";
import { defaultPresets } from "../utils/theme-presets";

type Preset = { label?: string; styles: never };
const presets = defaultPresets as unknown as Record<string, Preset>;

test("规格卡包含定位、令牌表、两级约束与用法", () => {
  const p = presets["modern-minimal"]!;
  const md = renderThemeCard({
    slug: "modern-minimal",
    label: p.label,
    origin: "内置预设",
    styles: p.styles,
    source: "curated",
  });
  assert.ok(md.startsWith("# Modern Minimal（modern-minimal）"));
  assert.ok(md.includes("## 令牌"));
  assert.ok(md.includes("## 硬约束（脚本可复算）"));
  assert.ok(md.includes("## 建议（不是硬约束）"));
  assert.ok(md.includes("## 用法"));
  // advisory 必须原样出现在「建议」段，而不是混进硬约束
  const [hardPart, advicePart] = md.split("## 建议（不是硬约束）");
  assert.ok(hardPart!.includes("control 圆角档位应为 md"));
  assert.ok(advicePart!.includes("不要给正文加阴影或描边"));
  assert.ok(!hardPart!.includes("不要给正文加阴影或描边"));
});

test("派生规则的主题也能出卡（不依赖人工规则）", () => {
  const slug = Object.keys(presets)
    .sort()
    .find((s) => s !== "modern-minimal")!;
  const md = renderThemeCard({
    slug,
    label: presets[slug]!.label,
    origin: "内置预设",
    styles: presets[slug]!.styles,
    source: "derived",
  });
  assert.ok(md.includes("（" + slug + "）"));
  assert.ok(md.includes("来源：内置预设（规则 derived"));
});

test("未知主题名也不会崩，只是没有人工定位语", () => {
  const md = renderThemeCard({
    slug: "brand-new",
    label: "Brand New",
    origin: "用户/社区主题",
    styles: { light: {}, dark: {} } as never,
    source: "derived",
  });
  assert.ok(md.includes("# Brand New（brand-new）"));
  assert.ok(md.includes("## 硬约束（脚本可复算）"));
});
