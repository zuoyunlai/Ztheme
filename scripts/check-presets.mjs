#!/usr/bin/env node
/**
 * 预设目录质量门禁（B4）。
 *
 * 检查对象是**已生成的 registry 产物**（public/r/themes/*.json），
 * 不是源文件：产物才是用户真正拿到的东西，也顺带覆盖生成环节。
 *
 * 分级：C1/C2/C4/C5 阻断（exit 1），C3 对比度只告警（exit 0）——
 * 42 个现存预设里可能已有不合格的，直接阻断会让 verify 立刻红。
 *
 * 用法：
 *   node scripts/check-presets.mjs            # 检查 public/r/themes
 *   node scripts/check-presets.mjs --dir X    # 检查指定目录（回归测试用）
 */
import { readdirSync, readFileSync } from "node:fs";

import { apcaLc, minLcForPair } from "./lib/apca.mjs";
import { join } from "node:path";

const args = process.argv.slice(2);
const dirFlag = args.indexOf("--dir");
const THEMES_DIR = dirFlag >= 0 ? args[dirFlag + 1] : join("public", "r", "themes");
const REGISTRY = join(THEMES_DIR, "registry.json");
// 阈值与配对只在 data/preset-checks.json 定义一次，门禁 / 规则接口 / CLI 共用
const CHECKS = JSON.parse(readFileSync(join(process.cwd(), "data", "preset-checks.json"), "utf8"));

const hard = [];
const soft = [];
// C3 分两档：低于 BOUNDARY 才算「建议修」，2.6–3.0 只算边界，
// 否则 2.97 和 2.25 会被报成同一件事，清单就没人看了。
const C3_BOUNDARY = CHECKS.boundary ?? 2.6;
const c3MustFix = [];
const c3Border = [];
// C3-c：APCA 第二道门。阈值真源是 preset-checks.json 的 apca 段；
// 数学在本文件内独立实现（本脚本是纯 .mjs，不能 import utils 里的 TS）。
const APCA_MIN_LC = CHECKS.apca?.minLc ?? 60; // 仅作缺省兜底；实际阈值走 minLcForPair(角色表)
const c3Apca = [];

const isKebab = (s) => /^[a-z0-9]+(-[a-z0-9]+)*$/.test(s);
// 非颜色令牌：字体、字距、圆角、间距、阴影（letter-spacing 属字距一族）
const NON_COLOR = /(radius|font-|tracking|spacing|letter-|shadow|leading)/;

/** oklch(L C H) → 线性 sRGB 相对亮度；解析失败返回 null */
function luminanceFromColor(value) {
  const v = String(value).trim();
  let r, g, b;
  const hex = v.match(/^#([0-9a-f]{3}|[0-9a-f]{6})$/i);
  if (hex) {
    let h = hex[1];
    if (h.length === 3) h = h.split("").map((c) => c + c).join("");
    r = parseInt(h.slice(0, 2), 16) / 255;
    g = parseInt(h.slice(2, 4), 16) / 255;
    b = parseInt(h.slice(4, 6), 16) / 255;
    const lin = (c) => (c <= 0.04045 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4));
    return 0.2126 * lin(r) + 0.7152 * lin(g) + 0.0722 * lin(b);
  }
  const rgb = v.match(/^rgba?\(\s*([\d.]+)[ ,]+([\d.]+)[ ,]+([\d.]+)/i);
  if (rgb) {
    const lin = (c) => (c / 255 <= 0.04045 ? c / 255 / 12.92 : Math.pow((c / 255 + 0.055) / 1.055, 2.4));
    return 0.2126 * lin(+rgb[1]) + 0.7152 * lin(+rgb[2]) + 0.0722 * lin(+rgb[3]);
  }
  const ok = v.match(/^oklch\(\s*([\d.]+%?)[ ,]+([\d.]+)[ ,]+([\d.]+)/i);
  if (ok) {
    const L = ok[1].endsWith("%") ? parseFloat(ok[1]) / 100 : parseFloat(ok[1]);
    const C = parseFloat(ok[2]);
    const H = parseFloat(ok[3]) * (Math.PI / 180);
    const a = C * Math.cos(H);
    const bb = C * Math.sin(H);
    const l_ = L + 0.3963377774 * a + 0.2158037573 * bb;
    const m_ = L - 0.1055613458 * a - 0.0638541728 * bb;
    const s_ = L - 0.0894841775 * a - 1.291485548 * bb;
    const l3 = l_ ** 3, m3 = m_ ** 3, s3 = s_ ** 3;
    const R = 4.0767416621 * l3 - 3.3077115913 * m3 + 0.2309699292 * s3;
    const G = -1.2684380046 * l3 + 2.6097574011 * m3 - 0.3413193965 * s3;
    const B = -0.0041960863 * l3 - 0.7034186147 * m3 + 1.707614701 * s3;
    return 0.2126 * Math.max(0, Math.min(1, R)) + 0.7152 * Math.max(0, Math.min(1, G)) + 0.0722 * Math.max(0, Math.min(1, B));
  }
  return null;
}

function contrast(a, b) {
  const la = luminanceFromColor(a);
  const lb = luminanceFromColor(b);
  if (la === null || lb === null) return null;
  const hi = Math.max(la, lb);
  const lo = Math.min(la, lb);
  return (hi + 0.05) / (lo + 0.05);
}

let registry;
try {
  registry = JSON.parse(readFileSync(REGISTRY, "utf8"));
} catch (e) {
  console.error("[check:presets] 读不到 " + REGISTRY + "：" + String(e.message).slice(0, 120));
  process.exit(1);
}

const items = Array.isArray(registry.items) ? registry.items : [];
const files = readdirSync(THEMES_DIR).filter((f) => f.endsWith(".json") && f !== "registry.json");

// C5-lite：索引与文件一一对应
const indexed = new Set(items.map((i) => i.name));
const onDisk = new Set(files.map((f) => f.replace(/\.json$/, "")));
for (const name of indexed) if (!onDisk.has(name)) hard.push("C5 " + name + "：索引里有、文件缺失");
for (const name of onDisk) if (!indexed.has(name)) hard.push("C5 " + name + "：文件存在、索引里没有");

const softC1 = {};

for (const name of onDisk) {
  const file = join(THEMES_DIR, name + ".json");
  let item;
  try {
    item = JSON.parse(readFileSync(file, "utf8"));
  } catch {
    hard.push("C2 " + name + "：JSON 解析失败");
    continue;
  }

  // C4 命名
  if (!isKebab(name)) hard.push("C4 " + name + "：slug 不是 kebab-case");
  const label = item.cssVars?.theme?.label ?? item.name ?? "";
  if (!label) hard.push("C4 " + name + "：缺 label");

  const light = item.cssVars?.light ?? {};
  const dark = item.cssVars?.dark ?? {};
  const lk = Object.keys(light).sort();
  const dk = Object.keys(dark).sort();

  // C1：颜色令牌必须亮暗成对；非颜色令牌（字体/字距/圆角）只在一侧出现属正常（另一侧从 :root 继承），记为告警
  const missingInDark = lk.filter((k) => !dk.includes(k));
  const missingInLight = dk.filter((k) => !lk.includes(k));
  const hardDark = missingInDark.filter((k) => !NON_COLOR.test(k));
  const hardLight = missingInLight.filter((k) => !NON_COLOR.test(k));
  if (hardDark.length) hard.push("C1 " + name + "：dark 缺颜色令牌 " + hardDark.slice(0, 3).join(","));
  if (hardLight.length) hard.push("C1 " + name + "：light 缺颜色令牌 " + hardLight.slice(0, 3).join(","));
  for (const k of missingInDark.filter((x) => NON_COLOR.test(x))) softC1[k + "（仅 light 声明）"] = (softC1[k + "（仅 light 声明）"] || 0) + 1;
  for (const k of missingInLight.filter((x) => NON_COLOR.test(x))) softC1[k + "（仅 dark 声明）"] = (softC1[k + "（仅 dark 声明）"] || 0) + 1;

  // C2 值可解析
  for (const [mode, styles] of [["light", light], ["dark", dark]]) {
    for (const [key, value] of Object.entries(styles)) {
      if (NON_COLOR.test(key)) continue;
      const v = String(value);
      const isColor = /^(#[0-9a-f]{3,8}|oklch\(|rgba?\(|hsla?\()/i.test(v);
      if (!isColor) hard.push("C2 " + name + "（" + mode + "）：" + key + "=" + v.slice(0, 24) + " 不是合法颜色");
    }
  }

  // C3 对比度（只告警）
  for (const [mode, styles] of [["light", light], ["dark", dark]]) {
    const pairs = CHECKS.pairs;
    for (const [fg, bg, min] of pairs) {
      if (!styles[fg] || !styles[bg]) continue;
      const ratio = contrast(styles[fg], styles[bg]);
      if (ratio === null) { soft.push("C3 " + name + "（" + mode + "）：" + fg + "/" + bg + " 无法解析，跳过"); continue; }
      if (ratio >= min) {
        // C3-c：WCAG 已放行，再看 APCA 正文级门槛
        // 极性注意：pairs 里第一个元素是底色、第二个才是压在上面的文字。
        // WCAG 比值对称，这个命名反转一直无害；APCA 有极性，必须按「文字, 底色」传。
        const lc = apcaLc(styles[bg], styles[fg]);
        // 门槛按角色取（apca.pairRoles → apca.roles），不再一刀切 60。
        const need = minLcForPair(CHECKS.apca, fg + "/" + bg);
        if (lc !== null && Math.abs(lc) < need) {
          c3Apca.push(
            name + "（" + mode + "）：" + fg + "/" + bg +
              " WCAG " + ratio.toFixed(2) + " 过，APCA Lc " + Math.abs(lc).toFixed(1) + " < " + need
          );
        }
        continue;
      }
      const label = name + "（" + mode + "）：" + fg + "/" + bg + "=" + ratio.toFixed(2);
      // 4.5 这一档是正文/卡片/弹层，缺多少都要修
      if (min >= 4.5) { c3MustFix.push(label + " < " + min + "（正文级）"); continue; }
      // 3.0 这一档只看是否真的低于边界
      if (ratio < C3_BOUNDARY) c3MustFix.push(label + " < " + C3_BOUNDARY);
      else c3Border.push(label + "（" + C3_BOUNDARY + "–" + min + "）");
    }
  }
}

for (const [k, n] of Object.entries(softC1)) {
  soft.unshift("C1 非颜色令牌「" + k + "」出现在 " + n + " 套预设（继承 :root，可接受）");
}

console.log("[check:presets] 检查 " + onDisk.size + " 个主题文件（" + THEMES_DIR + "）");
if (c3MustFix.length) {
  console.log("[check:presets] C3-a 建议修 " + c3MustFix.length + " 条（对比度 < " + C3_BOUNDARY + "，白字压浅底会发灰）：");
  for (const s of c3MustFix) console.log("  × " + s);
}
if (c3Border.length) {
  console.log("[check:presets] C3-b 边界 " + c3Border.length + " 条（" + C3_BOUNDARY + "–3.0，肉眼基本看不出，保持上游）：");
  for (const s of c3Border) console.log("  · " + s);
}
if (c3Apca.length) {
  console.log(
    "[check:presets] C3-c APCA 未达正文级 " + c3Apca.length + " 条（WCAG 已放行，|Lc| < " + APCA_MIN_LC + "，只告警）："
  );
  for (const s of c3Apca) console.log("  · " + s);
}
if (soft.length) {
  console.log("[check:presets] 其他提示 " + soft.length + " 条（不阻断）：");
  for (const s of soft.slice(0, 20)) console.log("  · " + s);
  if (soft.length > 20) console.log("  · …另有 " + (soft.length - 20) + " 条");
}
if (hard.length) {
  console.error("[check:presets] 阻断问题 " + hard.length + " 条：");
  for (const h of hard.slice(0, 30)) console.error("  × " + h);
  if (hard.length > 30) console.error("  × …另有 " + (hard.length - 30) + " 条");
  process.exit(1);
}
console.log(
  "[check:presets] 通过（阻断 0 条；C3-a " + c3MustFix.length + " 条 / C3-b " + c3Border.length + " 条 / C3-c " + c3Apca.length + " 条）"
);
