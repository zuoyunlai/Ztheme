import { getViewableTheme } from "@/actions/themes";
import { isThemeNotFound } from "@/lib/error-identity";
import { notFound, permanentRedirect } from "next/navigation";
import { getCommunityDataForTheme } from "@/actions/community-themes";
import { PageViewBeacon } from "@/components/page-view-beacon";
import ThemeView from "@/components/theme-view";
import { ThemeDetails } from "@/components/theme/theme-details";
import { verifyTheme } from "@/utils/theme-verified";
import { Metadata } from "next";
import type { Theme, ThemeStyles } from "@/types/theme";
import { resolveSlug } from "@/utils/preset-lifecycle";
import { presetDisplayName } from "@/utils/preset-names";
import { defaultPresets } from "@/utils/theme-presets";
import { isJsonThemeId, themeCanonicalPath } from "@/lib/theme-path";
import { serializeJsonLd } from "@/lib/json-ld";
import { pageMetadata, themeSeoDescription } from "@/lib/seo";
import { breadcrumbJsonLd, themeCreativeWorkJsonLd } from "@/lib/structured-data";
import { absoluteUrl } from "@/lib/site";

interface ThemePageProps {
  params: Promise<{
    themeId: string;
  }>;
}


/**
 * 详情页取数：**先内置预设，再查库**。
 *
 * 这里原先直接调 getViewableTheme，而它只查库（已发布或本人草稿），
 * 于是 /themes/<preset> 一直 404——审计页、卡片、徽章、/rules 都是「预设优先」，
 * 只有详情页漏了这一步。预设不是数据库行，这里现场构造一个只读 Theme。
 */
async function loadTheme(rawId: string): Promise<Theme | null> {
  const slug = resolveSlug(rawId.replace(/\.json$/, ""));
  const preset = defaultPresets[slug];
  if (preset) {
    const epoch = new Date(0);
    return {
      id: slug,
      userId: "preset",
      name: presetDisplayName(slug, preset.label),
      styles: preset.styles as ThemeStyles,
      createdAt: epoch,
      updatedAt: epoch,
    };
  }

  try {
    return await getViewableTheme(slug);
  } catch (error) {
    // 用 isThemeNotFound（instanceof + 名称并集）：跨 bundle 时类身份会变，
    // 裸 instanceof 会漏判（见下方页面里的同类注释）。
    if (isThemeNotFound(error)) return null;
    throw error;
  }
}

export async function generateMetadata({ params }: ThemePageProps): Promise<Metadata> {
  const { themeId } = await params;
  const [theme, communityData] = await Promise.all([
    loadTheme(themeId),
    getCommunityDataForTheme(themeId),
  ]);

  // 注意：**不要**在 generateMetadata 里调 notFound()。
  // 实测 Next 15 会把它当成"渲染 not-found 内容"，但状态码仍是 200（软 404）；
  // 状态码由页面组件里的 notFound() 负责。
  if (!theme) {
    return { title: "主题未找到", robots: { index: false, follow: false } };
  }

  const tags = communityData?.tags ?? [];
  const authorName = communityData?.author?.name;
  const isPreset = theme.userId === "preset";
  const themeName = theme.name ?? theme.id;
  const canonicalPath = themeCanonicalPath(theme.id);
  const description = themeSeoDescription({ name: themeName, author: authorName, tags });

  return pageMetadata({
    title: themeName,
    description,
    path: canonicalPath,
    keywords: tags.length > 0 ? tags : undefined,
    images: [
      {
        url: `${canonicalPath}/opengraph-image`,
        width: 1200,
        height: 630,
        alt: `${themeName} 主题预览`,
      },
    ],
    // 内置预设是产品核心资产，必须可被检索；社区主题只在已发布时可索引。
    robots: {
      index: isPreset || !!communityData,
      follow: true,
    },
  });
}

export default async function ThemePage({ params }: ThemePageProps) {
  const { themeId } = await params;
  // .json 是历史读取入口：同一内容不应有两个可索引 URL。
  if (isJsonThemeId(themeId)) {
    permanentRedirect(themeCanonicalPath(themeId));
  }
  // 先把「不存在」折成 null，再在同步位置 notFound()。
  // 两个坑：① 判「不存在」只能走 isThemeNotFound——服务端模块可能被打进多个
  // bundle，类身份会变，裸 instanceof 漏判会把 404 抛进 error boundary；
  // ② 不要在 promise 的 catch 里调 notFound()——它抛出的是控制流信号，必须在同步位置抛。
  const themePromise = loadTheme(themeId);
  const communityPromise = getCommunityDataForTheme(themeId);

  const theme = await themePromise;
  if (!theme) {
    notFound();
  }
  const communityData = await communityPromise;
  // 判定在服务端算一次，客户端只渲染：对比度 / 规则 / CJK 的依据都随 props 下去。
  const verification = verifyTheme(theme.id, theme.name ?? theme.id, theme.styles as never);
  const themeName = theme.name ?? theme.id;
  const canonicalPath = themeCanonicalPath(theme.id);
  const structuredData = [
    breadcrumbJsonLd([
      { name: "首页", path: "/" },
      { name: "主题目录", path: "/themes" },
      { name: themeName, path: canonicalPath },
    ]),
    themeCreativeWorkJsonLd({
      name: themeName,
      path: canonicalPath,
      author: communityData?.author?.name,
      datePublished: communityData?.publishedAt,
      image: absoluteUrl(`${canonicalPath}/opengraph-image`),
    }),
  ];

  return (
    <div className="flex flex-1 flex-col">
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{ __html: serializeJsonLd(structuredData) }}
      />
      <PageViewBeacon
        event="THEME_VIEWED"
        properties={{ themeId: theme.id, hasCommunityData: Boolean(communityData) }}
      />
      <div className="container mx-auto px-4 py-8">
        <ThemeView theme={theme} communityData={communityData} verification={verification} />
        <ThemeDetails
          theme={theme}
          author={communityData?.author?.name}
          tags={communityData?.tags ?? []}
        />
      </div>
    </div>
  );
}
