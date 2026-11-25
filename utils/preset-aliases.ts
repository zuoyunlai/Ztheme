// 预设中文别名（只用于搜索匹配，不改变展示名）。
//
// 预设名与作者名保持英文是既定策略（品牌与用户内容不翻），但中文用户搜「蓝色」「简约」
// 原本命中 0。这张表补上常用中文关键词；新增预设时记得同步。

export const PRESET_ALIASES: Record<string, string[]> = {
  default: ["默认"],
  "modern-minimal": ["现代简约", "简约", "极简", "黑白"],
  "violet-bloom": ["紫罗兰", "紫色", "花开"],
  "t3-chat": ["聊天", "对话"],
  "mocha-mousse": ["摩卡", "咖啡", "棕色", "暖色"],
  "amethyst-haze": ["紫水晶", "紫色", "雾"],
  "doom-64": ["毁灭战士", "复古", "像素", "游戏"],
  "kodama-grove": ["小树林", "森林", "绿色", "自然"],
  "cosmic-night": ["宇宙", "夜空", "深色", "暗色"],
  "quantum-rose": ["量子", "玫瑰", "粉色"],
  "bold-tech": ["大胆", "科技", "深色"],
  "elegant-luxury": ["优雅", "奢华", "金色"],
  "amber-minimal": ["琥珀", "极简", "橙色"],
  "neo-brutalism": ["新粗野", "粗野", "撞色"],
  "solar-dusk": ["日落", "黄昏", "橙色"],
  "pastel-dreams": ["粉彩", "梦境", "柔和"],
  "clean-slate": ["干净", "石板", "中性"],
  "ocean-breeze": ["海洋", "微风", "蓝色"],
  "retro-arcade": ["复古", "街机", "像素"],
  "midnight-bloom": ["午夜", "绽放", "深色"],
  "northern-lights": ["极光", "北极", "绿色"],
  "vintage-paper": ["复古", "纸张", "米色"],
  "sunset-horizon": ["日落", "地平线", "橙色"],
  "starry-night": ["星空", "夜晚", "深蓝"],
  "soft-pop": ["柔和", "流行", "撞色"],
  "sage-garden": ["鼠尾草", "花园", "绿色"],
};

/** 预设 id 是否命中中文别名（空查询视为命中）。 */
export function matchesPresetAlias(presetId: string, query: string): boolean {
  const q = query.trim().toLowerCase();
  if (!q) return true;
  const list = PRESET_ALIASES[presetId];
  return list ? list.some((alias) => alias.toLowerCase().includes(q)) : false;
}
