import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";

/**
 * 场景 registry 的运行时读取面。
 *
 * 这里只读构建期生成好的 `data/scene-blocks.generated.json`，不遍历源码、
 * 不解析 import 图。`buildSceneRegistryItem` 留在 `scene-registry.ts`，
 * 只给 script 用——如果路由 import 它，Turbopack 会把动态文件访问
 * 追进请求 bundle，进而 trace 整个仓库。
 */
export type SceneRegistryItemFile = {
  path: string;
  target: string;
  type: string;
  content: string;
};

export type SceneRegistryItem = {
  name: string;
  type: string;
  title: string;
  description: string;
  dependencies: string[];
  registryDependencies: string[];
  files: SceneRegistryItemFile[];
  css: Record<string, unknown>;
  cssVars: Record<string, Record<string, unknown>>;
};

/** 读取生成快照；缺失返回 null，由路由报 scene_registry_stale。 */
export function loadGeneratedSceneRegistryItem(
  sceneId: string,
  root = process.cwd()
): SceneRegistryItem | null {
  const file = join(root, "data", "scene-blocks.generated.json");
  if (!existsSync(file)) return null;
  try {
    const items = JSON.parse(readFileSync(file, "utf8")) as Record<string, SceneRegistryItem>;
    return items[sceneId] ?? null;
  } catch {
    return null;
  }
}
