// 预设的中文副名（展示用，英文主名不变）。
//
// 为什么是「副名」而不是替换主名：预设名与作者名保持英文是既定策略，且老截图、教程、
// 社区帖里都是英文名；直接替换会与既有资料对不上。这里只作为次要标识展示，并参与搜索。
export const PRESET_NAMES_ZH: Record<string, string> = {
  default: "默认",
  "modern-minimal": "现代简约",
  "violet-bloom": "紫罗兰绽放",
  "t3-chat": "T3 对话",
  "mocha-mousse": "摩卡慕斯",
  "amethyst-haze": "紫晶薄雾",
  "doom-64": "毁灭战士 64",
  "kodama-grove": "木灵之森",
  "cosmic-night": "宇宙之夜",
  "quantum-rose": "量子玫瑰",
  "bold-tech": "大胆科技",
  "elegant-luxury": "优雅奢华",
  "amber-minimal": "琥珀极简",
  "neo-brutalism": "新粗野主义",
  "solar-dusk": "落日黄昏",
  "pastel-dreams": "粉彩梦境",
  "clean-slate": "空白石板",
  "ocean-breeze": "海风",
  "retro-arcade": "复古街机",
  "midnight-bloom": "午夜绽放",
  "northern-lights": "极光",
  "vintage-paper": "复古纸张",
  "sunset-horizon": "日落地平线",
  "starry-night": "星月夜",
  "soft-pop": "柔和波普",
  "sage-garden": "鼠尾草花园",
};

export function presetNameZh(presetId: string | undefined | null): string | undefined {
  if (!presetId) return undefined;
  return PRESET_NAMES_ZH[presetId];
}
