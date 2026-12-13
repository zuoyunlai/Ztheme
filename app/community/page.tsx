import { Metadata } from "next";

import { getCommunityThemes } from "@/actions/community-themes";
import { PageViewBeacon } from "@/components/page-view-beacon";
import {
  effectiveCommunityTimeRange,
  parseCommunityListParams,
} from "@/lib/community-list-params";
import { COMMUNITY_THEME_TAGS } from "@/lib/constants";
import type { CommunityThemesResponse } from "@/types/community";

import { CommunityThemesContent } from "./components/community-themes-content";

// 首屏主题列表随发布/点赞变化，且构建期不连接业务数据库。
export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "社区主题 - Ztheme",
  description: "发现并探索社区创作的优秀 shadcn/ui 主题。",
  keywords: [...COMMUNITY_THEME_TAGS, "shadcn", "theme", "ui"],
  alternates: { canonical: "/community" },
  openGraph: {
    title: "社区主题 - Ztheme",
    description: "发现并探索社区创作的优秀 shadcn/ui 主题。",
    url: "/community",
    type: "website",
    images: [{ url: "/opengraph-image", width: 1200, height: 630, alt: "Ztheme — 定制你的专属风格" }],
  },
  twitter: {
    card: "summary_large_image",
    title: "社区主题 - Ztheme",
    description: "发现并探索社区创作的优秀 shadcn/ui 主题。",
    images: ["/opengraph-image"],
  },
};

interface CommunityPageProps {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}

export default async function CommunityPage({ searchParams }: CommunityPageProps) {
  const query = parseCommunityListParams(await searchParams);
  // 只给默认查询做服务端首屏：筛选后的 URL 交给客户端拉取，避免把
  // 不匹配的列表塞进别的查询键。
  const isDefaultQuery =
    query.sort === "popular" &&
    query.filter === "all" &&
    query.tags.length === 0 &&
    query.timeRange === "all";

  let initialPage: CommunityThemesResponse | undefined;
  if (isDefaultQuery) {
    try {
      initialPage = await getCommunityThemes(
        query.sort,
        undefined,
        undefined,
        query.filter,
        query.tags,
        effectiveCommunityTimeRange(query.sort, query.timeRange)
      );
    } catch (error) {
      // 数据库短暂不可用时退回客户端加载，不让整页 500。
      console.warn("[community] 首屏主题加载失败，退回客户端加载：", error);
    }
  }

  return (
    <>
      <PageViewBeacon event="COMMUNITY_VIEWED" />
      <CommunityThemesContent initialPage={initialPage} />
    </>
  );
}
