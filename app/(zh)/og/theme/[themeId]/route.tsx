import { renderThemeOgImage } from "@/lib/og-theme";

export const runtime = "nodejs";

export const dynamic = "force-dynamic";

export async function GET(
  _request: Request,
  { params }: { params: Promise<{ themeId: string }> }
) {
  const { themeId } = await params;
  return renderThemeOgImage(themeId, "[og] 主题数据读取失败：");
}
