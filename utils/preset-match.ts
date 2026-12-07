/**
 * 预设检索（切片 A）。
 *
 * 为什么不用向量/外部引擎：42 套量级下，一个纯函数打分器就够，而且**可复现**才是重点。
 * 同一句 prompt 必须永远给同一份候选；否则「评测没退化」就无法归因。
 *
 * 打分只认能从 prompt 里稳定读出的信号：
 * - 意图词（CJK 2/3 字切片 + ASCII 单词，按文档频率做 IDF 过滤，太常见的词不加分）
 * - 具名色相（棕/蓝/绿/紫…）与主题主色的色相距离
 * - 圆角倾向、明暗倾向、字体类型（衬线/等宽）
 *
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
  /** 从令牌派生的词（色相名/饱和度/明暗/圆角/字体类型），供意图匹配命中 */
  tags: string[];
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

/** 具名色相：只收「用户说什么颜色」这一种稳定信号，不做语义联想。 */
const HUE_WORDS: { hue: number; words: string[] }[] = [
  { hue: 50, words: ["棕", "咖啡", "巧克力", "褐"] },
  { hue: 85, words: ["米色", "奶油", "纸感", "米黄"] },
  { hue: 55, words: ["橙", "橘"] },
  { hue: 25, words: ["红", "砖红"] },
  { hue: 350, words: ["粉", "樱"] },
  { hue: 295, words: ["紫", "薰衣草"] },
  { hue: 260, words: ["蓝", "靛"] },
  { hue: 200, words: ["青", "蓝绿", "teal"] },
  { hue: 150, words: ["绿", "森林"] },
  { hue: 95, words: ["黄", "芥末"] },
];

const GENERIC_FONT = new Set(["", "sans-serif", "serif", "monospace", "ui-serif", "ui-sans-serif", "Times New Roman"]);

/** 单字颜色词：切片是 2/3 字，「棕色」永远不会等于标签里的「棕橙」，所以补一层单字。 */
const COLOR_CHARS = new Set(["棕", "蓝", "绿", "紫", "粉", "橙", "青", "黄", "灰", "红", "黑", "白", "金", "银"]);

/** 语义为空的搭配：它们会在无关主题的 intent 里命中，制造假信号。 */
const STEM_STOPLIST = new Set(["优先", "可以", "帮我", "一套", "这个", "那个", "之后", "是否", "一点", "一些"]);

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

/** 环形色相差（0..180）。 */
export function hueDistance(a: number, b: number): number {
  const d = Math.abs(((a - b) % 360 + 360) % 360);
  return d > 180 ? 360 - d : d;
}

function hueTargets(query: string): number[] {
  const out: number[] = [];
  for (const entry of HUE_WORDS) {
    if (has(query, entry.words) && !out.includes(entry.hue)) out.push(entry.hue);
  }
  return out;
}

/**
 * 意图词的候选切片。
 *
 * 中文按 2/3 字滑窗取（整句当词永远匹配不上任何 intent），
 * 英文取 3 字母以上的词。之后靠 IDF 过滤掉「圆角」「无衬线」「深色模式」这类
 * 几乎每套都有的词——它们不区分主题，只会把所有分数一起抬高。
 */
function stemCandidates(query: string): string[] {
  const out = new Set<string>();
  for (const run of query.match(/[\u4e00-\u9fa5]+/g) ?? []) {
    for (let n = 2; n <= 3; n += 1) {
      for (let i = 0; i + n <= run.length; i += 1) {
        const stem = run.slice(i, i + n);
        if (!STEM_STOPLIST.has(stem)) out.add(stem);
      }
    }
    for (const char of run) if (COLOR_CHARS.has(char)) out.add(char);
  }
  for (const word of query.match(/[a-z][a-z-]{2,}/g) ?? []) out.add(word);
  return [...out];
}

function documentFrequency(items: PresetIndexItem[], stems: string[]): Map<string, number> {
  const df = new Map<string, number>();
  for (const stem of stems) {
    let n = 0;
    for (const item of items) {
      const hay = (item.intent + " " + item.label + " " + (item.tags ?? []).join(" ") + " " + item.fonts.sans + " " + item.fonts.serif).toLowerCase();
      if (hay.includes(stem)) n += 1;
    }
    df.set(stem, n);
  }
  return df;
}

function fontHint(item: PresetIndexItem, query: string): number {
  let score = 0;
  const wantsSerif = has(query, ["衬线", "serif", "编辑", "杂志", "书"]);
  const wantsMono = has(query, ["等宽", "mono", "代码", "终端", "开发者"]);
  const serif = (item.fonts.serif.split(",")[0] ?? "").trim();
  const sans = (item.fonts.sans.split(",")[0] ?? "").trim();
  if (wantsSerif && !GENERIC_FONT.has(serif)) score += 3;
  if (wantsMono && (/mono|courier|code/i.test(sans) || /mono|courier|code/i.test(serif))) score += 3;
  return score;
}

/**
 * 排序。纯函数：同一 (query, index) 永远同一结果，不打乱输入数组。
 * 无任何信号时返回空数组（见文件头）。
 */
export function rankPresets(query: string, index: PresetIndex, limit = 3): RankedPreset[] {
  const q = String(query ?? "").toLowerCase().trim();
  if (!q || !Array.isArray(index?.items) || index.items.length === 0) return [];

  const families = new Set<HueFamily>();
  for (const family of Object.keys(FAMILY_WORDS) as HueFamily[]) {
    if (has(q, FAMILY_WORDS[family])) families.add(family);
  }
  const radius = new Set<RadiusTier>();
  for (const tier of Object.keys(RADIUS_WORDS) as RadiusTier[]) {
    if (has(q, RADIUS_WORDS[tier])) radius.add(tier);
  }
  const wantDark = has(q, MODE_WORDS.dark);
  const wantLight = has(q, MODE_WORDS.light);
  const targets = hueTargets(q);

  const stems = stemCandidates(q);
  const df = documentFrequency(index.items, stems);
  const kept = stems
    .map((stem) => ({ stem, ratio: (df.get(stem) ?? 0) / index.items.length }))
    .filter((s) => s.ratio > 0 && s.ratio <= 0.5)
    .map((s) => ({ stem: s.stem, weight: s.ratio <= 0.15 ? 4 : 3 }));

  const scored = index.items.map((item) => {
    const hay = (item.intent + " " + item.label + " " + (item.tags ?? []).join(" ") + " " + item.fonts.sans + " " + item.fonts.serif).toLowerCase();
    let stemScore = 0;
    for (const { stem, weight } of kept) if (hay.includes(stem)) stemScore += weight;
    stemScore = Math.min(stemScore, 12);

    let hueScore = 0;
    let bestDistance = 180;
    if (targets.length && item.hue.chroma >= 0.02) {
      bestDistance = Math.min(...targets.map((t) => hueDistance(item.hue.peak, t)));
      if (bestDistance <= 30) hueScore = 3;
      else if (bestDistance <= 60) hueScore = 1;
    }

    const familyScore = families.size && families.has(item.hue.family) ? 2 : 0;
    const radiusScore = radius.size && radius.has(item.radius) ? 2 : 0;
    const modeScore = (wantDark && item.surfaces.darkL !== null && item.surfaces.darkL <= 0.25 ? 2 : 0) +
      (wantLight && item.surfaces.lightL !== null && item.surfaces.lightL >= 0.92 ? 2 : 0);
    const wantsMono = has(q, ["等宽", "mono", "代码", "终端", "开发者"]);
    // 等宽字是细分选择：没点名就不要让它主导候选（darkmatter 这类会挤掉真正的暖色起点）
    const monoPenalty = !wantsMono && /mono|courier|code/i.test(item.fonts.sans) ? -2 : 0;
    // 提到「背景/底色/页面」但没要深色时，浅底主题更像用户描述的东西
    const wantsLightSurface = !wantDark && has(q, ["背景", "底色", "页面", "文档", "站"]);
    const surfaceScore = wantsLightSurface && item.surfaces.lightL !== null && item.surfaces.lightL >= 0.94 ? 2 : 0;
    const fontScore = fontHint(item, q);

    return {
      slug: item.slug,
      label: item.label,
      intent: item.intent,
      score: stemScore + hueScore + familyScore + radiusScore + modeScore + fontScore + monoPenalty + surfaceScore,
      family: item.hue.family,
      distance: bestDistance,
    };
  });

  // 至少有一个真信号才给候选；纯泛词（改一下/来一套）返回空
  const meaningful = scored.filter((s) => s.score >= 2);
  if (!meaningful.length) return [];

  meaningful.sort((a, b) => (b.score - a.score) || (a.distance - b.distance) || a.slug.localeCompare(b.slug));
  const picked = meaningful.slice(0, Math.max(1, limit));

  // 多样性：全是同一色相族时，用分数最高的另一族替换末位。
  const first = picked[0];
  if (picked.length >= 2 && first && new Set(picked.map((p) => p.family)).size === 1) {
    const other = meaningful.find((s) => s.family !== first.family);
    if (other) picked[picked.length - 1] = other;
  }

  return picked.map(({ slug, label, intent, score }) => ({ slug, label, intent, score }));
}
