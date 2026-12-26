/* AUTO-GENERATED from data/scenes.json — 不要手改，改 data/scenes.json 后跑 npm run gen:scenes */

export const SCENES = [
  { id: "cards", label: "卡片", weight: 4, preview: {"placement":"tab","hideBelowMd":false,"container":false,"scrollClassName":"","frameClassName":"","showScrollbar":false} },
  { id: "dashboard", label: "仪表盘", weight: 4, preview: {"placement":"tab","hideBelowMd":true,"container":true,"scrollClassName":"","frameClassName":"size-full min-w-[1400px]","showScrollbar":true} },
  { id: "application", label: "应用", weight: 3, preview: {"placement":"tab","hideBelowMd":true,"container":true,"scrollClassName":"","frameClassName":"","showScrollbar":false} },
  { id: "marketing", label: "营销", weight: 5, preview: {"placement":"tab","hideBelowMd":false,"container":true,"scrollClassName":"size-full [&_[data-slot=scroll-area-scrollbar]]:z-[60]","frameClassName":"","showScrollbar":false} },
  { id: "mail", label: "邮件", weight: 3, preview: {"placement":"menu","hideBelowMd":false,"container":true,"scrollClassName":"","frameClassName":"size-full min-w-[1300px] rounded-lg border-[length:var(--border-width)]","showScrollbar":true} },
  { id: "typography", label: "排版", weight: 4, preview: {"placement":"menu","hideBelowMd":false,"container":false,"scrollClassName":"","frameClassName":"","showScrollbar":false} },
] as const;

export type SceneId = (typeof SCENES)[number]["id"];
