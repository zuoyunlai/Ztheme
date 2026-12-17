/**
 * 字体投递方案 —— 唯一真源（纯函数，不碰 DOM、不碰网络）。
 *
 * 之前在 2 处各写一遍"该走哪条通道"：客户端 `utils/fonts/google-fonts.ts`
 * （CJK → 自托管 → CDN 三分支），首屏内联脚本 `components/theme-script.tsx`
 * （只有 CDN 一个分支）。两份分叉的后果是回访用户带着 `Inter` 主题进站时，
 * 内联脚本仍会为**已自托管**的 Inter 打一条 Google CSS 请求。
 *
 * 这里把"某个家族该从哪取"收敛成一个可序列化的方案：
 * - 客户端直接调 `planFont()`；
 * - 内联脚本吃 `buildPlanTable()` 拍平出来的字面量（它不能 import）。
 *
 * 权重归一：所有家族统一请求 `CANONICAL_WEIGHTS`。之前同一家族会出现
 * `wght@400`（内联）、`wght@400;500;600;700`（动态加载器）、`wght@400;700`
 * （预览卡）三个不同 URL，浏览器要下三份样式表。
 */

import { CJK_FONTS, SYSTEM_CJK_FONTS, getCjkFont } from "@/lib/cjk-fonts";
import {
  LOCAL_FAMILY_LIST,
  LOCAL_FONT_CSS,
  buildFontCssUrl,
  isLocallyHosted,
} from "@/lib/fonts-cdn";
import { isGenericFamily } from "./stack";

/** 统一请求的字重集合：并集，且 Google 对不存在的字重会静默去掉（实测 200）。 */
export const CANONICAL_WEIGHTS = ["400", "500", "600", "700"] as const;

/** 内联脚本与客户端共用的注入去重键前缀。 */
export const FONT_HREF_PREFIXES = {
  google: "google:",
  cjk: "cjk:",
  face: "face:",
} as const;

/**
 * 平台自带、本仓不投递的家族。
 * 只列预设/选择器里真实出现过的；它们若是 Google 上没有的（Georgia、Courier New 等），
 * 以前会被当成"要下载的 Google 字体"打一条必然 400 的请求。
 */
export const SYSTEM_FAMILY_NAMES = [
  "-apple-system",
  "Arial",
  "BlinkMacSystemFont",
  "Cambria",
  "Courier New",
  "Georgia",
  "Helvetica",
  "Helvetica Neue",
  "Menlo",
  "Monaco",
  "SFMono-Regular",
  "Segoe UI",
  "Times",
  "Times New Roman",
  "Verdana",
] as const;

const SYSTEM_FAMILY_SET = new Set(SYSTEM_FAMILY_NAMES.map((name) => name.toLowerCase()));

/** 平台自带/无需投递的家族（含 generic 关键字与系统 CJK 字体）。 */
export function isSystemFontFamily(family: string): boolean {
  const name = typeof family === "string" ? family.trim().toLowerCase() : "";
  if (!name) return false;
  if (isGenericFamily(name)) return true;
  const cjk = getCjkFont(name);
  if (cjk?.system) return true;
  return SYSTEM_FAMILY_SET.has(name);
}

export type FontPlan =
  /** 不需要投递：平台自带字体或 generic 关键字。 */
  | { kind: "system"; family: string }
  /** 已随包自托管：`app/layout.tsx` 静态注入 `local-fonts.css`，运行时无需再插。 */
  | { kind: "local"; family: string; href: string }
  /** 第三方整份 CSS（如 npmmirror 上的霞鹜文楷）。 */
  | { kind: "cjk-css"; family: string; href: string }
  /** 单文件 `@font-face` 注入。 */
  | { kind: "cjk-face"; family: string; face: { url: string; weight?: string; style?: string } }
  /** Google Fonts CSS2。 */
  | { kind: "google"; family: string; href: string };

/** 判断单个家族该从哪取；空值返回 null。 */
export function planFont(family: string): FontPlan | null {
  const name = typeof family === "string" ? family.trim() : "";
  if (!name) return null;

  if (isGenericFamily(name)) return { kind: "system", family: name };

  const cjk = getCjkFont(name);
  if (cjk?.system) return { kind: "system", family: name };
  if (cjk?.cssUrl) return { kind: "cjk-css", family: name, href: cjk.cssUrl };
  if (cjk?.fontFace) return { kind: "cjk-face", family: name, face: cjk.fontFace };

  if (isLocallyHosted(name)) {
    return { kind: "local", family: name, href: LOCAL_FONT_CSS };
  }

  if (SYSTEM_FAMILY_SET.has(name.toLowerCase())) return { kind: "system", family: name };

  return { kind: "google", family: name, href: buildFontCssUrl(name, [...CANONICAL_WEIGHTS]) };
}

/** 内联脚本用的拍平表：不能 import，只能吃字面量。 */
export interface FontPlanTable {
  system: string[];
  local: string[];
  cjkCss: Record<string, string>;
  cjkFace: Record<string, { url: string; weight?: string; style?: string }>;
}

export function buildPlanTable(): FontPlanTable {
  const local = [...LOCAL_FAMILY_LIST];
  const system: string[] = [...SYSTEM_FAMILY_NAMES];
  const cjkCss: Record<string, string> = {};
  const cjkFace: Record<string, { url: string; weight?: string; style?: string }> = {};

  for (const font of [...CJK_FONTS, ...SYSTEM_CJK_FONTS]) {
    if (font.system) {
      if (!system.includes(font.family)) system.push(font.family);
      continue;
    }
    if (font.cssUrl) {
      cjkCss[font.family] = font.cssUrl;
      continue;
    }
    if (font.fontFace) cjkFace[font.family] = font.fontFace;
  }

  // 自托管清单里若有与 CJK 特例重名的，以 CJK 特例为准（先到先得，避免两处都注入）。
  return {
    system: system.filter((family) => !(family in cjkCss) && !(family in cjkFace)),
    local: local.filter((family) => !(family in cjkCss) && !(family in cjkFace)),
    cjkCss,
    cjkFace,
  };
}
