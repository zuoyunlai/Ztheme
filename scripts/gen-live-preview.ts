#!/usr/bin/env node
/**
 * 生成 public/live-preview.js（嵌入件）与 public/live-preview.min.js。
 *
 * 嵌入件跑在第三方站点、不能 import，因此把共享纯函数源码与字面量注入模板：
 * - 主题应用：utils/theme-apply-core.mjs（与 applyThemeToElement / ThemeScript 同源）
 * - 字体投递：utils/fonts/plan.ts、lib/fonts-cdn.ts、utils/fonts/stack.ts
 * 改完共享模块后跑本脚本；scripts/check-fonts.ts 会比对生成结果与 min 产物是否最新。
 *
 * 用法：
 *   node --import tsx scripts/gen-live-preview.ts           # 写盘
 *   node --import tsx scripts/gen-live-preview.ts --check   # 只比对
 */
import { readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { minify_sync } from "terser";

import {
  COMMON_STYLES,
  defaultDarkThemeStyles,
  defaultLightThemeStyles,
} from "../config/theme";
import { FONT_CSS_ORIGIN, LOCAL_FONT_CSS, fontCssUrl, fontFaceCss } from "../lib/fonts-cdn";
import {
  buildShadowMap,
  collectThemeCssVars,
  formatHslTriplet,
  formatNumber,
  resolveThemeStyles,
  rgbToHsl,
} from "../utils/theme-apply-core.mjs";
import { CANONICAL_WEIGHTS, FONT_HREF_PREFIXES, buildPlanTable } from "../utils/fonts/plan";
import { GENERIC_FAMILY_LIST, firstConcreteFamilyIn } from "../utils/fonts/stack";

const ROOT = process.cwd();
const TEMPLATE_PATH = join(ROOT, "scripts", "live-preview.template.txt");
const OUT_PATH = join(ROOT, "public", "live-preview.js");
const MIN_PATH = join(ROOT, "public", "live-preview.min.js");

function inlineFunction(name: string, fn: { name: string; toString: () => string }): string {
  const actual = fn.name;
  const source = fn.toString();
  if (!actual || actual === name) return `const ${name} = ${source};`;
  return `const ${actual} = ${source}; const ${name} = ${actual};`;
}

export function buildLivePreviewScript(): string {
  const template = readFileSync(TEMPLATE_PATH, "utf8");
  const prelude = [
    "// ----- GENERATED PRELUDE: shared theme core & font plan (do not edit by hand) -----",
    `const COMMON_KEYS = ${JSON.stringify([...COMMON_STYLES])};`,
    `const DEFAULT_LIGHT = ${JSON.stringify(defaultLightThemeStyles)};`,
    `const DEFAULT_DARK = ${JSON.stringify(defaultDarkThemeStyles)};`,
    `const FONT_PLAN = ${JSON.stringify(buildPlanTable())};`,
    `const FONT_WEIGHTS = ${JSON.stringify([...CANONICAL_WEIGHTS])};`,
    `const FONT_ORIGIN = ${JSON.stringify(FONT_CSS_ORIGIN)};`,
    `const FONT_PREFIX = ${JSON.stringify(FONT_HREF_PREFIXES)};`,
    `const LOCAL_FONT_CSS = ${JSON.stringify(LOCAL_FONT_CSS)};`,
    `const GENERIC_FAMILIES = ${JSON.stringify(GENERIC_FAMILY_LIST)};`,
    inlineFunction("formatNumber", formatNumber),
    inlineFunction("rgbToHsl", rgbToHsl),
    inlineFunction("formatHslTriplet", formatHslTriplet),
    inlineFunction("buildShadowMap", buildShadowMap),
    inlineFunction("resolveThemeStyles", resolveThemeStyles),
    inlineFunction("collectThemeCssVars", collectThemeCssVars),
    inlineFunction("firstConcreteFamilyIn", firstConcreteFamilyIn),
    inlineFunction("fontCssUrl", fontCssUrl),
    inlineFunction("fontFaceCss", fontFaceCss),
  ].join("\n  ");

  const source = template.replace("/*__GENERATED_PRELUDE__*/", prelude);
  if (source.includes("__name(")) {
    throw new Error("生成的内联脚本包含 __name 辅助引用，无法在浏览器独立运行");
  }
  return source;
}

function minifySource(source: string): string {
  const result = minify_sync(source, { compress: true, mangle: true });
  if (!result.code) throw new Error("terser 未返回压缩结果");
  return result.code;
}

function main() {
  const check = process.argv.includes("--check");
  const source = buildLivePreviewScript();
  const min = minifySource(source);

  if (check) {
    let failed = false;
    const currentSource = readFileSync(OUT_PATH, "utf8");
    if (currentSource !== source) {
      console.error("[gen:live-preview] public/live-preview.js 不是最新，请运行 npm run gen:live-preview");
      failed = true;
    }
    const currentMin = readFileSync(MIN_PATH, "utf8");
    if (currentMin.trim() !== min.trim()) {
      console.error("[gen:live-preview] public/live-preview.min.js 不是最新，请运行 npm run gen:live-preview");
      failed = true;
    }
    if (failed) process.exit(1);
    console.log("[gen:live-preview] 嵌入件源码与 min 产物均为最新");
    return;
  }

  writeFileSync(OUT_PATH, source);
  writeFileSync(MIN_PATH, min + "\n");
  console.log(
    `[gen:live-preview] 已生成 public/live-preview.js (${Buffer.byteLength(source)} B) 与 live-preview.min.js (${Buffer.byteLength(min)} B)`
  );
}

// 仅作为脚本直接执行时写盘/校验；被 check-fonts 导入时只调用 buildLivePreviewScript。
const isDirectRun =
  process.argv[1] && process.argv[1].replace(/\\/g, "/").endsWith("scripts/gen-live-preview.ts");
if (isDirectRun) main();
