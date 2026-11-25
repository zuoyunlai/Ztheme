// 社区主题标签的中文名（标签值本身是入库的英文 slug，这里只负责展示）。
export const THEME_TAG_LABELS: Record<string, string> = {
  colorful: "多彩", minimal: "极简", professional: "专业", playful: "活泼",
  warm: "暖色", cool: "冷色", "high-contrast": "高对比", pastel: "粉彩",
  earthy: "大地色", neon: "霓虹", retro: "复古", futuristic: "未来感",
  nature: "自然", monochrome: "单色", vibrant: "鲜艳", elegant: "优雅",
  bold: "大胆", soft: "柔和", gradient: "渐变", flat: "扁平",
  glassmorphism: "玻璃拟态", neumorphism: "新拟态", brutalist: "粗野",
  corporate: "企业", startup: "创业", dashboard: "仪表盘", "e-commerce": "电商",
  portfolio: "作品集", blog: "博客", saas: "SaaS", "landing-page": "落地页",
  ocean: "海洋", sunset: "日落", forest: "森林", candy: "糖果",
  midnight: "午夜", nordic: "北欧", tropical: "热带", autumn: "秋日",
  winter: "冬日", spring: "春日", cyberpunk: "赛博朋克", vintage: "复古做旧",
  "art-deco": "装饰艺术", industrial: "工业", zen: "禅意", accessible: "无障碍",
  romantic: "浪漫", geometric: "几何",
};

export function themeTagLabel(tag: string): string {
  return THEME_TAG_LABELS[tag] ?? tag;
}
