/* AUTO-GENERATED from data/scenes.json — 不要手改，改 data/scenes.json 后跑 npm run gen:scenes */

export const SCENES = [
  { id: "cards", label: "卡片", weight: 4 },
  { id: "dashboard", label: "仪表盘", weight: 4 },
  { id: "application", label: "应用", weight: 3 },
  { id: "marketing", label: "营销", weight: 5 },
  { id: "mail", label: "邮件", weight: 3 },
  { id: "typography", label: "排版", weight: 4 },
] as const;

export type SceneId = (typeof SCENES)[number]["id"];
