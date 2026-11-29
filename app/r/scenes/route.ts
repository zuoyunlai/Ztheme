import { NextResponse } from "next/server";

import { loadScenesConfig, toPublicScene } from "@/utils/scenes";

/**
 * GET /r/scenes
 *
 * 场景清单 + 每项契约摘要。只返回公开场景，不含源码。
 * 与 check:scenes 门禁共用 data/scenes.json，判定口径一致。
 */
export const dynamic = "force-dynamic";

export async function GET(req: Request) {
  let config;
  try {
    config = loadScenesConfig().config;
  } catch {
    return NextResponse.json(
      { error: "scenes_config_error" },
      { status: 500, headers: { "cache-control": "no-store" } }
    );
  }

  const base = new URL(req.url).origin;
  const scenes = config.scenes
    .filter((scene) => (scene.visibility ?? "public") === "public")
    .map((scene) => toPublicScene(scene, base));

  return NextResponse.json(
    { version: config.version, scenes },
    { headers: { "cache-control": "public, max-age=3600", "x-content-type-options": "nosniff" } }
  );
}
