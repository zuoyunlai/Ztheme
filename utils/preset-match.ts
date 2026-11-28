/**
 * 预设检索（切片 A）。
 *
 * 为什么不用向量/外部引擎：42 套量级下，一个纯函数打分器就够，而且**可复现**才是重点。
 * 同一句 prompt 必须永远给同一份候选；否则「评测没退化」就无法归因。
 *
 * 打分只认能从 prompt 里稳定读出的信号：色相族、圆角倾向、明暗倾向、意图词。
 * 读不出信号就返回空数组——宁可不让模型参考，也不要塞三套无关预设去污染生成。
 */

export type HueFamily = "warm" | "fresh" | "cool" | "neutral";
export type RadiusTier = "sharp" | "soft" | "round";

export type PresetIndexItem = {
  slug: string;
  label: string;
  intent: string;
  hue: { family: HueFamily; peak: number; chroma: number };
  accent: { family: HueFamily; peak: number; chroma: number } | null;
  radius: RadiusTier;
  surfaces: { lightL: number | null; darkL: number | null };
  fonts: { sans: string; serif: string; mono: string };
  source: "curated" | "derived";
};

export type PresetIndex = {
  schemaVersion: number;
  verifiedAt: string;
  count: number;
  items: PresetIndexItem[];
};

export type RankedPreset = { slug: string; label: string; intent: string; score: number };

const FAMILY_WORDS: Record<HueFamily, string[]> = {
  warm: ["暖", "温暖", "咖啡", "面包", "纸", "米色", "木", "棕", "复古", "怀旧", "warm", "coffee", "vintage"],
  fresh: ["健康", "自然", "绿色", "清新", "环保", "冥想", "养生", "fresh", "green", "calm", "wellness"],
  cool: ["科技", "金融", "数据", "蓝", "冷", "信任", "专业", "开发者", "tech", "finance", "data", "blue", "trust"],
  neutral: ["极简", "中性", "灰", "黑白", "粗野", "无衬线", "minimal", "neutral", "brutal", "mono"],
};

const RADIUS_WORDS: Record<RadiusTier, string[]> = {
  sharp: ["方角", "直角", "锐利", "硬朗", "粗野", "方块", "sharp", "brutal"],
  soft: ["适中", "平衡", "soft"],
  round: ["圆润", "圆角", "柔和", "亲切", "可爱", "round"],
};

const MODE_WORDS = {
  dark: ["深色", "暗色", "夜间", "黑底", "dark"],
  light: ["浅色", "亮色", "白底", "light"],
};

const has = (text: string, words: string[]) => words.some((w) => text.includes(w));

/** 用户自己给了颜色/圆角这类硬参数时，检索就是噪音，直接让位。 */
export function shouldBypassShortlist(query: string): boolean {
  return /#[0-9a-f]{3,8}\b/i.test(query) || /(oklch|hsl|rgb)\(/i.test(query);
}

/** 主色色相 → 四个族。色度太低时归 neutral（灰阶主题不该被硬分冷暖）。 */
export function hueFamily(peak: number, chroma: number): HueFamily {
  if (chroma < 0.03) return "neutral";
  if (peak < 70 || peak >= 320) return "warm";
  if (peak < 170) return "fresh";
  return "cool";
}

function familyWordsIn(query: string): Set<HueFamily> {
  const found = new Set<HueFamily>();
  for (const family of Object.keys(FAMILY_WORDS) as HueFamily[]) {
    if (has(query, FAMILY_WORDS[family])) found.add(family);
  }
  return found;
}

function radiusWordsIn(query: string): Set<RadiusTier> {
  const found = new Set<RadiusTier>();
  for (const tier of Object.keys(RADIUS_WORDS) as RadiusTier[]) {
    if (has(query, RADIUS_WORDS[tier])) found.add(tier);
  }
  return found;
}

/**
 * 排序。纯函数：同一 (query, index) 永远同一结果，不打乱输入数组。
 * 无任何信号时返回空数组（见文件头）。
 */
export function rankPresets(query: string, index: PresetIndex, limit = 3): RankedPreset[] {
  const q = String(query ?? "").toLowerCase().trim();
  if (!q || !Array.isArray(index?.items)) return [];

  const families = familyWordsIn(q);
  const radius = radiusWordsIn(q);
  const wantDark = has(q, MODE_WORDS.dark);
  const wantLight = has(q, MODE_WORDS.light);

  // 意图词命中：intent/label 里出现 query 的任意 2 字以上切片（中文）或单词（英文）
  const cjk = q.match(/[\u4e00-\u9fa5]{2,}/g) ?? [];
  const words = q.match(/[a-z][a-z-]{2,}/g) ?? [];
  const stems = [...cjk, ...words];

  const scored = index.items.map((item) => {
    let score = 0;
    const hay = (item.intent + " " + item.label + " " + item.fonts.sans + " " + item.fonts.serif).toLowerCase();
    for (const stem of stems) if (hay.includes(stem)) score += 3;
    if (families.size && families.has(item.hue.family)) score += 2;
    if (radius.size && radius.has(item.radius)) score += 2;
    if (wantDark && item.surfaces.darkL !== null && item.surfaces.darkL <= 0.25) score += 2;
    if (wantLight && item.surfaces.lightL !== null && item.surfaces.lightL >= 0.92) score += 2;
    return { slug: item.slug, label: item.label, intent: item.intent, score, family: item.hue.family };
  });

  if (!scored.some((s) => s.score > 0)) return [];

  scored.sort((a, b) => (b.score - a.score) || a.slug.localeCompare(b.slug));
  const picked = scored.slice(0, Math.max(1, limit));

  // 多样性：全是同一色相族时，用分数最高的另一族替换末位。
  // 目的不是凑数，而是避免模型每次都被同一套的色相带偏。
  if (picked.length >= 2 && new Set(picked.map((p) => p.family)).size === 1) {
    const other = scored.find((s) => s.family !== picked[0].family && s.score > 0);
    if (other) picked[picked.length - 1] = other;
  }

  return picked.map(({ slug, label, intent, score }) => ({ slug, label, intent, score }));
}
