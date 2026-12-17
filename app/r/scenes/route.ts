import { NextResponse } from "next/server";

import { NO_STORE_HEADERS, publicCacheHeaders } from "@/lib/http-cache";
import { SITE_URL } from "@/lib/site";
import { loadScenesConfig, toPublicScene } from "@/utils/scenes";

/**
 * GET /r/scenes
 *
 * 场景清单 + 每项契约摘要。只返回公开场景，不含源码。
 * 与 check:scenes 门禁共用 data/scenes.json，判定口径一致。
 */
export const dynamic = "force-dynamic";

export async function GET() {
  let config;
  try {
    config = loadScenesConfig().config;
  } catch {
    return NextResponse.json(
      { error: "scenes_config_error" },
      { status: 500, headers: NO_STORE_HEADERS }
    );
  }

  // 与 llms / themes/index.json 同一口径：对外地址只信 SITE_URL，不信任 Host
  const scenes = config.scenes
    .filter((scene) => (scene.visibility ?? "public") === "public")
    .map((scene) => toPublicScene(scene, SITE_URL));

  return NextResponse.json(
    { version: config.version, scenes },
    { headers: publicCacheHeaders(3600) }
  );
}
