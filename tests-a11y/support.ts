import type { Page } from "@playwright/test";

/**
 * 等页面稳定：字体就绪 + 两帧布局。
 *
 * dev 下页面偶尔会在脚本跑到一半时被整体重载（HMR / RSC 刷新），`evaluate` 会抛
 * "Execution context was destroyed"——那不是页面有问题，是执行上下文没了。
 * 这里等重载落地后重试，最多三次；真失败仍然抛出去，不吞。
 *
 * 两个套件共用：主题维度与站点维度都会撞到同一件事。
 */
export async function settle(page: Page, attempts = 3): Promise<void> {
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
      if (!/Execution context was destroyed|navigat/i.test(message) || attempt === attempts) {
        throw error;
      }
      await page.waitForLoadState("domcontentloaded").catch(() => null);
      await page.waitForTimeout(300);
    }
  }
}

/**
 * 打开页面并等它稳定。
 *
 * 用 domcontentloaded 而不是 load：首页有常驻长连接，load 事件可能永远不触发；
 * 真正影响 axe 的是字体与布局，交给 settle()。
 */
export async function openAndSettle(page: Page, path: string): Promise<number> {
  const response = await page.goto(path, { waitUntil: "domcontentloaded", timeout: 120_000 });
  await settle(page);
  return response?.status() ?? 0;
}
