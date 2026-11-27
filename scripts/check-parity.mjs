#!/usr/bin/env node
/**
 * APCA 口径一致性门（.mjs 侧）。
 *
 * 背景：APCA 数学存在两份实现 —— utils/contrast-apca.ts（应用/测试）与
 * scripts/lib/apca.mjs（门禁脚本）。TS 侧 import 不了，必须各留一份。
 * 这里用 data/apca-parity.json 作为共享快照：两侧都拿它比对，
 * 任何一侧公式漂移都会让本脚本或 tests/apca.test.ts 失败。
 *
 * 前两条还是 APCA 的公开参考值（106.04 / -107.88），等于把快照锚在外部标准上，
 * 而不是「两份实现互相印证」这种循环论证。
 */
import { readFileSync } from "node:fs";
import { join } from "node:path";

import { apcaLc, wcagRatio } from "./lib/apca.mjs";

const TOL = 0.01;
const snap = JSON.parse(readFileSync(join(process.cwd(), "data", "apca-parity.json"), "utf8"));
const fails = [];

for (const row of snap.rows) {
  const lc = apcaLc(row.fg, row.bg);
  const w = wcagRatio(row.fg, row.bg);
  if (lc === null || Math.abs(lc - row.lc) > TOL) {
    fails.push("APCA " + row.fg + " / " + row.bg + "：期望 " + row.lc + "，实得 " + (lc === null ? "null" : lc.toFixed(4)));
  }
  if (w === null || Math.abs(w - row.wcag) > TOL) {
    fails.push("WCAG " + row.fg + " / " + row.bg + "：期望 " + row.wcag + "，实得 " + (w === null ? "null" : w.toFixed(4)));
  }
}

// 外部锚点：APCA 公开参考值，不依赖快照自证
const refBw = apcaLc("#000000", "#ffffff");
const refWb = apcaLc("#ffffff", "#000000");
if (refBw === null || Math.abs(refBw - 106.04) > 0.05) fails.push("外部锚点失配：黑字白底应为 106.04，实得 " + refBw);
if (refWb === null || Math.abs(refWb + 107.88) > 0.05) fails.push("外部锚点失配：白字黑底应为 -107.88，实得 " + refWb);

console.log("[check:parity] 快照 " + snap.rows.length + " 行（APCA " + (snap.version ?? "?") + "）");
if (fails.length) {
  console.error("[check:parity] 口径漂移 " + fails.length + " 条：");
  for (const f of fails) console.error("  × " + f);
  process.exit(1);
}
console.log("[check:parity] 通过：.mjs 侧与快照及外部参考值一致");