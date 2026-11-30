import assert from "node:assert/strict";
import test from "node:test";

import { verifyTheme } from "../utils/theme-verified";
import { defaultPresets } from "../utils/theme-presets";
import { PRESET_RULES } from "../utils/preset-rules";

const clone = (slug: string) =>
  JSON.parse(JSON.stringify(defaultPresets[slug].styles)) as {
    light: Record<string, unknown>;
    dark: Record<string, unknown>;
  };

test("42 套预设全部 verified", () => {
  const bad: string[] = [];
  for (const [slug, preset] of Object.entries(defaultPresets)) {
    const report = verifyTheme(slug, preset.label ?? slug, preset.styles as never);
    if (!report.ok) {
      bad.push(
        slug +
          "：" +
          [
            report.contrast.ok
              ? ""
              : "对比度 " + report.contrast.fails.concat(report.contrast.unknown).join("、"),
            report.rules.ok ? "" : "规则 " + report.rules.failed.join("、"),
            report.cjk.ok
              ? ""
              : "CJK " +
                report.cjk.checks
                  .filter((check) => !check.ok)
                  .map((check) => check.detail)
                  .join("；"),
          ]
            .filter(Boolean)
            .join(" | ")
      );
    }
  }
  assert.deepEqual(bad, []);
});

test("对比度解析不了（unknown）时不算通过", () => {
  const styles = clone("modern-minimal");
  styles.light.primary = "color-mix(in oklab, red, blue)";
  const report = verifyTheme("modern-minimal", "Modern Minimal", styles as never);
  assert.equal(report.contrast.ok, false);
  assert.ok(report.contrast.unknown.length > 0, "unknown 必须出现在依据里");
  assert.equal(report.ok, false);
});

test("没有人工规则的预设，规则腿仍是派生事实（basis=derived）", () => {
  const slug = Object.keys(defaultPresets).find((name) => !(name in PRESET_RULES));
  assert.ok(slug, "至少有一套预设没有人工规则");
  const styles = JSON.parse(JSON.stringify(defaultPresets[slug!].styles)) as {
    light: Record<string, unknown>;
    dark: Record<string, unknown>;
  };
  styles.light.radius = "1.5rem";
  styles.dark.radius = "1.5rem";
  const report = verifyTheme(slug!, defaultPresets[slug!].label ?? slug!, styles as never);
  // 期望值由同一份令牌派生，所以改令牌不会让断言失败——如实标出，
  // 徽章文案不能自称做了独立的质量判断。
  assert.equal(report.rules.basis, "derived");
  assert.equal(report.rules.ok, true);
});

test("人工规则（curated）能独立失败：改圆角会让规则腿红", () => {
  const styles = clone("modern-minimal");
  styles.light.radius = "1.5rem";
  styles.dark.radius = "1.5rem";
  const report = verifyTheme("modern-minimal", "Modern Minimal", styles as never);
  assert.equal(report.rules.basis, "curated");
  assert.equal(report.rules.ok, false);
  assert.equal(report.ok, false);
});

test("对比度出现 fail 时不算通过", () => {
  const styles = clone("modern-minimal");
  styles.light.foreground = styles.light.background;
  const report = verifyTheme("modern-minimal", "Modern Minimal", styles as never);
  assert.equal(report.contrast.ok, false);
  assert.ok(report.contrast.fails.length > 0);
  assert.equal(report.ok, false);
});

test("零配对时对比度腿不再默认通过（只声明字体令牌）", () => {
  const fontOnly = {
    "font-sans": 'Inter, "PingFang SC", sans-serif',
    "font-serif": 'Lora, "Songti SC", serif',
  };
  const report = verifyTheme(
    "modern-minimal",
    "x",
    { light: { ...fontOnly }, dark: { ...fontOnly } } as never
  );
  assert.equal(report.contrast.ok, false);
  assert.ok(report.contrast.unknown.some((item) => item.includes("没有任何可判定")));
  assert.equal(report.ok, false);
});

test("缺字体令牌时 CJK 不通过", () => {
  const styles = clone("modern-minimal");
  delete styles.light["font-sans"];
  delete styles.dark["font-sans"];
  const report = verifyTheme("modern-minimal", "Modern Minimal", styles as never);
  assert.equal(report.cjk.ok, false);
  assert.equal(report.ok, false);
});
