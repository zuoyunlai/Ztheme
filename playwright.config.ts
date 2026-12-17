import { defineConfig, devices } from "@playwright/test";

/**
 * 真机无障碍审计的 Playwright 配置。
 *
 * 与单元测试分开：`npm test` 跑的是 node --test（tests/**），这里只跑 tests-a11y/**。
 * 站点不在这里起：本地可用已运行的 dev（3001）并通过 A11Y_BASE_URL 指过去；
 * 没有现成站点时自起专用 dev，默认 3101（避开主 dev 的 3001），A11Y_PORT 可覆盖。
 *
 * 稳定性约定（见设计 §8.5）：固定 locale / timezone / colorScheme / DPR，
 * 并发 2；阈值与规则集在 spec 里，不在配置里。
 */
const a11yPort = process.env.A11Y_PORT ?? "3101";
const baseURL = process.env.A11Y_BASE_URL ?? `http://127.0.0.1:${a11yPort}`;

export default defineConfig({
  testDir: "tests-a11y",
  fullyParallel: false,
  workers: Number(process.env.A11Y_WORKERS ?? 2),
  // dev server 在按需编译时会有偶发导航超时；进 CI 应改跑生产构建
  retries: 1,
  // dev 下首次访问要现编译整条路由，90s 不够；生产构建会快得多
  timeout: 180_000,
  expect: { timeout: 10_000 },
  // 门禁（smoke）要能独立跑：没有现成站点时自起 dev；A11Y_BASE_URL 指过去时不动它。
  // predev 会顺手初始化本地 pglite；smoke 路由本身不查库，CI 无库也能跑。
  webServer: process.env.A11Y_BASE_URL
    ? undefined
    : {
        command: `npm run dev:a11y -- -p ${a11yPort}`,
        url: baseURL,
        reuseExistingServer: true,
        timeout: 180_000,
      },
  reporter: [
    ["list"],
    ["json", { outputFile: "reports/a11y/playwright-raw.json" }],
  ],
  use: {
    baseURL,
    locale: "zh-CN",
    timezoneId: "Asia/Shanghai",
    colorScheme: "light",
    deviceScaleFactor: 1,
    reducedMotion: "no-preference",
    trace: "off",
    screenshot: "off",
  },
  projects: [{ name: "chromium", use: { ...devices["Desktop Chrome"] } }],
});
