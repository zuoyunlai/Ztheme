import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import test from "node:test";

import { apcaLc, evaluateThemeContrastApca, toSrgb255, wcagRatio } from "../utils/contrast-apca";
import {
  apcaLc as scriptApcaLc,
  toSrgb255 as scriptToSrgb255,
  wcagRatio as scriptWcagRatio,
} from "../scripts/lib/apca.mjs";

type Row = { fg: string; bg: string; wcag: number; lc: number };
const snap = JSON.parse(readFileSync(join(process.cwd(), "data", "apca-parity.json"), "utf8")) as {
  version?: string;
  rows: Row[];
};

// 颜色数学唯一实现在 utils/color-core.mjs（TS 与门禁脚本共用）；
// 这份快照是公式与解析行为的回归锚点，任何漂移这里或 `npm run check:parity` 会失败。
test("TS 侧复现 data/apca-parity.json 全部行", () => {
  for (const row of snap.rows) {
    const lc = apcaLc(row.fg, row.bg);
    const w = wcagRatio(row.fg, row.bg);
    assert.ok(lc !== null && Math.abs(lc - row.lc) < 0.01, "APCA " + row.fg + "/" + row.bg);
    assert.ok(w !== null && Math.abs(w - row.wcag) < 0.01, "WCAG " + row.fg + "/" + row.bg);
  }
});

test("外部锚点：APCA 公开参考值", () => {
  assert.ok(Math.abs((apcaLc("#000000", "#ffffff") ?? 0) - 106.04) < 0.05);
  assert.ok(Math.abs((apcaLc("#ffffff", "#000000") ?? 0) + 107.88) < 0.05);
});

test("APCA 对极性敏感：同一对换个方向量值不同", () => {
  const a = apcaLc("#767676", "#ffffff") ?? 0;
  const b = apcaLc("#ffffff", "#767676") ?? 0;
  assert.ok(Math.sign(a) !== Math.sign(b), a + " / " + b);
});

test("toSrgb255 支持 hex / rgb / oklch", () => {
  assert.deepEqual(toSrgb255("#000000"), [0, 0, 0]);
  assert.deepEqual(toSrgb255("rgb(255, 255, 255)"), [255, 255, 255]);
  const ok = toSrgb255("oklch(1 0 0)") ?? [-1, -1, -1];
  assert.ok(Math.abs(ok[0] - 255) < 1 && Math.abs(ok[2] - 255) < 1);
});

test("toSrgb255 拒绝半透明色：没有底色就不能假装是不透明的", () => {
  assert.equal(toSrgb255("rgba(255, 255, 255, 0.5)"), null);
  assert.equal(toSrgb255("rgb(255 255 255 / 50%)"), null);
  assert.equal(toSrgb255("oklch(1 0 0 / 50%)"), null);
  // alpha=1 仍然可用
  assert.deepEqual(toSrgb255("rgba(255, 255, 255, 1)"), [255, 255, 255]);
  const ok = toSrgb255("oklch(1 0 0)") ?? [-1, -1, -1];
  assert.ok(ok.every((v) => Math.abs(v - 255) < 0.01), String(ok));
});

test("toSrgb255 支持 hsl 与命名色（与 WCAG 的 culori 口径对齐）", () => {
  assert.deepEqual(toSrgb255("black"), [0, 0, 0]);
  assert.deepEqual(toSrgb255("white"), [255, 255, 255]);
  const hsl = toSrgb255("hsl(0 0% 0%)") ?? [-1, -1, -1];
  assert.ok(hsl.every((v) => v === 0), String(hsl));
  const hsla = toSrgb255("hsla(0 0% 0% / 50%)");
  assert.equal(hsla, null);
});

test("门禁脚本侧与 TS 侧共用颜色核心（hsl / 命名色 / 半透明）", () => {
  const cases: [string, string][] = [
    ["hsl(0 0% 0%)", "white"],
    ["white", "black"],
    ["hsla(0 0% 0% / 50%)", "#ffffff"],
    ["#ffffff66", "#000000"],
  ];
  for (const [fg, bg] of cases) {
    assert.deepEqual(scriptToSrgb255(fg), toSrgb255(fg), fg);
    assert.equal(scriptWcagRatio(fg, bg), wcagRatio(fg, bg), fg + "/" + bg);
    assert.equal(scriptApcaLc(fg, bg), apcaLc(fg, bg), fg + "/" + bg);
  }
  assert.equal(scriptToSrgb255("hsla(0 0% 0% / 50%)"), null);
});

test("evaluateThemeContrastApca 覆盖 brands 下的 light/dark", () => {
  const found = evaluateThemeContrastApca(
    {
      light: { primary: "#000000", "primary-foreground": "#ffffff" },
      brands: {
        acme: {
          light: { primary: "#767676", "primary-foreground": "#000000" },
          dark: { primary: "#000000", "primary-foreground": "#ffffff" },
        },
      },
    },
    [["primary", "primary-foreground", 3]]
  );
  assert.deepEqual(
    found.map((f) => f.mode),
    ["brand:acme light"]
  );
});

test("toSrgb255 拒绝尾随垃圾、重复小数点与非有限数", () => {
  const invalid = [
    "rgb(1, 2, 3) trailing",
    "rgba(1, 2, 3, 0.5) trailing",
    "oklch(0.5 0.1 20) trailing",
    "rgb(1.2.3, 2, 3)",
    "rgba(1, 2, 3, 0.5.6)",
    "oklch(0.5 0.1.2 20)",
    "oklch(0.5 0.1 20 / 0.5.6)",
    "rgb(Infinity, 0, 0)",
    "rgba(1, 2, 3, Infinity)",
    "oklch(Infinity 0 0)",
    "oklch(0.5 0.1 20 / Infinity)",
    `rgb(${"9".repeat(400)}, 0, 0)`,
  ];
  for (const value of invalid) assert.equal(toSrgb255(value), null, value);
});

test("C3-c：WCAG 放行但 APCA 不足会被检出", () => {
  const found = evaluateThemeContrastApca(
    { light: { primary: "#767676", "primary-foreground": "#000000" } },
    [["primary", "primary-foreground", 3]]
  );
  assert.equal(found.length, 1);
  assert.ok(found[0]!.lc > 0 && found[0]!.lc < 60);
});

test("C3-c：WCAG 已不过的不重复报", () => {
  const found = evaluateThemeContrastApca(
    { light: { primary: "#eeeeee", "primary-foreground": "#f0f0f0" } },
    [["primary", "primary-foreground", 4.5]]
  );
  assert.deepEqual(found, []);
});

test("C3-c：可传角色解析函数而非固定阈值", () => {
  const styles = { light: { primary: "#6b7280", "primary-foreground": "#ffffff" } };
  const pairs: [string, string, number][] = [["primary", "primary-foreground", 3]];
  const strict = evaluateThemeContrastApca(styles, pairs, 99);
  const lax = evaluateThemeContrastApca(styles, pairs, () => 0);
  assert.equal(strict.length, 1);
  assert.equal(lax.length, 0);
});
