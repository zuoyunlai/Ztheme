import { Metadata } from "next";
import { CommunityThemesContent } from "./components/community-themes-content";
import { COMMUNITY_THEME_TAGS } from "@/lib/constants";

export const metadata: Metadata = {
  title: "社区主题 - tweakcn",
  description:
    "发现并探索社区创作的优秀 shadcn/ui 主题。",
  keywords: [...COMMUNITY_THEME_TAGS, "shadcn", "theme", "ui"],
  openGraph: {
    title: "社区主题 - tweakcn",
    description:
      "发现并探索社区创作的优秀 shadcn/ui 主题。",
    type: "website",
  },
  twitter: {
    card: "summary_large_image",
    title: "社区主题 - tweakcn",
    description:
      "发现并探索社区创作的优秀 shadcn/ui 主题。",
  },
};

export default function CommunityPage() {
  return <CommunityThemesContent />;
}
