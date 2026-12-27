import { NextResponse } from "next/server";

import { createLogger } from "@/lib/logger";

const logger = createLogger("v0");
import { generateV0RegistryPayload } from "@/utils/registry/v0";
import { isThemeNotFound } from "@/lib/error-identity";
import { resolveRouteTheme } from "@/lib/route-theme";

// 不设 force-static：同上，用户主题必须运行期按发布状态过滤

export async function GET(_req: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;

  try {
    const theme = await resolveRouteTheme(id, {
      visibility: "public",
      sanitize: true,
    });
    // 内置预设的展示名与静态 v0 产物同口径（中文主名优先，回落 label / slug）
    const payload = generateV0RegistryPayload(theme.displayName, theme.styles);

    return new NextResponse(JSON.stringify(payload), {
      status: 200,
      headers: {
        "Access-Control-Allow-Origin": "*",
        "Content-Type": "application/json",
      },
    });
  } catch (error) {
    logger.error("生成 v0 registry payload 失败", { error: error instanceof Error ? error.message : String(error) });

    const isNotFound =
      isThemeNotFound(error) ||
      (error instanceof Error && error.message.includes("not found"));

    return new NextResponse(isNotFound ? "Theme not found" : "Failed to generate v0 payload", {
      status: isNotFound ? 404 : 500,
      headers: {
        "Content-Type": "application/json",
      },
    });
  }
}
