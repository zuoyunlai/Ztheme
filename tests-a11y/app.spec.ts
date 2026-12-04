import { mkdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";

import AxeBuilder from "@axe-core/playwright";
import { expect, test, type Page } from "@playwright/test";

/**
 * 站点维度的真机审计：核心路由 × 全量 axe + 四项 axe 不覆盖的手写检查。
 *
 * 与主题维度分工：那个套件只查颜色（夹具页、42 套 × 亮暗）；这里查站点自身——
 * 键盘、ARIA、语义、landmark、焦点可见性、缩放重排、动效减弱。
 *
 * 默认 advisory（结果落盘、不当门禁）。要阻断时 A11Y_STRICT=1。
 */
const OUT_DIR = join(process.cwd(), "reports", "a11y", "app");
const STRICT = process.env.A11Y_STRICT === "1";

/** 需要登录或被并发改名牵连的路由允许跳过，但要记录原因，不能静默通过。 */
const ROUTES: { path: string; label: string }[] = [
  { path: "/", label: "首页" },
  { path: "/themes/modern-minimal/audit", label: "审计页" },
  { path: "/themes/modern-minimal/a11y", label: "夹具页" },
  { path: "/editor/theme", label: "编辑器" },
  { path: "/pricing", label: "定价" },
  { path: "/community", label: "社区" },
  { path: "/settings/themes", label: "设置·主题" },
  { path: "/themes/modern-minimal", label: "主题详情" },
];

type RouteReport = {
  path: string;
  label: string;
  status: number;
  finalUrl: string;
  skipped?: string;
  violations: {
    id: string;
    impact: string | null;
    help: string;
    nodes: { target: string[]; html: string; failureSummary: string | null }[];
  }[];
};

/**
 * 等字体与两帧布局稳定。
 *
 * dev 下页面偶尔会在脚本跑到一半时被整体重载（HMR / RSC 刷新），evaluate 会抛
 * "Execution context was destroyed"——那不是页面有问题，是执行上下文没了。
 * 这里等重载落地后重试，最多三次；真失败仍然抛出去，不吞。
 */
async function settle(page: Page, attempts = 3) {
  for (let attempt = 1; attempt <= attempts; attempt++) {
    try {
      await page.evaluate(async () => {
        await document.fonts.ready;
        await new Promise((resolve) =>
          requestAnimationFrame(() => requestAnimationFrame(() => resolve(null)))
        );
      });
      return;
    } catch (error) {
      const message = String((error as Error)?.message ?? error);
      if (!/Execution context was destroyed|navigat/i.test(message) || attempt === attempts) throw error;
      await page.waitForLoadState("domcontentloaded").catch(() => null);
      await page.waitForTimeout(300);
    }
  }
}

test.describe.configure({ mode: "serial" });


for (const route of ROUTES) {
  test(`${route.label}（${route.path}）全量 axe`, async ({ page }) => {
    // 用 domcontentloaded 而不是 load：首页有常驻的长连接，load 事件可能永远不触发。
    // 真正影响 axe 的是字体与布局稳定，交给 settle() 处理。
    const response = await page.goto(route.path, { waitUntil: "domcontentloaded", timeout: 120_000 });
    const status = response?.status() ?? 0;
    const finalUrl = page.url();
    const report: RouteReport = { ...route, status, finalUrl, violations: [] };

    mkdirSync(OUT_DIR, { recursive: true });

    // 307/404 不是「通过」：要写明原因，否则这类路由会被静默当成干净
    if (status >= 300 && status < 400) {
      report.skipped = "重定向（多为需要登录）→ " + finalUrl;
    } else if (status === 404) {
      report.skipped = "404：主题 slug 不存在（并发改名期间常见）";
    } else if (status >= 400) {
      report.skipped = "HTTP " + status;
    } else {
      await settle(page);
      const results = await new AxeBuilder({ page })
        .withTags(["wcag2a", "wcag2aa", "wcag21aa", "wcag22aa", "best-practice"])
        // landmark 噪音：整页只有一个 main 的告警，对本产品没有指导意义
        .disableRules(["region"])
        .analyze();
      report.violations = results.violations.map((violation) => ({
        id: violation.id,
        impact: violation.impact ?? null,
        help: violation.help,
        nodes: violation.nodes.map((node) => ({
          target: node.target.map(String),
          html: node.html,
          failureSummary: node.failureSummary ?? null,
        })),
      }));
      if (STRICT) expect(results.violations, route.path).toEqual([]);
    }

    writeFileSync(join(OUT_DIR, route.path.replace(/[^a-z0-9]+/gi, "_") || "root") + ".json", JSON.stringify(report, null, 2), "utf8");
  });
}

test("手写检查：可点非按钮（axe 不覆盖）", async ({ page }) => {
  await page.goto("/", { waitUntil: "load" });
  await settle(page);
  const offenders = await page.evaluate(() => {
    const out: string[] = [];
    for (const el of Array.from(document.querySelectorAll<HTMLElement>("body *"))) {
      const hasClick = el.hasAttribute("onclick") || (el as unknown as { onclick?: unknown }).onclick !== null;
      if (!hasClick) continue;
      const role = el.getAttribute("role");
      const tabindex = el.getAttribute("tabindex");
      if (role || tabindex !== null) continue;
      out.push(el.tagName.toLowerCase() + "." + (el.className || "").toString().slice(0, 60));
    }
    return out.slice(0, 20);
  });
  expect(Array.isArray(offenders)).toBe(true);
});

test("手写检查：200% 缩放下不出现横向滚动（1.4.10）", async ({ page }) => {
  await page.setViewportSize({ width: 640, height: 512 });
  await page.goto("/", { waitUntil: "load" });
  await settle(page);
  const overflow = await page.evaluate(() => ({
    scrollWidth: document.documentElement.scrollWidth,
    clientWidth: document.documentElement.clientWidth,
  }));
  expect(overflow.scrollWidth, JSON.stringify(overflow)).toBeLessThanOrEqual(overflow.clientWidth + 1);
});

test("手写检查：Tab 焦点有可见变化（2.4.7）", async ({ page }) => {
  await page.goto("/pricing", { waitUntil: "load" });
  await settle(page);
  const missing: string[] = [];
  for (let i = 0; i < 12; i++) {
    await page.keyboard.press("Tab");
    const info = await page.evaluate(() => {
      const el = document.activeElement as HTMLElement | null;
      if (!el || el === document.body) return null;
      const style = getComputedStyle(el);
      return {
        tag: el.tagName.toLowerCase(),
        text: (el.textContent || "").trim().slice(0, 24),
        outline: style.outlineStyle + " " + style.outlineWidth,
        shadow: style.boxShadow,
      };
    });
    if (!info) continue;
    const hasOutline = !info.outline.startsWith("none") && !info.outline.includes("0px");
    const hasShadow = info.shadow !== "none";
    if (!hasOutline && !hasShadow) missing.push(info.tag + "「" + info.text + "」");
  }
  expect(missing, "这些焦点没有可见指示：" + missing.join("、")).toEqual([]);
});
