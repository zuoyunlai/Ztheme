import { AI_REQUEST_FREE_TIER_LIMIT, MAX_FREE_THEMES } from "@/lib/constants";

type Feature = {
  description: string;
  status: "done" | "pending";
};

export const FREE_SUB_FEATURES: Feature[] = [
  { description: "完整的主题定制", status: "done" },
  { description: `${AI_REQUEST_FREE_TIER_LIMIT} AI generated themes`, status: "done" },
  { description: `Save and share up to ${MAX_FREE_THEMES} themes`, status: "done" },
  { description: "通过 CSS 变量导入主题", status: "done" },
  { description: "通过 CSS 变量导出主题", status: "done" },
  { description: "通过 Shadcn Registry 命令导出主题", status: "done" },
  { description: "对比度检查", status: "done" },
];

export const PRO_SUB_FEATURES: Feature[] = [
  { description: "无限保存与分享主题", status: "done" },
  { description: "无限次 AI 生成主题", status: "done" },
  { description: "用 AI 从图片生成主题", status: "done" },
  { description: "优先支持", status: "done" },
  { description: "保存自己的字体与配色", status: "pending" },
];
