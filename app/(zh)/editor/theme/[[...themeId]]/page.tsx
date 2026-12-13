import { getTheme } from "@/actions/themes";
import { isThemeNotFound } from "@/lib/error-identity";
import Editor from "@/components/editor/editor";
import { pageMetadata } from "@/lib/seo";
import type { Theme } from "@/types/theme";
import { defaultPresets } from "@/utils/theme-presets";
import { Metadata } from "next";

export const metadata: Metadata = pageMetadata({
  title: "主题编辑器",
  description:
    "用可视化编辑器调配色、排版与细节，为任何 Tailwind + CSS 变量项目生成可直接落地的设计系统，实时预览并一键导出。",
  path: "/editor/theme",
});

// 编辑器依赖会话与实时主题数据；营销页静态化后，这里明确保持动态
export const dynamic = "force-dynamic";

/**
 * 把 URL 里的第一段解析成编辑器要的主题。
 *
 * 以前直接 `getTheme(slug)`：传 preset slug（如 `modern-minimal`）会抛
 * ThemeNotFoundError，而页面没有兜底，整页 500（digest 2432668438）。
 * 现在三级处理：
 *   1. 已发布或本人保存的主题 → 用它（他人未发布草稿按不存在处理）
 *   2. 是内置 preset → 用 preset 的 styles 现场构造（可编辑，不落库）
 *   3. 都不是 → 返回 null，按「新建」打开，而不是 500
 */
async function resolveEditorTheme(slug: string): Promise<Theme | null> {
  try {
    return await getTheme(slug);
  } catch (error) {
    if (!isThemeNotFound(error)) throw error;
  }

  const preset = defaultPresets[slug];
  if (!preset) return null;

  const now = new Date();
  // 内置预设不是 DB 行：这里只是给编辑器一个可用的初始状态
  return {
    id: slug,
    userId: "builtin",
    name: preset.label ?? slug,
    styles: preset.styles,
    createdAt: now,
    updatedAt: now,
  } as unknown as Theme;
}

export default async function EditorPage({
  params,
  searchParams,
}: {
  params: Promise<{ themeId: string[] }>;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const { themeId } = await params;
  // 审计页深链：/editor/theme/<slug>?tab=colors&highlight=<token>
  const query = await searchParams;
  const highlight = typeof query.highlight === "string" ? query.highlight : null;
  // 预设走查询参数而不是路径段：proxy.ts 只放行有会话 cookie 的 /editor/theme/:themeId，
  // 匿名用户深链到 /editor/theme/<preset> 会被 307 弹回，查询参数不受这条 matcher 影响。
  const presetSlug = typeof query.preset === "string" ? query.preset : null;
  const themeParam = themeId?.[0];
  const themePromise =
    themeParam
      ? resolveEditorTheme(themeParam)
      : presetSlug
        ? resolveEditorTheme(presetSlug)
        : Promise.resolve(null);

  return (
    <>
      {/* axe page-has-heading-one：编辑器内部是工具界面，标题只在语义上需要 */}
      <h1 className="sr-only">主题编辑器</h1>
      <Editor themePromise={themePromise} highlight={highlight} />
    </>
  );
}
