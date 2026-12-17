import type { ColorTokenKey } from "@/utils/token-kinds";

/** 颜色令牌在编辑器里的展示分组与中文标签（键必须来自 COLOR_TOKEN_KEYS）。 */
export type ColorTokenMeta = {
  key: ColorTokenKey;
  label: string;
};

export type ColorTokenGroupMeta = {
  title: string;
  expanded?: boolean;
  colors: ColorTokenMeta[];
};

export const COLOR_TOKEN_GROUPS: ColorTokenGroupMeta[] = [
  {
    title: "主色",
    expanded: true,
    colors: [
      { key: "primary", label: "背景" },
      { key: "primary-foreground", label: "前景" },
    ],
  },
  {
    title: "次色",
    expanded: true,
    colors: [
      { key: "secondary", label: "背景" },
      { key: "secondary-foreground", label: "前景" },
    ],
  },
  {
    title: "强调色",
    colors: [
      { key: "accent", label: "背景" },
      { key: "accent-foreground", label: "前景" },
    ],
  },
  {
    title: "基础",
    colors: [
      { key: "background", label: "背景" },
      { key: "foreground", label: "前景" },
    ],
  },
  {
    title: "卡片",
    colors: [
      { key: "card", label: "背景" },
      { key: "card-foreground", label: "前景" },
    ],
  },
  {
    title: "浮层",
    colors: [
      { key: "popover", label: "背景" },
      { key: "popover-foreground", label: "前景" },
    ],
  },
  {
    title: "弱化",
    colors: [
      { key: "muted", label: "背景" },
      { key: "muted-foreground", label: "前景" },
    ],
  },
  {
    title: "危险",
    colors: [
      { key: "destructive", label: "背景" },
      { key: "destructive-foreground", label: "前景" },
    ],
  },
  {
    title: "边框与输入框",
    colors: [
      { key: "border", label: "边框" },
      { key: "input", label: "输入框" },
      { key: "ring", label: "环" },
    ],
  },
  {
    title: "图表",
    colors: [
      { key: "chart-1", label: "图表 1" },
      { key: "chart-2", label: "图表 2" },
      { key: "chart-3", label: "图表 3" },
      { key: "chart-4", label: "图表 4" },
      { key: "chart-5", label: "图表 5" },
    ],
  },
  {
    title: "侧栏",
    colors: [
      { key: "sidebar", label: "背景" },
      { key: "sidebar-foreground", label: "前景" },
      { key: "sidebar-primary", label: "主色" },
      { key: "sidebar-primary-foreground", label: "主色前景" },
      { key: "sidebar-accent", label: "强调色" },
      { key: "sidebar-accent-foreground", label: "强调色前景" },
      { key: "sidebar-border", label: "边框" },
      { key: "sidebar-ring", label: "环" },
    ],
  },
];

/** 主题预览面板的颜色展示分组（按视觉分区组织，键同样来自 COLOR_TOKEN_KEYS）。 */
export type ColorPreviewGroupMeta = {
  title: string;
  colors: ColorTokenMeta[];
};

export const COLOR_PREVIEW_GROUPS: ColorPreviewGroupMeta[] = [
  {
    title: "主色主题配色",
    colors: [
      { key: "background", label: "背景" },
      { key: "foreground", label: "前景" },
      { key: "primary", label: "主色" },
      { key: "primary-foreground", label: "主色前景" },
    ],
  },
  {
    title: "次色与强调色",
    colors: [
      { key: "secondary", label: "次色" },
      { key: "secondary-foreground", label: "次色前景" },
      { key: "accent", label: "强调色" },
      { key: "accent-foreground", label: "强调色前景" },
    ],
  },
  {
    title: "UI 组件配色",
    colors: [
      { key: "card", label: "卡片" },
      { key: "card-foreground", label: "卡片前景" },
      { key: "popover", label: "浮层" },
      { key: "popover-foreground", label: "浮层前景" },
      { key: "muted", label: "弱化" },
      { key: "muted-foreground", label: "弱化前景" },
    ],
  },
  {
    title: "工具与表单配色",
    colors: [
      { key: "border", label: "边框" },
      { key: "input", label: "输入框" },
      { key: "ring", label: "聚焦环" },
    ],
  },
  {
    title: "状态与反馈配色",
    colors: [
      { key: "destructive", label: "危险" },
      { key: "destructive-foreground", label: "危险色前景" },
    ],
  },
  {
    title: "图表与可视化配色",
    colors: [
      { key: "chart-1", label: "图表 1" },
      { key: "chart-2", label: "图表 2" },
      { key: "chart-3", label: "图表 3" },
      { key: "chart-4", label: "图表 4" },
      { key: "chart-5", label: "图表 5" },
    ],
  },
  {
    title: "侧栏与导航配色",
    colors: [
      { key: "sidebar", label: "侧栏背景" },
      { key: "sidebar-foreground", label: "侧栏前景" },
      { key: "sidebar-primary", label: "侧栏主色" },
      { key: "sidebar-primary-foreground", label: "侧栏主色前景" },
      { key: "sidebar-accent", label: "侧栏强调色" },
      { key: "sidebar-accent-foreground", label: "侧栏强调色前景" },
      { key: "sidebar-border", label: "侧栏边框" },
      { key: "sidebar-ring", label: "侧栏聚焦环" },
    ],
  },
];
