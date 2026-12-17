#!/usr/bin/env node --import tsx
/**
 * 从 `data/scenes.json` 生成预览元数据与可安装场景快照。
 *
 * 用法：
 *   npm run gen:scenes           # 写盘
 *   npm run gen:scenes -- --check  # 只比对，不一致退出 1
 */
import { readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";

import { loadScenesConfig } from "../utils/scenes";
import { buildSceneRegistryItem } from "../utils/scene-registry";

const OUT = join("components", "examples", "scenes.generated.ts");
const BLOCKS_OUT = join("data", "scene-blocks.generated.json");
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
      }, preview: ${JSON.stringify(scene.preview ?? { placement: "tab" })} },`
  ),
  "] as const;",
  "",
  'export type SceneId = (typeof SCENES)[number]["id"];',
  "",
];
const content = lines.join("\n");
const distributed = scenes.filter((scene) => scene.distribution === "registry:block");
const blocks = Object.fromEntries(
  distributed.map((scene) => [scene.id, buildSceneRegistryItem(scene)])
);
const outputs = [
  { path: OUT, content },
  { path: BLOCKS_OUT, content: `${JSON.stringify(blocks, null, 2)}\n` },
];

if (checkOnly) {
  const stale = [];
  for (const output of outputs) {
    let existing = "";
    try {
      existing = readFileSync(output.path, "utf8");
    } catch {
      existing = "";
    }
    if (existing !== output.content) stale.push(output.path);
  }
  if (stale.length) {
    console.error(`[gen:scenes] ${stale.join("、")} 与场景源码或配置不一致，跑 npm run gen:scenes`);
    process.exit(1);
  }
  console.log(`[gen:scenes] ${OUT} 已是最新`);
  console.log(`[gen:scenes] ${BLOCKS_OUT} 已是最新（${distributed.length} 个分发场景）`);
} else {
  for (const output of outputs) writeFileSync(output.path, output.content);
  console.log(`[gen:scenes] 已写入 ${OUT}（${scenes.length} 个公开场景）`);
  console.log(`[gen:scenes] 已写入 ${BLOCKS_OUT}（${distributed.length} 个分发场景）`);
}
