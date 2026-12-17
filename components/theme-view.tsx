"use client";

import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar";
import { formatDate } from "@/utils/format-date";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { useEditorStore } from "@/store/editor-store";
import { useForkTheme, useToggleLike } from "@/hooks/themes";
import { useCopyToClipboard } from "@/hooks/use-copy-to-clipboard";
import { useSessionGuard } from "@/hooks/use-guards";
import { usePostLoginAction } from "@/hooks/use-post-login-action";
import type { Theme } from "@/types/theme";
import { licenseLabel } from "@/utils/license-id";
import { themeShareUrl } from "@/utils/theme-url";
import type { VerificationReport } from "@/utils/theme-verified";
import { cn } from "@/lib/utils";
import Link from "next/link";
import {
  BadgeCheck,
  Calendar,
  Copy,
  Edit,
  FileText,
  Heart,
  Info,
  Loader2,
  Moon,
  Share2,
  Sun,
} from "lucide-react";
import { notFound, useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { CodeButton } from "./editor/action-bar/components/code-button";
import { CodePanelDialog } from "./editor/code-panel-dialog";
import ThemePreviewPanel from "./editor/theme-preview-panel";
import { DialogActionsProvider } from "@/hooks/use-dialog-actions";

interface CommunityData {
  /** 社区溯源：历史行许可证为 null 时由读侧兜底成 unknown（actions/community-themes.ts）。 */
  sourceUrl?: string | null;
  license?: string | null;
  attribution?: string | null;
  communityThemeId: string;
  author: { id: string; name: string; image: string | null };
  likeCount: number;
  isLikedByMe: boolean;
  publishedAt: string;
  tags: string[];
}

interface ThemeViewProps {
  theme: Theme;
  communityData?: CommunityData | null;
  /** 对比度 + 规则 + CJK 的判定结果；由服务端算好，客户端只负责展示 */
  verification?: VerificationReport | null;
}

export default function ThemeView({ theme, communityData, verification }: ThemeViewProps) {
  const themeState = useEditorStore((state) => state.themeState);
  const setThemeState = useEditorStore((state) => state.setThemeState);
  const saveThemeCheckpoint = useEditorStore((state) => state.saveThemeCheckpoint);
  const previewThemeStyles = useEditorStore((state) => state.previewThemeStyles);
  const clearPreviewStyles = useEditorStore((state) => state.clearPreviewStyles);
  const router = useRouter();
  const currentMode = themeState.currentMode;
  const [codePanelOpen, setCodePanelOpen] = useState(false);
  const forkThemeMutation = useForkTheme();
  const { checkValidSession } = useSessionGuard();
  const { copyToClipboard } = useCopyToClipboard();

  useEffect(() => {
    // 查看不是编辑：预览专用动作不写 history、不清空 redo
    previewThemeStyles(theme.styles);
    return () => {
      clearPreviewStyles();
    };
  }, [theme, previewThemeStyles, clearPreviewStyles]);

  if (!theme) {
    notFound();
  }

  const toggleTheme = () => {
    setThemeState({
      ...themeState,
      currentMode: currentMode === "light" ? "dark" : "light",
    });
  };

  const handleOpenInEditor = () => {
    // 查看/打开不是“更新原主题”：必须切断 preset，否则保存对话框会把
    // 当前主题的样式写回到之前选中的另一条主题（与 ThemeCard.handleQuickApply 同因）。
    setThemeState({
      ...themeState,
      preset: undefined,
      styles: theme.styles,
    });
    saveThemeCheckpoint();
    router.push("/editor/theme");
  };

  const handleShare = () => {
    void copyToClipboard(themeShareUrl(theme.id), {
      title: "主题链接已复制到剪贴板！",
    });
  };

  const handleFork = () => {
    // 未登录先弹登录框；登录后回到本页再点一次即可。fork 需要写库，
    // 不能用匿名身份在服务端代持。
    if (!checkValidSession("signin")) return;
    forkThemeMutation.mutate(theme.id);
  };

  const publishedDate = communityData
    ? formatDate(communityData.publishedAt, { day: "numeric", month: "long", year: "numeric" })
    : null;

  // 徽章只在三项都通过时出现；tooltip 写清依据，不让人猜「已验证」是什么意思。
  const rulesText = (() => {
    if (!verification) return "";
    if (!verification.rules.ok) return "未通过";
    // 没有人工断言时，期望值与实测值同源——如实说「与令牌一致」，不说「通过」。
    return verification.rules.basis === "curated" ? "人工断言通过" : "与令牌一致";
  })();
  const verificationTitle = verification
    ? "对比度：" +
      (verification.contrast.ok ? "通过" : "未通过") +
      " · 规则：" +
      rulesText +
      " · CJK：" +
      (verification.cjk.ok ? "就绪" : "缺中文回退")
    : undefined;

  return (
    <>
      <div className="space-y-4">
        <div className="flex flex-col gap-4 sm:flex-row sm:items-start sm:justify-between">
          <div className="space-y-3">
            <div className="flex flex-wrap items-center gap-2">
              <h1 className="text-3xl font-bold">{theme.name}</h1>
              {verification?.ok && (
                <Link href={`/themes/${theme.id}/audit`} title={verificationTitle}>
                  <Badge variant="secondary" className="text-xs" title={verificationTitle}>
                    <BadgeCheck className="size-3.5" />
                    已验证
                  </Badge>
                </Link>
              )}
            </div>
            {communityData && (
              <>
                <div className="text-muted-foreground flex flex-wrap items-center gap-4 text-sm">
                  <CommunityAuthorInfo communityData={communityData} />
                  <div className="flex items-center gap-1.5">
                    <Calendar className="size-3.5" />
                    <span>{publishedDate}</span>
                  </div>
                  <div className="flex items-center gap-1.5">
                    <Heart className="size-3.5" />
                    <span>{communityData.likeCount} 人点赞</span>
                  </div>
                </div>
                <AttributionLine communityData={communityData} />
                {communityData.tags.length > 0 && (
                  <div className="flex flex-wrap gap-1.5">
                    {communityData.tags.map((tag) => (
                      <Badge key={tag} variant="secondary" className="text-xs">
                        {tag}
                      </Badge>
                    ))}
                  </div>
                )}
              </>
            )}
          </div>
          <div className="flex shrink-0 flex-wrap items-center gap-2">
            {communityData && <LikeButton communityData={communityData} />}
            <Button
              aria-label={currentMode === "dark" ? "切换到浅色模式" : "切换到深色模式"}
              variant="outline"
              size="icon"
              onClick={toggleTheme}
            >
              {currentMode === "dark" ? <Sun className="size-4" /> : <Moon className="size-4" />}
            </Button>
            <CodeButton variant="outline" size="default" onClick={() => setCodePanelOpen(true)} />
            <Button variant="outline" size="default" asChild>
              <Link href={`/themes/${theme.id}/audit`}>
                <FileText className="size-4" />
                检查报告
              </Link>
            </Button>
            <Button variant="outline" size="default" onClick={handleShare}>
              <Share2 className="size-4" />
              分享
            </Button>
            <Button
              variant="outline"
              size="default"
              onClick={handleFork}
              disabled={forkThemeMutation.isPending}
            >
              {forkThemeMutation.isPending ? (
                <Loader2 className="size-4 animate-spin" />
              ) : (
                <Copy className="size-4" />
              )}
              复制为主题
            </Button>
            <Button variant="outline" size="default" onClick={handleOpenInEditor}>
              <Edit className="size-4" />
              在编辑器中打开
            </Button>
          </div>
        </div>
      </div>

      <DialogActionsProvider>
        <div className="-m-4 mt-6 flex h-[min(80svh,900px)] flex-col">
          <ThemePreviewPanel
            styles={theme.styles}
            currentMode={currentMode}
            themeId={theme.id}
            themeName={theme.name}
          />
        </div>

        <CodePanelDialog
          open={codePanelOpen}
          onOpenChange={setCodePanelOpen}
          themeEditorState={themeState}
          themeId={theme.id}
        />
      </DialogActionsProvider>
    </>
  );
}

/**
 * 来源与许可：如实显示，包括「未声明」——藏在后台的字段等于没做。
 *
 * 只提供线索，不做真伪判定：这里显示用户自己填的内容，`unknown` 也照原样露出。
 */
function AttributionLine({ communityData }: { communityData: CommunityData }) {
  const sourceUrl = communityData.sourceUrl?.trim() || "";
  let host = "";
  if (sourceUrl) {
    try {
      host = new URL(sourceUrl).host;
    } catch {
      host = sourceUrl;
    }
  }
  const license = licenseLabel(communityData.license);

  return (
    <div className="text-muted-foreground flex flex-wrap items-center gap-1.5 text-xs">
      <Info className="size-3.5" />
      <span>来源：</span>
      {host ? (
        <a
          href={sourceUrl}
          target="_blank"
          rel="noreferrer noopener"
          className="underline-offset-2 hover:underline"
        >
          {host}
        </a>
      ) : (
        <span>未提供</span>
      )}
      <span aria-hidden>·</span>
      <span>许可：{license}</span>
      {communityData.attribution ? <span aria-hidden>·</span> : null}
      {communityData.attribution ? <span>{communityData.attribution}</span> : null}
    </div>
  );
}

function CommunityAuthorInfo({ communityData }: { communityData: CommunityData }) {
  const authorInitials = communityData.author.name
    ?.split(" ")
    .map((n) => n[0])
    .join("")
    .slice(0, 2)
    .toUpperCase();

  return (
    <div className="flex items-center gap-1.5">
      <Avatar className="h-5 w-5">
        {communityData.author.image && (
          <AvatarImage src={communityData.author.image} alt={communityData.author.name} />
        )}
        <AvatarFallback className="text-[9px]">{authorInitials}</AvatarFallback>
      </Avatar>
      <span className="text-foreground font-medium">{communityData.author.name}</span>
    </div>
  );
}

function LikeButton({ communityData }: { communityData: CommunityData }) {
  const toggleLike = useToggleLike();
  const { checkValidSession } = useSessionGuard();
  const [liked, setLiked] = useState(communityData.isLikedByMe);
  const [count, setCount] = useState(communityData.likeCount);

  usePostLoginAction("LIKE_THEME", (data?: { communityThemeId: string }) => {
    if (data?.communityThemeId === communityData.communityThemeId) {
      toggleLike.mutate(communityData.communityThemeId, {
        onSuccess: (result) => {
          setLiked(result.liked);
          setCount(result.likeCount);
        },
      });
    }
  });

  const handleLike = () => {
    if (
      !checkValidSession("signin", "LIKE_THEME", {
        communityThemeId: communityData.communityThemeId,
      })
    ) {
      return;
    }

    // Optimistic update
    setLiked((prev) => !prev);
    setCount((prev) => (liked ? prev - 1 : prev + 1));

    toggleLike.mutate(communityData.communityThemeId, {
      onSuccess: (result) => {
        setLiked(result.liked);
        setCount(result.likeCount);
      },
      onError: () => {
        // Rollback
        setLiked((prev) => !prev);
        setCount((prev) => (liked ? prev + 1 : prev - 1));
      },
    });
  };

  return (
    <Button
      variant="outline"
      size="default"
      onClick={handleLike}
      className={cn(liked && "text-red-500")}
    >
      <Heart className={cn("size-4", liked && "fill-current")} />
      {count > 0 ? count : "Like"}
    </Button>
  );
}
