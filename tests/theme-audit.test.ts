import assert from "node:assert/strict";
import test from "node:test";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";

import { AuditView } from "../components/audit/audit-view";
import type { ThemeStyles } from "../types/theme";
import type { StylesLike } from "../utils/contrast-check";
import { assembleAudit, badgeStateOf } from "../utils/theme-audit";
import { defaultPresets } from "../utils/theme-presets";
import { verifyTheme } from "../utils/theme-verified";

const SLUG = "modern-minimal";
const BASE = (defaultPresets as Record<string, { styles: ThemeStyles }>)[SLUG]!.styles;

function withLight(patch: Record<string, string>): ThemeStyles {
  return { ...BASE, light: { ...BASE.light, ...patch } };
}

function renderAudit(styles: ThemeStyles): string {
  const report = assembleAudit({ slug: SLUG, origin: "测试", source: "curated", styles });
  return renderToStaticMarkup(
    createElement(AuditView, {
      report,
      styles,
      themeId: SLUG,
      isPreset: true,
      isPublic: true,
      badgeUrl: "https://example.com/badge.svg",
      auditUrl: "https://example.com/audit",
    })
  );
}

function metricStatuses(html: string): string[] {
  const start = html.indexOf('<section class="bg-border grid');
  const end = html.indexOf("</section>", start);
  assert.ok(start >= 0 && end > start, "应渲染指标区");
  return Array.from(html.slice(start, end).matchAll(/<span class="sr-only">(.*?)<\/span>/g)).map(
    (match) => match[1]! 
  );
}

test("verified 与 verifyTheme 完全一致", () => {
  const styles = withLight({});
  const report = assembleAudit({ slug: SLUG, origin: "测试", source: "curated", styles });
  const verification = verifyTheme(SLUG, report.label, styles);

  assert.equal(report.verified, verification.ok);
  assert.equal(report.contrast.ok, verification.contrast.ok);
  assert.deepEqual(report.contrast.fails, verification.contrast.fails);
  assert.deepEqual(report.contrast.unknown, verification.contrast.unknown);
  assert.equal(report.rules.ok, verification.rules.ok);
  assert.deepEqual(report.cjk, verification.cjk);
});

test("规则失败集合与 verifyTheme 的 failed 一致", () => {
  const styles = withLight({});
  const report = assembleAudit({ slug: SLUG, origin: "测试", source: "curated", styles });
  const failed = report.rules.results.filter((item) => !item.ok).map((item) => item.about);
  assert.deepEqual(failed, verifyTheme(SLUG, report.label, styles).rules.failed);
});

test("三态映射：通过 / 无法判定 / 失败", () => {
  assert.equal(badgeStateOf(true, 3), "verified");
  assert.equal(badgeStateOf(false, 1), "unverified");
  assert.equal(badgeStateOf(false, 0), "failing");
  // 有已知失败时不能被 unknown 降级成「未验证」
  assert.equal(badgeStateOf(false, 1, 2), "failing");
  assert.equal(badgeStateOf(false, 0, 1), "failing");
});

test("对比度失败给出 failing，默认配对覆盖 light 与 dark", () => {
  const report = assembleAudit({
    slug: SLUG,
    origin: "测试",
    source: "derived",
    styles: withLight({ primary: "#ffffff", "primary-foreground": "#ffffff" }),
  });
  assert.equal(report.verified, false);
  assert.equal(report.badgeState, "failing");
  assert.ok(
    report.contrast.fails.some((item) => item.startsWith("light primary-foreground/primary"))
  );
  assert.ok(report.contrast.items.some((item) => item.scope === "dark"));
});

test("无法解析的颜色给出 unverified，而不是 failing", () => {
  const report = assembleAudit({
    slug: SLUG,
    origin: "测试",
    source: "derived",
    styles: withLight({ primary: "color-mix(in oklch, red, blue)" }),
  });
  assert.equal(report.verified, false);
  assert.ok(report.contrast.unknown.length > 0);
  assert.equal(report.badgeState, "unverified");
});

test("品牌按 id 字典序排在 light / dark 之后", () => {
  const styles: StylesLike = {
    ...BASE,
    brands: {
      zeta: { light: { primary: "#111111", "primary-foreground": "#ffffff" } },
      acme: { light: { primary: "#222222", "primary-foreground": "#ffffff" } },
    },
  };
  const report = assembleAudit({ slug: SLUG, origin: "测试", source: "derived", styles });
  const brandScopes = Array.from(
    new Set(
      report.contrast.items
        .filter((item) => item.scope.startsWith("brand:"))
        .map((item) => item.scope)
    )
  );
  assert.deepEqual(brandScopes, [
    "brand:acme light",
    "brand:acme dark",
    "brand:zeta light",
    "brand:zeta dark",
  ]);
});

test("报告带契约来源与计算时间", () => {
  const report = assembleAudit({
    slug: SLUG,
    origin: "测试",
    source: "curated",
    styles: withLight({}),
  });
  assert.ok(report.inputs.pairCount > 0);
  assert.ok(report.inputs.boundary > 0);
  assert.ok(Date.parse(report.inputs.computedAt) > 0);
  assert.equal(report.apca.advisory, true);
});

test("审计页装饰图形隐藏，按钮与指标保留等价文本", () => {
  const html = renderAudit(withLight({}));
  const modeButton =
    /<button\b[^>]*aria-label="(?:切换到深色模式|切换到浅色模式)"[^>]*>[\s\S]*?<\/button>/.exec(
      html
    )?.[0];
  assert.ok(modeButton, "明暗按钮应保留可访问名");
  assert.match(modeButton!, /<svg\b[^>]*aria-hidden="true"/);

  const stateSummary = /<span class="flex items-center gap-2 font-medium">[\s\S]*?<\/span>/.exec(
    html
  )?.[0];
  assert.ok(stateSummary);
  assert.match(stateSummary!, /<svg\b[^>]*aria-hidden="true"/);
  assert.ok(stateSummary!.includes("自检通过"));
  assert.ok(html.includes("对比度、规则、CJK 三项都通过"));

  const dots = html.match(/<span\b[^>]*class="[^"]*size-1\.5 rounded-full[^"]*"[^>]*>/g) ?? [];
  assert.ok(dots.length > 0);
  for (const dot of dots) assert.match(dot, /aria-hidden="true"/);

  assert.deepEqual(metricStatuses(html), ["通过", "通过", "通过", "参考"]);
});

test("失败指标的屏幕阅读器文本随结论变化", () => {
  const html = renderAudit(withLight({ primary: "#ffffff", "primary-foreground": "#ffffff" }));
  assert.deepEqual(metricStatuses(html), ["未通过", "通过", "通过", "参考"]);
});

test("失败行给出「改前景 / 改背景」深链，且带被审主题的 slug", () => {
  // 故意把 muted-foreground 压到不达标，制造一条 fail
  const styles = withLight({ "muted-foreground": "#f2f2f2" });
  const html = renderAudit(styles);

  assert.ok(html.includes("改前景"), "失败行应有「改前景」入口");
  assert.ok(html.includes("改背景"), "失败行应有「改背景」入口");
  // 链接必须带 slug：不带就打开「上次编辑的主题」，不是被审这套
  assert.match(
    html,
    /href="\/editor\/theme\?preset=modern-minimal&amp;tab=colors&amp;highlight=muted-foreground"/,
    "前景深链应带 slug + tab=colors + highlight"
  );
  assert.match(
    html,
    /href="\/editor\/theme\?preset=modern-minimal&amp;tab=colors&amp;highlight=muted"/,
    "背景深链应指向该配对的背景令牌"
  );
});
