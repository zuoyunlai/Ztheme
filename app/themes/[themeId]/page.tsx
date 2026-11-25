import { getViewableTheme } from "@/actions/themes";
import { ThemeNotFoundError } from "@/types/errors";
import { notFound } from "next/navigation";
import { getCommunityDataForTheme } from "@/actions/community-themes";
import ThemeView from "@/components/theme-view";
import { Metadata } from "next";

interface ThemePageProps {
  params: Promise<{
    themeId: string;
  }>;
}

export async function generateMetadata({ params }: ThemePageProps): Promise<Metadata> {
  const { themeId } = await params;
  const [theme, communityData] = await Promise.all([
    getViewableTheme(themeId).catch(() => null),
    getCommunityDataForTheme(themeId),
  ]);

  // 在 metadata 阶段就定生死：这样 404 状态码能在响应头发送前定下来
  // （页面里再调 notFound() 时，loading.tsx 已让响应开始流式输出，状态码会停在 200）
  if (!theme) {
    notFound();
  }

  const tags = communityData?.tags ?? [];
  const authorName = communityData?.author?.name;
  const description =
    tags.length > 0 && authorName
      ? `A ${tags.join(", ")} shadcn/ui theme by ${authorName}`
      : `Discover shadcn/ui themes - ${theme?.name} theme`;

  return {
    title: `${theme.name} - Ztheme`,
    description,
    keywords: tags.length > 0 ? tags : undefined,
    openGraph: {
      title: `${theme?.name} - Ztheme`,
      description,
      type: "website",
    },
    twitter: {
      card: "summary_large_image",
      title: `${theme?.name} - Ztheme`,
      description,
    },
    robots: {
      index: !!communityData,
      follow: true,
    },
  };
}

export default async function ThemePage({ params }: ThemePageProps) {
  const { themeId } = await params;
  const [theme, communityData] = await Promise.all([
    // 未发布且非本人：按「不存在」处理，走 not-found 而不是 500
    getViewableTheme(themeId).catch((error) => {
      if (error instanceof ThemeNotFoundError) {
        notFound();
      }
      throw error;
    }),
    getCommunityDataForTheme(themeId),
  ]);

  return (
    <div className="flex flex-1 flex-col">
      <div className="container mx-auto px-4 py-8">
        <ThemeView theme={theme} communityData={communityData} />
      </div>
    </div>
  );
}
