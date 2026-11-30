import { NextResponse } from "next/server";

import { SITE_URL } from "@/lib/site";
import { loadScenesConfig, toPublicScene } from "@/utils/scenes";
import { loadGeneratedSceneRegistryItem } from "@/utils/scene-registry";
import { registryBlockItemSchema } from "@/utils/registry/schema";

/**
 * GET /r/scenes/<id>
 *
 * 单个场景的契约摘要。未知 id 与 internal 场景都返回 404，
 * 不暴露「存在但未公开」的信息。
 */
export const dynamic = "force-dynamic";

export async function GET(_req: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;

  let config;
  try {
    config = loadScenesConfig().config;
  } catch {
    return NextResponse.json(
      { error: "scenes_config_error" },
      { status: 500, headers: { "cache-control": "no-store" } }
    );
  }

  const scene = config.scenes.find(
    (item) => item.id === id && (item.visibility ?? "public") === "public"
  );
  if (!scene) {
    return NextResponse.json(
      { error: "not_found" },
      { status: 404, headers: { "cache-control": "no-store" } }
    );
  }

  const headers = { "cache-control": "public, max-age=3600", "x-content-type-options": "nosniff" };
  const summary = toPublicScene(scene, SITE_URL);
  if (scene.distribution === "registry:block") {
    const item = loadGeneratedSceneRegistryItem(scene.id);
    if (!item) {
      return NextResponse.json(
        { error: "scene_registry_stale" },
        { status: 500, headers: { "cache-control": "no-store" } }
      );
    }
    const parsed = registryBlockItemSchema.safeParse(item);
    if (!parsed.success) {
      return NextResponse.json(
        { error: "scene_registry_invalid" },
        { status: 500, headers: { "cache-control": "no-store" } }
      );
    }
    // M2 摘要字段保留给契约消费者；标准 registry 字段供 shadcn add 直接安装。
    return NextResponse.json({ ...summary, ...parsed.data }, { headers });
  }

  return NextResponse.json(summary, { headers });
}
