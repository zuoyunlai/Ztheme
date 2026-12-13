import AxeBuilder from "@axe-core/playwright";
import { expect, test } from "@playwright/test";

import { openAndSettle } from "./support";

/**
 * 门禁级无障碍冒烟。
 *
 * 与 `app.spec.ts` 分工：那边是 advisory 全量审计（8 条路由、结果落盘、默认不阻断）；
 * 这里是**进 verify / CI 的硬门禁**，只覆盖不依赖登录与数据库的稳定路由，
 * 违规即失败。规则集取 WCAG 2.0/2.1/2.2 A+AA；`region`（页面只能有一个 main）
 * 在本产品上是模板噪音，与全量套件保持同一豁免。
 *
 * 新增路由前先确认：未登录可 200、不查库、不依赖并发改名。
 */
const ROUTES: { path: string; label: string }[] = [
  { path: "/", label: "首页" },
  { path: "/pricing", label: "定价" },
  { path: "/themes/modern-minimal/a11y", label: "夹具页" },
  { path: "/en", label: "English home" },
];

test.describe.configure({ mode: "serial" });

for (const route of ROUTES) {
  test(`${route.label}（${route.path}）axe 无违规`, async ({ page }) => {
    const status = await openAndSettle(page, route.path);
    expect(status, `${route.path} 应可访问`).toBe(200);

    const results = await new AxeBuilder({ page })
      .withTags(["wcag2a", "wcag2aa", "wcag21aa", "wcag22aa"])
      .disableRules(["region"])
      .analyze();

    expect(
      results.violations.map((violation) => ({
        id: violation.id,
        impact: violation.impact ?? null,
        // 只留前 5 个节点，失败信息够定位又不刷屏
        nodes: violation.nodes.slice(0, 5).map((node) => node.target.map(String)),
      }))
    ).toEqual([]);
  });
}
