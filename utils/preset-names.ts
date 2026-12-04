// 预设的中文名与搜索别名（单一真源）。
//
// 命名策略（2026-12-04 作者决定）：**中文名是主展示名**，英文 label 降为小字副名，
// 只在悬停/搜索/机器可读面保留（registry、llms.txt、旧截图仍用英文 label）。
// 正名走诗意短名（2–4 字，贴合配色气质），旧中文名与关键词一律沉到 aliases 里，
// 保证「搜旧名/搜颜色词」都还能命中。
// 新增预设时只改这一张表。
export type PresetNameEntry = {
  /** 中文主名（页面上显示的大字） */
  zh?: string;
  /** 搜索联想词：旧名、颜色词、气质词都放这里 */
  aliases?: string[];
};

export const PRESET_NAMES: Record<string, PresetNameEntry> = {
  default: { zh: "默认", aliases: ["基础", "原生"] },

  // ---- 主要预设 ----
  "modern-minimal": { zh: "留白", aliases: ["现代简约", "简约", "极简", "黑白"] },
  "violet-bloom": { zh: "紫雾生花", aliases: ["紫罗兰绽放", "紫罗兰", "紫色", "花开"] },
  "violet-chat": { zh: "紫庭夜话", aliases: ["紫罗兰对话", "对话", "聊天", "紫色"] },
  "mocha-mousse": { zh: "摩卡浮雪", aliases: ["摩卡慕斯", "摩卡", "咖啡", "棕色", "暖色"] },
  "amethyst-haze": { zh: "紫晶浮岚", aliases: ["紫晶薄雾", "紫水晶", "紫色", "雾"] },
  "pixel-hellfire": { zh: "焰芯像素", aliases: ["地狱火像素", "毁灭战士", "像素", "复古", "游戏"] },
  "kodama-grove": { zh: "林间木灵", aliases: ["木灵之森", "森林", "绿色", "自然"] },
  "cosmic-night": { zh: "星河长夜", aliases: ["宇宙之夜", "宇宙", "夜空", "深色", "暗色"] },
  "quantum-rose": { zh: "量子玫影", aliases: ["量子玫瑰", "量子", "玫瑰", "粉色"] },
  "bold-tech": { zh: "锐界", aliases: ["大胆科技", "科技", "深色"] },
  "elegant-luxury": { zh: "鎏金", aliases: ["优雅奢华", "奢华", "金色", "高级"] },
  "amber-minimal": { zh: "琥珀留白", aliases: ["琥珀极简", "琥珀", "极简", "橙色"] },
  "neo-brutalism": { zh: "粗野宣言", aliases: ["新粗野主义", "粗野", "撞色"] },
  "solar-dusk": { zh: "落霞", aliases: ["落日黄昏", "日落", "黄昏", "橙色"] },
  "pastel-dreams": { zh: "柔彩浮梦", aliases: ["粉彩梦境", "粉彩", "梦境", "柔和"] },
  "clean-slate": { zh: "初见", aliases: ["空白石板", "干净", "石板", "中性"] },
  "ocean-breeze": { zh: "海风徐来", aliases: ["海风", "海洋", "微风", "蓝色"] },
  "retro-arcade": { zh: "街机旧梦", aliases: ["复古街机", "街机", "像素"] },
  "midnight-bloom": { zh: "午夜昙花", aliases: ["午夜绽放", "午夜", "绽放", "深色"] },
  "northern-lights": { zh: "北境极光", aliases: ["极光", "北极", "绿色"] },
  "vintage-paper": { zh: "旧纸陈香", aliases: ["复古纸张", "纸张", "米色", "旧"] },
  "sunset-horizon": { zh: "长河落日", aliases: ["日落地平线", "日落", "地平线", "橙色"] },
  "starry-night": { zh: "梵星夜", aliases: ["星月夜", "星空", "夜晚", "深蓝"] },
  "soft-pop": { zh: "柔彩波普", aliases: ["柔和波普", "流行", "撞色"] },
  "sage-garden": { zh: "鼠尾草庭", aliases: ["鼠尾草花园", "花园", "绿色"] },

  // ---- 其余内置预设 ----
  "sky-blue": { zh: "晴空", aliases: ["天空蓝", "天蓝", "蓝色", "清透"] },
  bubblegum: { zh: "泡泡糖云", aliases: ["泡泡糖", "粉色", "糖果", "甜"] },
  notebook: { zh: "手账", aliases: ["笔记本", "纸张", "笔记", "浅色"] },
  catppuccin: { zh: "奶油雾色", aliases: ["猫布奇诺", "卡布奇诺", "低饱和", "雾色"] },
  graphite: { zh: "石墨", aliases: ["石墨灰", "灰色", "中性"] },
  perpetuity: { zh: "恒夜", aliases: ["永恒灰", "永恒", "深色", "灰"] },
  tangerine: { zh: "橘光", aliases: ["蜜橘", "橘子", "橙色", "暖色"] },
  nature: { zh: "青野", aliases: ["自然绿", "自然", "绿色", "森林"] },
  "lime-mint": { zh: "青柠薄荷", aliases: ["青柠绿", "青柠", "柠檬", "绿色"] },
  claymorphism: { zh: "陶土软糖", aliases: ["黏土拟态", "黏土", "立体", "柔和"] },
  cyberpunk: { zh: "霓虹赛博", aliases: ["赛博朋克", "赛博", "霓虹", "紫色"] },
  caffeine: { zh: "深焙", aliases: ["咖啡因", "咖啡", "棕色", "深色"] },
  candyland: { zh: "糖霜乐园", aliases: ["糖果乐园", "糖果", "彩色", "甜"] },
  "warm-clay": { zh: "暖陶", aliases: ["暖陶米色", "米色", "暖色", "陶土"] },
  "mono-sharp": { zh: "黑白刀锋", aliases: ["黑白极简", "黑白", "极简", "单色"] },
  darkmatter: { zh: "暗物质", aliases: ["暗黑", "深色", "纯黑"] },
  mono: { zh: "纯粹", aliases: ["纯黑白", "黑白", "单色"] },
};

/** 预设中文主名；没有配置时返回 undefined（页面回落到英文 label）。 */
export function presetNameZh(presetId: string | undefined | null): string | undefined {
  if (!presetId) return undefined;
  return PRESET_NAMES[presetId]?.zh;
}

/**
 * 展示/机器可读面的主名：中文主名优先，回落到英文 label 或 slug。
 *
 * 机器可读面（index.json / llms.txt / card / registry title）统一用它，保证
 * 「人看的中文」和「agent 读的中文」是同一个名字；英文仍以 `labelEn` 并列保留。
 */
export function presetDisplayName(presetId: string, englishLabel?: string): string {
  return presetNameZh(presetId) ?? englishLabel ?? presetId;
}

/** 搜索匹配：中文主名 + 英文主名 + 联想词，任一命中即可（空查询视为命中）。 */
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
