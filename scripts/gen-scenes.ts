#!/usr/bin/env node --import tsx
/**
 * 从 `data/scenes.json` 生成 `components/examples/scenes.generated.ts`。
 *
 * 只生成元数据，不生成 React import（懒加载无法静态生成）。
 *
 * 用法：
 *   npm run gen:scenes           # 写盘
 *   npm run gen:scenes -- --check  # 只比对，不一致退出 1
 */
import { readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";

import { loadScenesConfig } from "../utils/scenes";

const OUT = join("components", "examples", "scenes.generated.ts");
const checkOnly = process.argv.slice(2).includes("--check");

const { config } = loadScenesConfig();
// 只把公开场景交给客户端：internal 场景不应该出现在编辑器标签与打包产物里
const scenes = config.scenes.filter(
  (scene) => (scene.visibility ?? "public") === "public"
);
const lines = [
  "/* AUTO-GENERATED from data/scenes.json — 不要手改，改 data/scenes.json 后跑 npm run gen:scenes */",
  "",
  "export const SCENES = [",
  ...scenes.map(
    (scene) =>
      `  { id: ${JSON.stringify(scene.id)}, label: ${JSON.stringify(scene.label)}, weight: ${
        scene.weight ?? 3
      } },`
  ),
  "] as const;",
  "",
  'export type SceneId = (typeof SCENES)[number]["id"];',
  "",
];
const content = lines.join("\n");

if (checkOnly) {
  let existing = "";
  try {
    existing = readFileSync(OUT, "utf8");
  } catch {
    existing = "";
  }
  if (existing !== content) {
    console.error(`[gen:scenes] ${OUT} 与 data/scenes.json 不一致，跑 npm run gen:scenes`);
    process.exit(1);
  }
  console.log(`[gen:scenes] ${OUT} 已是最新`);
} else {
  writeFileSync(OUT, content);
  console.log(`[gen:scenes] 已写入 ${OUT}（${scenes.length} 个公开场景）`);
}
