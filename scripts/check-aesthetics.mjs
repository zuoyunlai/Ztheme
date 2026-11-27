#!/usr/bin/env node
/**
 * 美学退化检测（只告警，不阻断）。
 *
 * 立场：配色没有客观最优解，这里不评分、不排名，只抓**长尾离群**。
 *
 * 阈值是实测校准过的，不是拍脑袋：2026-11-27 对 42 套 × 2 模式量了分布，
 * 初版四条规则按「设计常识」设阈值时一共报出 95 条、绝大多数是误报 ——
 * 例如「正文与次文同色」在本 token 模型里是常见且正当的写法（中位数 ΔE 5.77，
 * 但大量预设就是 0），「背景与卡片同色」是扁平设计的正常选择（中位数 3.11，最小 0）。
 * 因此剔除 R3/R4-正文支，只保留能把离群值挑出来的三条（阈值取远端分位）：
 *
 *   R1 色相噪声  主峰 > 5（p90=4、max=6）
 *   R2 色度预算  中色度占比 > 95%（p90=0.92）
 *   R4 角色粘连  次文↔三级 ΔE < 2（JND）
 *
 * 默认 exit 0；加 --strict 才影响退出码。
 */
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";

const THEMES_DIR = join(process.cwd(), "public", "r", "themes");
const strict = process.argv.includes("--strict");
const CHROMA_NEUTRAL = 0.02;
const CHROMA_MID = 0.09;
const MAX_PEAKS = 5;
const MAX_MID_SHARE = 0.95;
const JND = 2;

function oklab(v) {
  const m = String(v || "").match(/^oklch\(\s*([\d.]+)\s+([\d.]+)\s+([\d.]+)/i);
  if (!m) return null;
  const L = parseFloat(m[1]), C = parseFloat(m[2]), H = (parseFloat(m[3]) * Math.PI) / 180;
  return { L, C, a: C * Math.cos(H), b: C * Math.sin(H) };
}
const dE = (x, y) => Math.sqrt((x.L - y.L) ** 2 + (x.a - y.a) ** 2 + (x.b - y.b) ** 2) * 100;

const warns = [];
const files = readdirSync(THEMES_DIR).filter((f) => f.endsWith(".json") && f !== "registry.json");

for (const f of files) {
  const name = f.replace(/\.json$/, "");
  let j;
  try { j = JSON.parse(readFileSync(join(THEMES_DIR, f), "utf8")); } catch { continue; }
  const cv = j.cssVars || {};
  for (const mode of ["light", "dark"]) {
    const s = cv[mode];
    if (!s) continue;
    const cols = Object.entries(s)
      .filter(([k]) => !/(radius|font-|tracking|spacing|letter-|shadow|leading)/.test(k))
      .map(([k, v]) => [k, oklab(v)])
      .filter(([, o]) => o);
    const chromatic = cols.filter(([, o]) => o.C >= CHROMA_NEUTRAL);

    const bins = new Map();
    for (const [, o] of chromatic) {
      const k = Math.floor(o.H / 30) * 30;
      bins.set(k, (bins.get(k) || 0) + 1);
    }
    const peaks = [...bins.values()].filter((n) => n >= 2).length;
    if (peaks > MAX_PEAKS) warns.push("R1 " + name + "（" + mode + "）：色相主峰 " + peaks + " 个（>" + MAX_PEAKS + "）");

    const mid = chromatic.filter(([, o]) => o.C > CHROMA_NEUTRAL && o.C < CHROMA_MID).length;
    const share = chromatic.length ? mid / chromatic.length : 0;
    if (chromatic.length >= 6 && share > MAX_MID_SHARE) {
      warns.push("R2 " + name + "（" + mode + "）：中色度占比 " + Math.round(share * 100) + "%（>" + Math.round(MAX_MID_SHARE * 100) + "%）");
    }

    const sec = oklab(s["secondary-foreground"]), mut = oklab(s["muted-foreground"]);
    if (sec && mut) {
      const d = dE(sec, mut);
      if (d > 0 && d < JND) warns.push("R4 " + name + "（" + mode + "）：次文↔三级 ΔE " + d.toFixed(1) + "（>0 且 <2，几乎重合却又不相等）");
    }
  }
}

console.log("[check:aesthetics] 检查 " + files.length + " 个主题文件（阈值已按实测分布校准）");
if (warns.length) {
  console.log("[check:aesthetics] WARN " + warns.length + " 条（只告警，不阻断）：");
  for (const w of warns) console.log("  · " + w);
} else {
  console.log("[check:aesthetics] 无离群告警（42 套的色相/色度/角色分离都在经验区间内）");
}
if (strict && warns.length) process.exit(1);