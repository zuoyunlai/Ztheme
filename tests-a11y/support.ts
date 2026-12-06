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
  // resizable handle 的 aria-valuenow 由 react-resizable-panels 在客户端注册后写入；
  // axe 跑得比水合早会读到服务端 HTML，误报 aria-required-attr。
  await page
    .waitForFunction(
      () => {
        const handles = Array.from(
          document.querySelectorAll('[data-slot="resizable-handle"]')
        );
        return handles.every((element) => element.getAttribute("aria-valuenow") !== null);
      },
      null,
      { timeout: 5_000 }
    )
    .catch(() => null);
  // 客户端内容/入场动画：motion 的初始 opacity 是 0，axe 扫到中间帧会误报对比度；
  // 社区页的 h1 也在客户端组件里，等它出现再扫。
  await page
    .waitForFunction(
      () => {
        const h1 = document.querySelector("h1");
        if (!h1) return false;
        const animated = Array.from(document.querySelectorAll('[style*="opacity"]'));
        return animated.every((element) => Number(getComputedStyle(element).opacity) >= 0.99);
      },
      null,
      { timeout: 5_000 }
    )
    .catch(() => null);
  return response?.status() ?? 0;
}
