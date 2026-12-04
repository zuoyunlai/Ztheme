// 预设的中文名与搜索别名（单一真源）。
//
// 命名策略：英文主名不变（老截图、教程、社区帖都用英文），中文名作为副名展示，
// 并参与搜索；别名是「联想词」（如搜「蓝色」能命中海风），与正名分开维护。
// 新增预设时只改这一张表。
export type PresetNameEntry = {
  /** 中文副名，展示在英文名旁边 */
  zh?: string;
  /** 搜索联想词 */
  aliases?: string[];
};

export const PRESET_NAMES: Record<string, PresetNameEntry> = {
  default: { zh: "默认", aliases: ["基础", "原生"] },

  // ---- 25 个主要预设 ----
  "modern-minimal": { zh: "现代简约", aliases: ["简约", "极简", "黑白"] },
  "violet-bloom": { zh: "紫罗兰绽放", aliases: ["紫罗兰", "紫色", "花开"] },
  "violet-chat": { zh: "紫罗兰对话", aliases: ["对话", "聊天", "紫色"] },
  "mocha-mousse": { zh: "摩卡慕斯", aliases: ["摩卡", "咖啡", "棕色", "暖色"] },
  "amethyst-haze": { zh: "紫晶薄雾", aliases: ["紫水晶", "紫色", "雾"] },
  "pixel-hellfire": { zh: "地狱火像素", aliases: ["像素", "复古", "游戏"] },
  "kodama-grove": { zh: "木灵之森", aliases: ["小树林", "森林", "绿色", "自然"] },
  "cosmic-night": { zh: "宇宙之夜", aliases: ["宇宙", "夜空", "深色", "暗色"] },
  "quantum-rose": { zh: "量子玫瑰", aliases: ["量子", "玫瑰", "粉色"] },
  "bold-tech": { zh: "大胆科技", aliases: ["大胆", "科技", "深色"] },
  "elegant-luxury": { zh: "优雅奢华", aliases: ["优雅", "奢华", "金色"] },
  "amber-minimal": { zh: "琥珀极简", aliases: ["琥珀", "极简", "橙色"] },
  "neo-brutalism": { zh: "新粗野主义", aliases: ["新粗野", "粗野", "撞色"] },
  "solar-dusk": { zh: "落日黄昏", aliases: ["日落", "黄昏", "橙色"] },
  "pastel-dreams": { zh: "粉彩梦境", aliases: ["粉彩", "梦境", "柔和"] },
  "clean-slate": { zh: "空白石板", aliases: ["干净", "石板", "中性"] },
  "ocean-breeze": { zh: "海风", aliases: ["海洋", "微风", "蓝色"] },
  "retro-arcade": { zh: "复古街机", aliases: ["复古", "街机", "像素"] },
  "midnight-bloom": { zh: "午夜绽放", aliases: ["午夜", "绽放", "深色"] },
  "northern-lights": { zh: "极光", aliases: ["北极", "绿色"] },
  "vintage-paper": { zh: "复古纸张", aliases: ["复古", "纸张", "米色"] },
  "sunset-horizon": { zh: "日落地平线", aliases: ["日落", "地平线", "橙色"] },
  "starry-night": { zh: "星月夜", aliases: ["星空", "夜晚", "深蓝"] },
  "soft-pop": { zh: "柔和波普", aliases: ["柔和", "流行", "撞色"] },
  "sage-garden": { zh: "鼠尾草花园", aliases: ["鼠尾草", "花园", "绿色"] },

  // ---- 其余内置预设（旧版遗留，一并补齐）----
  "sky-blue": { zh: "天空蓝", aliases: ["天蓝", "蓝色", "清透"] },
  bubblegum: { zh: "泡泡糖", aliases: ["粉色", "糖果", "甜"] },
  notebook: { zh: "笔记本", aliases: ["纸张", "笔记", "浅色"] },
  catppuccin: { zh: "猫布奇诺", aliases: ["卡布奇诺", "低饱和", "雾色"] },
  graphite: { zh: "石墨灰", aliases: ["石墨", "灰色", "中性"] },
  perpetuity: { zh: "永恒灰", aliases: ["永恒", "深色", "灰"] },
  tangerine: { zh: "蜜橘", aliases: ["橘子", "橙色", "暖色"] },
  nature: { zh: "自然绿", aliases: ["自然", "绿色", "森林"] },
  "lime-mint": { zh: "青柠绿", aliases: ["青柠", "柠檬", "绿色"] },
  claymorphism: { zh: "黏土拟态", aliases: ["黏土", "立体", "柔和"] },
  cyberpunk: { zh: "赛博朋克", aliases: ["赛博", "霓虹", "紫色"] },
  caffeine: { zh: "咖啡因", aliases: ["咖啡", "棕色", "深色"] },
  candyland: { zh: "糖果乐园", aliases: ["糖果", "彩色", "甜"] },
  "warm-clay": { zh: "暖陶米色", aliases: ["米色", "暖色", "陶土"] },
  "mono-sharp": { zh: "黑白极简", aliases: ["黑白", "极简", "单色"] },
  darkmatter: { zh: "暗物质", aliases: ["暗黑", "深色", "纯黑"] },
  mono: { zh: "纯黑白", aliases: ["黑白", "单色"] },
};

/** 预设中文副名；没有配置时返回 undefined（页面只显示英文主名）。 */
export function presetNameZh(presetId: string | undefined | null): string | undefined {
  if (!presetId) return undefined;
  return PRESET_NAMES[presetId]?.zh;
}

/** 搜索匹配：中文正名 + 英文主名 + 联想词，任一命中即可（空查询视为命中）。 */
export function matchesPresetSearch(
  presetId: string,
  query: string,
  englishLabel?: string
): boolean {
  const q = query.trim().toLowerCase();
  if (!q) return true;

  const entry = PRESET_NAMES[presetId];
  const haystacks = [presetId, englishLabel ?? "", entry?.zh ?? "", ...(entry?.aliases ?? [])];
  return haystacks.some((item) => item.toLowerCase().includes(q));
}
