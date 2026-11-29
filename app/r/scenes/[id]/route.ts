import { NextResponse } from "next/server";

import { SITE_URL } from "@/lib/site";
import { loadScenesConfig, toPublicScene } from "@/utils/scenes";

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

  return NextResponse.json(toPublicScene(scene, SITE_URL), {
    headers: { "cache-control": "public, max-age=3600", "x-content-type-options": "nosniff" },
  });
}
