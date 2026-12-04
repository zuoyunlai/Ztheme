import { defineConfig, devices } from "@playwright/test";

/**
 * 真机无障碍审计的 Playwright 配置。
 *
 * 与单元测试分开：`npm test` 跑的是 node --test（tests/**），这里只跑 tests-a11y/**。
 * 站点不在这里起：本地用已运行的 dev（3001），CI 用 `A11Y_BASE_URL` 指过去。
 *
 * 稳定性约定（见设计 §8.5）：固定 locale / timezone / colorScheme / DPR，
 * 并发 2；阈值与规则集在 spec 里，不在配置里。
 */
const baseURL = process.env.A11Y_BASE_URL ?? "http://127.0.0.1:3001";

export default defineConfig({
  testDir: "tests-a11y",
  fullyParallel: false,
  workers: Number(process.env.A11Y_WORKERS ?? 2),
  retries: 0,
  timeout: 90_000,
  expect: { timeout: 10_000 },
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
