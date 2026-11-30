import { Suspense } from "react";
import { Metadata } from "next";
import { PageViewBeacon } from "@/components/page-view-beacon";
import { CommunityThemesContent } from "./components/community-themes-content";
import { COMMUNITY_THEME_TAGS } from "@/lib/constants";

export const metadata: Metadata = {
  title: "社区主题 - Ztheme",
  description:
    "发现并探索社区创作的优秀 shadcn/ui 主题。",
  keywords: [...COMMUNITY_THEME_TAGS, "shadcn", "theme", "ui"],
  openGraph: {
    title: "社区主题 - Ztheme",
    description:
      "发现并探索社区创作的优秀 shadcn/ui 主题。",
    type: "website",
  },
  twitter: {
    card: "summary_large_image",
    title: "社区主题 - Ztheme",
    description:
      "发现并探索社区创作的优秀 shadcn/ui 主题。",
  },
};

export default function CommunityPage() {
  return (
    <>
      <PageViewBeacon event="COMMUNITY_VIEWED" />
      <Suspense
        fallback={
          <div className="flex flex-1 items-center justify-center py-24 text-sm text-muted-foreground">
            加载社区主题…
          </div>
        }
      >
        <CommunityThemesContent />
      </Suspense>
    </>
  );
}
