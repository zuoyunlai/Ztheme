import { existsSync, readFileSync } from "node:fs";
import { dirname, join, relative, resolve } from "node:path";

import { defaultThemeState } from "@/config/theme";
import type { SceneConfig } from "@/utils/scenes";
import { generateThemeRegistryItemFromStyles } from "@/utils/registry/themes";

const IMPORT_RE = /\bimport\s+(?:[\s\S]*?\s+from\s+)?["']([^"']+)["']/g;
const HOST_DEPENDENCIES = new Set(["next", "react", "react-dom"]);

function toPosix(value: string): string {
  return value.replace(/\\/g, "/");
}

function packageName(specifier: string): string {
  const parts = specifier.split("/");
  return specifier.startsWith("@") ? parts.slice(0, 2).join("/") : (parts[0] ?? specifier);
}

function resolveSourceFile(root: string, specifier: string, fromFile: string): string {
  const base = specifier.startsWith("@/")
    ? resolve(root, specifier.slice(2))
    : resolve(dirname(fromFile), specifier);
  const candidates = [base, `${base}.tsx`, `${base}.ts`, join(base, "index.tsx"), join(base, "index.ts")];
  const file = candidates.find((candidate) => existsSync(candidate));
  if (!file) throw new Error(`找不到场景依赖：${specifier}（来自 ${fromFile}）`);
  return file;
}

function relativeImport(fromFile: string, toFile: string): string {
  const target = toFile.replace(/\.(?:tsx|ts)$/, "").replace(/\/index$/, "");
  const path = toPosix(relative(dirname(fromFile), target));
  return path.startsWith(".") ? path : `./${path}`;
}

/**
 * 把一个场景 entry 的静态 import 闭包转换成 shadcn registry:block。
 * 只内联本场景 examples；UI 交给 shadcn registry，避免覆盖用户已有组件。
 */
export function buildSceneRegistryItem(scene: SceneConfig, root = process.cwd()) {
  const sceneRoot = resolve(root, "components", "examples", scene.id);
  const files = new Map<string, { path: string; target: string; type: string; content: string }>();
  const registryDependencies = new Set<string>();
  const dependencies = new Set<string>();
  const pkg = JSON.parse(readFileSync(join(root, "package.json"), "utf8")) as {
    dependencies?: Record<string, string>;
    devDependencies?: Record<string, string>;
  };
  const versions = { ...pkg.devDependencies, ...pkg.dependencies };

  const visit = (file: string) => {
    const sourcePath = toPosix(relative(root, file));
    if (files.has(sourcePath)) return;
    // 拒绝把其他场景或通用内部模块打进 marketing 包，目标路径才可预测。
    const normalized = toPosix(file);
    const allowed = toPosix(sceneRoot);
    if (normalized !== allowed && !normalized.startsWith(`${allowed}/`)) {
      throw new Error(`场景 ${scene.id} 只能内联自己的 examples：${sourcePath}`);
    }

    const relativePath = toPosix(relative(sceneRoot, file));
    const target = `components/ztheme/${scene.id}/${relativePath}`;
    // 先登记再递归，允许示例之间出现循环引用。
    files.set(sourcePath, { path: sourcePath, target, type: "registry:component", content: "" });
    const source = readFileSync(file, "utf8");
    const content = source.replace(IMPORT_RE, (statement, specifier: string) => {
      if (specifier.startsWith("@/components/ui/")) {
        const name = specifier.slice("@/components/ui/".length).replace(/\.(?:tsx|ts)$/, "");
        if (!/^[a-z][a-z0-9-]*$/.test(name)) throw new Error(`不支持的 UI registry 依赖：${specifier}`);
        registryDependencies.add(name);
        return statement;
      }
      if (specifier === "@/lib/utils") return statement;

      if (specifier.startsWith("@/") || specifier.startsWith(".")) {
        const imported = resolveSourceFile(root, specifier, file);
        visit(imported);
        if (specifier.startsWith("@/")) {
          return statement.replace(specifier, relativeImport(file, imported));
        }
        return statement;
      }

      const name = packageName(specifier);
      if (!HOST_DEPENDENCIES.has(name)) {
        const version = versions[name];
        dependencies.add(version ? `${name}@${version}` : name);
      }
      return statement;
    });
    files.set(sourcePath, { path: sourcePath, target, type: "registry:component", content });
  };

  visit(resolveSourceFile(root, `@/${scene.entry}`, join(root, scene.entry)));
  const theme = generateThemeRegistryItemFromStyles("default", defaultThemeState.styles);

  return {
    name: scene.id,
    type: "registry:block" as const,
    title: `Ztheme ${scene.label}`,
    description: scene.intent,
    dependencies: [...dependencies].sort(),
    registryDependencies: [...registryDependencies].sort(),
    files: [...files.values()].sort((a, b) => a.path.localeCompare(b.path)),
    css: theme.css,
    cssVars: theme.cssVars,
  };
}

export type SceneRegistryItem = ReturnType<typeof buildSceneRegistryItem>;

/** 路由只读生成快照，不在请求时重复遍历源码与 import 图。 */
export function loadGeneratedSceneRegistryItem(
  sceneId: string,
  root = process.cwd()
): SceneRegistryItem | null {
  const file = join(root, "data", "scene-blocks.generated.json");
  if (!existsSync(file)) return null;
  const items = JSON.parse(readFileSync(file, "utf8")) as Record<string, SceneRegistryItem>;
  return items[sceneId] ?? null;
}
