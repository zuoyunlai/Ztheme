import type { ThemeStyles } from "@/types/theme";
import { buildThemeTokenView } from "@/utils/export/token-view";

/**
 * 扁平令牌文档（机器可读投影）。
 *
 * 与 DTCG（`utils/dtcg-export.ts`）的分工：
 * - DTCG 是给设计工具的分层文档（color.light.* / color.dark.* / $type / $value）；
 * - 这里是给脚本与外部工具的一张平表：键名无连字符、颜色附带 `_hex/_rgb/_hsl/_oklch`
 *   投影、另给 `dark_theme` / `slug` 这类派生元数据。
 *
 * 形态借鉴 iTerm2-Color-Schemes 的 `schemes.jsonl`（每行一套的机器可读镜像），
 * 但我们不按行分文件——单个主题就是一份 JSON，多个主题由 `/r/themes/index.json` 索引。
 *
 * 编辑器 tab 与 HTTP 端点共用本函数，避免两处各拼一遍 JSON。
 */

export const FLAT_TOKEN_METADATA_KEY = "com.ztheme.flattened";

export const FLAT_TOKEN_COMMENT =
  "Ztheme 扁平令牌：键名为下划线形式（primary-foreground → primary_foreground）；" +
  "颜色令牌额外提供 _hex / _rgb / _hsl / _oklch 投影；dark_theme 按暗色底色的相对亮度判定。" +
  "分层版本（DTCG）在 /tokens。";

export type FlatTokenDocument = {
  $comment: string;
  name: string;
  slug: string;
  dark_theme: boolean;
  light: Record<string, string>;
  dark: Record<string, string>;
  brands?: Record<string, { light: Record<string, string>; dark: Record<string, string> }>;
};

export function buildFlatTokenDocument(input: {
  name: string;
  styles: ThemeStyles;
}): FlatTokenDocument {
  const view = buildThemeTokenView(input);
  const brands = Object.fromEntries(
    Object.entries(view.brands).map(([id, pair]) => [
      id,
      { light: pair.light.values, dark: pair.dark.values },
    ])
  );

  return {
    $comment: FLAT_TOKEN_COMMENT,
    name: view.name,
    slug: view.slug,
    dark_theme: view.isDark,
    light: view.light.values,
    dark: view.dark.values,
    ...(Object.keys(brands).length ? { brands } : {}),
  };
}
