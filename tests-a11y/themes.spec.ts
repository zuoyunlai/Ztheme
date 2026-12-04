import { readdirSync, mkdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";

import AxeBuilder from "@axe-core/playwright";
import { expect, test } from "@playwright/test";

/**
 * 主题维度的真机审计：42 套 × 亮暗，跑夹具页 /themes/<id>/a11y。
 *
 * 规则集刻意收窄：只跑 color-contrast（真实渲染，能算叠层与半透明）与 target-size
 * （WCAG 2.2 AA 的点击目标）。键盘、ARIA、语义那些交给站点维度（app.spec.ts）。
 *
 * 默认不阻断：结果按主题写进 reports/a11y/themes/<slug>.json，跑 `npm run a11y:summary`
 * 汇总。要当门禁时加 A11Y_STRICT=1，违规即失败。
 */
const THEMES_DIR = join(process.cwd(), "public", "r", "themes");
const OUT_DIR = join(process.cwd(), "reports", "a11y", "themes");
const STRICT = process.env.A11Y_STRICT === "1";

const THEMES = readdirSync(THEMES_DIR)
  .filter((file) => file.endsWith(".json") && file !== "registry.json")
  .map((file) => file.replace(/\.json$/, ""))
  .sort();

type ViolationSummary = {
  id: string;
  impact: string | null;
  help: string;
  nodes: { target: string[]; html: string; failureSummary: string | null }[];
};

function summarize(violations: Awaited<ReturnType<AxeBuilder["analyze"]>>["violations"]): ViolationSummary[] {
  return violations.map((violation) => ({
    id: violation.id,
    impact: violation.impact ?? null,
    help: violation.help,
    nodes: violation.nodes.map((node) => ({
      target: node.target.map(String),
      html: node.html,
      failureSummary: node.failureSummary ?? null,
    })),
  }));
}

test.describe.configure({ mode: "serial" });

for (const slug of THEMES) {
  test(`主题 ${slug}：亮暗两种模式的对比度与点击目标`, async ({ page }) => {
    const response = await page.goto(`/themes/${slug}/a11y`, { waitUntil: "load" });
    expect(response?.status(), `${slug} 夹具页应可访问`).toBe(200);

    await page.waitForSelector('[data-a11y-scope="light"]');
    // 字体与动画稳定：字体度量会影响换行与对比度采样
    await page.evaluate(async () => {
      await document.fonts.ready;
      await new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(() => resolve(null))));
    });

    const report: Record<string, ViolationSummary[]> = {};
    for (const mode of ["light", "dark"] as const) {
      const results = await new AxeBuilder({ page })
        .include(`[data-a11y-scope="${mode}"]`)
        .withTags(["wcag2a", "wcag2aa", "wcag21aa", "wcag22aa"])
        .withRules(["color-contrast", "target-size"])
        .analyze();
      report[mode] = summarize(results.violations);
      if (STRICT) {
        expect(results.violations, `${slug} ${mode}`).toEqual([]);
      }
    }

    mkdirSync(OUT_DIR, { recursive: true });
    writeFileSync(join(OUT_DIR, `${slug}.json`), JSON.stringify(report, null, 2), "utf8");
  });
}
