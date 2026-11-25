import { FontInfo } from "@/types/fonts";

/**
 * 中文字体清单（在 Google Fonts 之外补的一层）。
 *
 * 两个来源：
 * 1. Google Fonts 上有简体/中文家族的（Noto Sans SC、思源宋体、站酷系、毛笔系）——
 *    走 fonts.googleapis.cn 镜像即可，无需自建 CDN。
 * 2. Google 上没有的（霞鹜文楷简体、得意黑）——走 jsDelivr 上的开源分发（OFL / 免费商用）。
 *
 * stack 里显式带简体回退链，避免只声明一个家族时中文落到系统默认宋体。
 */
export type CjkFontDefinition = FontInfo & {
  /** 中文显示名（选择器里展示这个） */
  label: string;
  /** 搜索别名，例如 "思源黑体" "noto sans sc" */
  aliases?: string[];
  /** 非 Google 字体：直接注入的整份 CSS 地址 */
  cssUrl?: string;
  /** 非 Google 字体且只有单文件时：注入 @font-face */
  fontFace?: { url: string; weight?: string; style?: string };
};

const CJK_FALLBACK = '"PingFang SC", "Microsoft YaHei", "Hiragino Sans GB", "Noto Sans CJK SC", sans-serif';
const CJK_SERIF_FALLBACK = '"Songti SC", SimSun, "Noto Serif CJK SC", "Source Han Serif SC", serif';

export const CJK_FONTS: CjkFontDefinition[] = [
  {
    family: "Noto Sans SC",
    label: "思源黑体",
    aliases: ["思源黑体", "noto sans", "黑体"],
    category: "sans-serif",
    variants: ["100", "300", "400", "500", "700", "900"],
    variable: true,
  },
  {
    family: "Noto Serif SC",
    label: "思源宋体",
    aliases: ["思源宋体", "noto serif", "宋体"],
    category: "serif",
    variants: ["200", "300", "400", "500", "600", "700", "900"],
    variable: true,
  },
  {
    family: "LXGW WenKai",
    label: "霞鹜文楷（简）",
    aliases: ["霞鹜文楷", "wenkai", "楷体"],
    category: "handwriting",
    variants: ["300", "400"],
    variable: false,
    // cdn.jsdelivr.net 在境内常不可达（实测 000），换 npmmirror（实测 200）
    cssUrl: "https://registry.npmmirror.com/lxgw-wenkai-webfont/1.7.0/files/style.css",
  },
  // 得意黑（Smiley Sans）暂不收录：官方只有 jsDelivr / GitHub raw 分发，
  // 两者在本机实测都不可达（000/404）。要加需要自托管 woff2 到 public/ 或 DNS 可用的 CDN。
  {
    family: "ZCOOL XiaoWei",
    label: "站酷小薇",
    aliases: ["站酷小薇", "zcool xiaowei"],
    category: "serif",
    variants: ["400"],
    variable: false,
  },
  {
    family: "ZCOOL QingKe HuangYou",
    label: "站酷庆科黄油体",
    aliases: ["站酷庆科", "黄油体", "zcool qingke"],
    category: "display",
    variants: ["400"],
    variable: false,
  },
  {
    family: "ZCOOL KuaiLe",
    label: "站酷快乐体",
    aliases: ["站酷快乐", "快乐体", "zcool kuaile"],
    category: "display",
    variants: ["400"],
    variable: false,
  },
  {
    family: "Ma Shan Zheng",
    label: "马善政毛笔楷书",
    aliases: ["马善政", "毛笔楷书", "ma shan zheng"],
    category: "handwriting",
    variants: ["400"],
    variable: false,
  },
  {
    family: "Zhi Mang Xing",
    label: "志莽行书",
    aliases: ["志莽", "行书", "zhi mang xing"],
    category: "handwriting",
    variants: ["400"],
    variable: false,
  },
  {
    family: "Long Cang",
    label: "龙藏体",
    aliases: ["龙藏", "long cang"],
    category: "handwriting",
    variants: ["400"],
    variable: false,
  },
  {
    family: "Liu Jian Mao Cao",
    label: "柳建毛草",
    aliases: ["柳建", "毛草", "liu jian mao cao"],
    category: "handwriting",
    variants: ["400"],
    variable: false,
  },
  {
    family: "LXGW WenKai TC",
    label: "霞鹜文楷（繁）",
    aliases: ["霞鹜文楷", "wenkai tc", "繁体楷"],
    category: "handwriting",
    variants: ["300", "400", "700"],
    variable: false,
  },
];

const CJK_BY_FAMILY = new Map(CJK_FONTS.map((font) => [font.family, font]));

export function getCjkFont(family: string): CjkFontDefinition | undefined {
  return CJK_BY_FAMILY.get(family);
}

/** 判断某个 font-family 栈的第一个家族是否为中文字体 */
export function isCjkFamily(family: string): boolean {
  return CJK_BY_FAMILY.has(family);
}

/** 中文家族对应的回退链（供 buildFontFamily 扩展用） */
export function cjkFallbackFor(category: FontInfo["category"]): string {
  return category === "serif" ? CJK_SERIF_FALLBACK : CJK_FALLBACK;
}
