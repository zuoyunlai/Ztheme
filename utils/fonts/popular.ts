/**
 * 字体选择器首屏展示的「热门字体」清单（纯数据）。
 *
 * 为什么从 components/editor/font-picker.tsx 移出来：
 * 1. 这份清单是有健康含义的——里面多数家族并不自托管，要走 Google CDN，
 *    而 scripts/check-fonts.ts 的快照只覆盖"预设用到的家族"，看不见它们；
 * 2. 组件文件带 JSX，node 侧门禁脚本没法直接 import 数据。
 *
 * 数据本身不手改；改完跑 `pnpm run check:fonts` 复核（见 scripts/check-fonts.ts）。
 */

import type { FontInfo } from "@/types/fonts";

export const POPULAR_FONTS: Record<string, FontInfo[]> = {
  "sans-serif": [
    { family: "Inter", category: "sans-serif", variants: ["100", "200", "300", "400", "500", "600", "700", "800", "900"], variable: true },
    { family: "Roboto", category: "sans-serif", variants: ["100", "300", "400", "500", "700", "900"], variable: false },
    { family: "Open Sans", category: "sans-serif", variants: ["300", "400", "500", "600", "700", "800"], variable: true },
    { family: "Poppins", category: "sans-serif", variants: ["100", "200", "300", "400", "500", "600", "700", "800", "900"], variable: false },
    { family: "Montserrat", category: "sans-serif", variants: ["100", "200", "300", "400", "500", "600", "700", "800", "900"], variable: true },
    { family: "Lato", category: "sans-serif", variants: ["100", "300", "400", "700", "900"], variable: false },
    { family: "Nunito", category: "sans-serif", variants: ["200", "300", "400", "500", "600", "700", "800", "900"], variable: true },
    { family: "Raleway", category: "sans-serif", variants: ["100", "200", "300", "400", "500", "600", "700", "800", "900"], variable: true },
    { family: "DM Sans", category: "sans-serif", variants: ["100", "200", "300", "400", "500", "600", "700", "800", "900"], variable: true },
    { family: "Plus Jakarta Sans", category: "sans-serif", variants: ["200", "300", "400", "500", "600", "700", "800"], variable: true },
    { family: "Geist", category: "sans-serif", variants: ["100", "200", "300", "400", "500", "600", "700", "800", "900"], variable: true },
  ],
  serif: [
    { family: "Playfair Display", category: "serif", variants: ["400", "500", "600", "700", "800", "900"], variable: true },
    { family: "Merriweather", category: "serif", variants: ["300", "400", "700", "900"], variable: false },
    { family: "Lora", category: "serif", variants: ["400", "500", "600", "700"], variable: true },
    { family: "PT Serif", category: "serif", variants: ["400", "700"], variable: false },
    { family: "Noto Serif", category: "serif", variants: ["100", "200", "300", "400", "500", "600", "700", "800", "900"], variable: true },
    { family: "Source Serif 4", category: "serif", variants: ["200", "300", "400", "500", "600", "700", "800", "900"], variable: true },
    { family: "Libre Baskerville", category: "serif", variants: ["400", "700"], variable: false },
    { family: "EB Garamond", category: "serif", variants: ["400", "500", "600", "700", "800"], variable: true },
    { family: "Crimson Text", category: "serif", variants: ["400", "600", "700"], variable: false },
    { family: "Bitter", category: "serif", variants: ["100", "200", "300", "400", "500", "600", "700", "800", "900"], variable: true },
  ],
  monospace: [
    { family: "JetBrains Mono", category: "monospace", variants: ["100", "200", "300", "400", "500", "600", "700", "800"], variable: true },
    { family: "Fira Code", category: "monospace", variants: ["300", "400", "500", "600", "700"], variable: true },
    { family: "Source Code Pro", category: "monospace", variants: ["200", "300", "400", "500", "600", "700", "800", "900"], variable: true },
    { family: "Roboto Mono", category: "monospace", variants: ["100", "200", "300", "400", "500", "600", "700"], variable: true },
    { family: "IBM Plex Mono", category: "monospace", variants: ["100", "200", "300", "400", "500", "600", "700"], variable: false },
    { family: "Space Mono", category: "monospace", variants: ["400", "700"], variable: false },
    { family: "Ubuntu Mono", category: "monospace", variants: ["400", "700"], variable: false },
    { family: "Inconsolata", category: "monospace", variants: ["200", "300", "400", "500", "600", "700", "800", "900"], variable: true },
    { family: "Geist Mono", category: "monospace", variants: ["100", "200", "300", "400", "500", "600", "700", "800", "900"], variable: true },
    { family: "Anonymous Pro", category: "monospace", variants: ["400", "700"], variable: false },
    { family: "Red Hat Mono", category: "monospace", variants: ["300", "400", "500", "600", "700"], variable: true },
  ],
  display: [
    { family: "Bebas Neue", category: "display", variants: ["400"], variable: false },
    { family: "Abril Fatface", category: "display", variants: ["400"], variable: false },
    { family: "Righteous", category: "display", variants: ["400"], variable: false },
    { family: "Fredoka", category: "display", variants: ["300", "400", "500", "600", "700"], variable: true },
    { family: "Lobster", category: "display", variants: ["400"], variable: false },
    { family: "Comfortaa", category: "display", variants: ["300", "400", "500", "600", "700"], variable: true },
    { family: "Alfa Slab One", category: "display", variants: ["400"], variable: false },
    { family: "Bungee", category: "display", variants: ["400"], variable: false },
    { family: "Lilita One", category: "display", variants: ["400"], variable: false },
    { family: "Permanent Marker", category: "display", variants: ["400"], variable: false },
  ],
  handwriting: [
    { family: "Dancing Script", category: "handwriting", variants: ["400", "500", "600", "700"], variable: true },
    { family: "Pacifico", category: "handwriting", variants: ["400"], variable: false },
    { family: "Caveat", category: "handwriting", variants: ["400", "500", "600", "700"], variable: true },
    { family: "Satisfy", category: "handwriting", variants: ["400"], variable: false },
    { family: "Great Vibes", category: "handwriting", variants: ["400"], variable: false },
    { family: "Sacramento", category: "handwriting", variants: ["400"], variable: false },
    { family: "Kalam", category: "handwriting", variants: ["300", "400", "700"], variable: false },
    { family: "Patrick Hand", category: "handwriting", variants: ["400"], variable: false },
    { family: "Indie Flower", category: "handwriting", variants: ["400"], variable: false },
    { family: "Shadows Into Light", category: "handwriting", variants: ["400"], variable: false },
  ],
};
