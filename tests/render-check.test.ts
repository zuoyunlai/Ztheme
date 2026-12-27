import assert from "node:assert/strict";
import { test } from "node:test";
import {
  containsCjk,
  evaluateRenderFacts,
  isLargeText,
  signatureOf,
  type RenderFact,
} from "../utils/render-check";

function fact(overrides: Partial<RenderFact> = {}): RenderFact {
  return {
    routeId: "home",
    path: "/",
    viewport: "desktop",
    colorScheme: "light",
    locator: { selector: "main p", textSample: "Hello world" },
    fontSizePx: 16,
    fontWeight: 400,
    foreground: "rgb(50, 50, 50)",
    background: "rgb(255, 255, 255)",
    ...overrides,
  };
}

test("containsCjk 识别基本区汉字，不把纯拉丁文本当 CJK", () => {
  assert.equal(containsCjk("中文测试"), true);
  assert.equal(containsCjk("Hello 世界"), true);
  assert.equal(containsCjk("Hello world"), false);
  assert.equal(containsCjk("12345"), false);
});

test("large text 阈值：≥24px 或 ≥18.66px 且 bold", () => {
  assert.equal(isLargeText(24, 400), true);
  assert.equal(isLargeText(18.66, 700), true);
  assert.equal(isLargeText(18.66, 600), false);
  assert.equal(isLargeText(16, 700), false);
});

test("theme profile：正常对比度通过，低对比度判 fail", () => {
  const ok = evaluateRenderFacts({ profile: "theme", facts: [fact()] });
  assert.equal(ok.ok, true);
  assert.equal(ok.findings.length, 1);
  assert.equal(ok.findings[0]!.ruleId, "RR-1.contrast.composited");
  assert.equal(ok.findings[0]!.status, "pass");

  const bad = evaluateRenderFacts({
    profile: "theme",
    facts: [fact({ foreground: "rgb(255, 255, 255)", background: "rgb(250, 250, 250)" })],
  });
  assert.equal(bad.ok, false);
  assert.equal(bad.findings[0]!.status, "fail");
  assert.ok((bad.findings[0]!.measured?.contrast as number) < 4.5);
});

test("theme profile：背景无法合成/颜色无法解析 → unknown，绝不判 pass", () => {
  const unresolvable = evaluateRenderFacts({
    profile: "theme",
    facts: [fact({ background: null, backgroundIssue: "background-unresolvable:gradient" })],
  });
  assert.equal(unresolvable.ok, null);
  assert.equal(unresolvable.findings[0]!.status, "unknown");
  assert.match(unresolvable.findings[0]!.reason ?? "", /background-unresolvable/);

  const unparseable = evaluateRenderFacts({
    profile: "theme",
    facts: [fact({ foreground: "color-mix(in oklch, red, blue)" })],
  });
  assert.equal(unparseable.findings[0]!.status, "unknown");
  assert.equal(unparseable.findings[0]!.reason, "color-unparseable");
});

test("theme profile：大号文本使用 3.0 阈值，小号加粗仍用 4.5", () => {
  const large = evaluateRenderFacts({
    profile: "theme",
    facts: [fact({ fontSizePx: 24, foreground: "rgb(140, 140, 140)", background: "rgb(255, 255, 255)" })],
  });
  assert.equal(large.findings[0]!.status, "pass");
  assert.equal(large.findings[0]!.threshold?.min, 3);

  const boldSmall = evaluateRenderFacts({
    profile: "theme",
    facts: [fact({ fontSizePx: 16, fontWeight: 700, foreground: "rgb(140, 140, 140)", background: "rgb(255, 255, 255)" })],
  });
  assert.equal(boldSmall.findings[0]!.threshold?.min, 4.5);
});

test("theme profile：CJK 节点追加溢出与字体规则；非 CJK 节点不追加", () => {
  const latin = evaluateRenderFacts({ profile: "theme", facts: [fact()] });
  assert.equal(latin.findings.length, 1);

  const cjk = evaluateRenderFacts({
    profile: "theme",
    facts: [
      fact({
        locator: { selector: "main p", textSample: "设置" },
        overflow: { horizontal: false, clipped: false, scrollWidth: 100, clientWidth: 100 },
        fontLoaded: true,
        cjkFallback: true,
      }),
    ],
  });
  const ids = cjk.findings.map((f) => f.ruleId).sort();
  assert.deepEqual(ids, ["RR-1.contrast.composited", "RR-2.cjk.overflow", "RR-3.font.fallback"]);
  assert.equal(cjk.ok, true);
});

test("cjk profile：只判 CJK 节点；缺 dark 模式 → CJK-R4 unknown，整体 ok=null", () => {
  const ev = evaluateRenderFacts({
    profile: "cjk",
    colorSchemesRan: ["light"],
    facts: [
      fact({ locator: { selector: "main p", textSample: "设置" } }),
      fact({ locator: { selector: "main p", textSample: "Hello" } }),
    ],
  });
  // 只有一条 CJK 节点进入判定；字体和溢出未测 → unknown
  assert.equal(ev.summary.total, 4); // 对比度 + 溢出 + 字体 + CJK-R4
  const mode = ev.findings.find((f) => f.ruleId === "CJK-R4.mode.both");
  assert.equal(mode?.status, "unknown");
  assert.equal(ev.ok, null);
  assert.match(mode?.reason ?? "", /mode-missing:dark/);
});

test("字体回退缺失/加载失败 → fail，原因码可区分", () => {
  const fallback = evaluateRenderFacts({
    profile: "cjk",
    colorSchemesRan: ["light", "dark"],
    facts: [
      fact({
        locator: { selector: "main p", textSample: "设置" },
        overflow: { horizontal: false, clipped: false },
        fontLoaded: true,
        cjkFallback: false,
      }),
    ],
  });
  assert.equal(fallback.ok, false);
  const fontFinding = fallback.findings.find((f) => f.ruleId === "CJK-R1.font.resolved");
  assert.equal(fontFinding?.status, "fail");
  assert.equal(fontFinding?.reason, "cjk-fallback-missing");
});

test("溢出：裁切或横向溢出判 fail", () => {
  const ev = evaluateRenderFacts({
    profile: "cjk",
    colorSchemesRan: ["light", "dark"],
    facts: [
      fact({
        locator: { selector: "main button", textSample: "保存并继续" },
        overflow: { horizontal: true, clipped: true, scrollWidth: 212, clientWidth: 196, tolerancePx: 1 },
        fontLoaded: true,
        cjkFallback: true,
      }),
    ],
  });
  const overflow = ev.findings.find((f) => f.ruleId === "CJK-R3.overflow.clip");
  assert.equal(overflow?.status, "fail");
  assert.equal(overflow?.measured?.scrollWidth, 212);
  assert.equal(ev.ok, false);
});

test("签名稳定：同一定位跨运行一致，与度量数值无关", () => {
  const a = signatureOf({
    ruleId: "RR-1.contrast.composited",
    routeId: "home",
    path: "/",
    state: "default",
    viewport: "desktop",
    colorScheme: "light",
    selector: "main p",
    textSample: "Hello   world",
    min: 4.5,
  });
  const b = signatureOf({
    ruleId: "RR-1.contrast.composited",
    routeId: "home",
    path: "/",
    state: "default",
    viewport: "desktop",
    colorScheme: "light",
    selector: "main p",
    textSample: "Hello world",
    min: 4.5,
  });
  assert.equal(a, b);
  assert.match(a, /^sha256:[0-9a-f]{64}$/);
});
