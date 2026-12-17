#!/usr/bin/env node
/**
 * 重新生成 data/apca-parity.json（color-core 颜色数学的回归快照 + 外部参考锚点）。
 *
 * 只有在**故意**修改 APCA/WCAG 公式时才需要跑它；正常情况下跑完还要让
 * tests/apca.test.ts 与 check:parity 都通过。先跑 check:parity 看差异，再决定是否重生成。
 */
import { writeFileSync } from "node:fs";
import { join } from "node:path";

import { APCA_VERSION, apcaLc, wcagRatio } from "./lib/apca.mjs";

const pairs = [
  ["#000000", "#ffffff"], ["#ffffff", "#000000"],
  ["#767676", "#ffffff"], ["#767676", "#000000"],
  ["#ef4444", "#ffffff"], ["#22c55e", "#1F2937"],
  ["oklch(0.6657 0.1050 118.9078)", "oklch(0.9882 0.0069 88.6415)"],
  ["oklch(0.4265 0.0310 59.2153)", "oklch(0.8798 0.0534 91.7893)"],
  // 补齐解析能力：hsl 与命名色必须与 hex 同口径（旧 .mjs 侧会静默返回 null）
  ["hsl(0 0% 0%)", "white"],
  ["white", "hsl(0 0% 0%)"],
];

const rows = pairs.map(([fg, bg]) => ({
  fg,
  bg,
  wcag: +((wcagRatio(fg, bg) ?? 0).toFixed(4)),
  lc: +((apcaLc(fg, bg) ?? 0).toFixed(4)),
}));

const out = {
  "$comment":
    "APCA/WCAG 口径快照。颜色数学唯一实现在 utils/color-core.mjs（TS 与门禁脚本共用）；这里用固定行 + 前两条公开参考值（106.04 / -107.88）钉住公式不漂移，任何改动都会让 check:parity 或 tests/apca.test.ts 失败。",
  version: APCA_VERSION,
  rows,
};

writeFileSync(join(process.cwd(), "data", "apca-parity.json"), JSON.stringify(out, null, 2) + "\n");
console.log("[gen:parity] 写入 " + rows.length + " 行");