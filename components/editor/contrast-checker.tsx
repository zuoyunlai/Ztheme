import { useTheme } from "@/components/theme-provider";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent } from "@/components/ui/card";
import {
  ResponsiveDialog,
  ResponsiveDialogContent,
  ResponsiveDialogDescription,
  ResponsiveDialogHeader,
  ResponsiveDialogTitle,
} from "@/components/ui/revola";
import { Separator } from "@/components/ui/separator";
import { cn } from "@/lib/utils";
import { CONTRAST_TEXT_MIN } from "@/utils/preset-rules";
import { ThemeStyleProps } from "@/types/theme";
import { AlertTriangle, Check, Moon, Sun } from "lucide-react";
import { useState } from "react";
import { useContrastChecker } from "../../hooks/use-contrast-checker";
import { Button } from "../ui/button";
import { Tooltip, TooltipContent, TooltipTrigger } from "../ui/tooltip";

type ContrastCheckerProps = {
  currentStyles: ThemeStyleProps;
  open: boolean;
  onOpenChange: (open: boolean) => void;
};

// 面板自查用正文级阈值。面板的配对集合与公开契约不同（见下方说明），
// 所以这里显式命名，避免被误读成「面板判定就是 verified 判定」。
const PANEL_MIN_CONTRAST_RATIO = CONTRAST_TEXT_MIN;

type ColorCategory = "content" | "interactive" | "functional";

type ColorPair = {
  id: string;
  foregroundId: keyof ThemeStyleProps;
  backgroundId: keyof ThemeStyleProps;
  foreground: string | undefined;
  background: string | undefined;
  label: string;
  category: ColorCategory;
};

const ContrastChecker = ({ currentStyles, open, onOpenChange }: ContrastCheckerProps) => {
  const [filter, setFilter] = useState<"all" | "issues">("all");
  const { theme, toggleTheme } = useTheme();

  const colorPairsToCheck: ColorPair[] = [
    // Content - Base, background, cards, containers
    {
      id: "base",
      foregroundId: "foreground",
      backgroundId: "background",
      foreground: currentStyles?.["foreground"],
      background: currentStyles?.["background"],
      label: "Base",
      category: "content",
    },
    {
      id: "card",
      foregroundId: "card-foreground",
      backgroundId: "card",
      foreground: currentStyles?.["card-foreground"],
      background: currentStyles?.["card"],
      label: "Card",
      category: "content",
    },
    {
      id: "popover",
      foregroundId: "popover-foreground",
      backgroundId: "popover",
      foreground: currentStyles?.["popover-foreground"],
      background: currentStyles?.["popover"],
      label: "Popover",
      category: "content",
    },
    {
      id: "muted",
      foregroundId: "muted-foreground",
      backgroundId: "muted",
      foreground: currentStyles?.["muted-foreground"],
      background: currentStyles?.["muted"],
      label: "Muted",
      category: "content",
    },

    // Interactive - Buttons, links, actions
    {
      id: "primary",
      foregroundId: "primary-foreground",
      backgroundId: "primary",
      foreground: currentStyles?.["primary-foreground"],
      background: currentStyles?.["primary"],
      label: "主色",
      category: "interactive",
    },
    {
      id: "secondary",
      foregroundId: "secondary-foreground",
      backgroundId: "secondary",
      foreground: currentStyles?.["secondary-foreground"],
      background: currentStyles?.["secondary"],
      label: "次色",
      category: "interactive",
    },
    {
      id: "accent",
      foregroundId: "accent-foreground",
      backgroundId: "accent",
      foreground: currentStyles?.["accent-foreground"],
      background: currentStyles?.["accent"],
      label: "强调色",
      category: "interactive",
    },

    // Functional - Sidebar, destructive, special purposes
    {
      id: "destructive",
      foregroundId: "destructive-foreground",
      backgroundId: "destructive",
      foreground: currentStyles?.["destructive-foreground"],
      background: currentStyles?.["destructive"],
      label: "危险",
      category: "functional",
    },
    {
      id: "sidebar",
      foregroundId: "sidebar-foreground",
      backgroundId: "sidebar",
      foreground: currentStyles?.["sidebar-foreground"],
      background: currentStyles?.["sidebar"],
      label: "侧栏基础色",
      category: "functional",
    },
    {
      id: "sidebar-primary",
      foregroundId: "sidebar-primary-foreground",
      backgroundId: "sidebar-primary",
      foreground: currentStyles?.["sidebar-primary-foreground"],
      background: currentStyles?.["sidebar-primary"],
      label: "侧栏主色",
      category: "functional",
    },
    {
      id: "sidebar-accent",
      foregroundId: "sidebar-accent-foreground",
      backgroundId: "sidebar-accent",
      foreground: currentStyles?.["sidebar-accent-foreground"],
      background: currentStyles?.["sidebar-accent"],
      label: "侧栏强调色",
      category: "functional",
    },
  ];

  const validColorPairsToCheck = colorPairsToCheck.filter(
    (pair): pair is ColorPair & { foreground: string; background: string } =>
      !!pair.foreground && !!pair.background
  );
  const contrastResults = useContrastChecker(validColorPairsToCheck);

  const getContrastResult = (pairId: string) => {
    return contrastResults?.find((res) => res.id === pairId);
  };

  // 无法判定（NaN）不计入 Issues：它既不是问题也不是通过，单独在卡片上显示 N/A
  const totalIssues = contrastResults?.filter(
    (result) => !Number.isNaN(result.contrastRatio) && result.contrastRatio < PANEL_MIN_CONTRAST_RATIO
  ).length;

  const filteredPairs =
    filter === "all"
      ? colorPairsToCheck
      : colorPairsToCheck.filter((pair) => {
          const result = getContrastResult(pair.id);
          return (
            result &&
            !Number.isNaN(result.contrastRatio) &&
            result.contrastRatio < PANEL_MIN_CONTRAST_RATIO
          );
        });

  // Group color pairs by category
  const categoryLabels: Record<ColorCategory, string> = {
    content: "内容与容器",
    interactive: "交互元素",
    functional: "导航与功能色",
  };

  const categories: ColorCategory[] = ["content", "interactive", "functional"];
  const groupedPairs = categories
    .map((category) => ({
      category,
      label: categoryLabels[category],
      pairs: filteredPairs.filter((pair) => pair.category === category),
    }))
    .filter((group) => group.pairs.length > 0);

  return (
    <ResponsiveDialog open={open} onOpenChange={onOpenChange}>
      <ResponsiveDialogContent className="flex max-h-[95dvh] flex-col gap-0 space-y-6 overflow-hidden shadow-lg sm:max-h-[min(700px,85dvh)] sm:w-[calc(100%-2rem)] sm:max-w-4xl sm:pt-6">
        <div className="flex flex-col items-end justify-between gap-4 px-6 sm:flex-row">
          <ResponsiveDialogHeader className="text-left">
            <ResponsiveDialogTitle>对比度检查</ResponsiveDialogTitle>
            <ResponsiveDialogDescription>
              面板按当前模式做快速自查：配对与阈值和公开契约不同，也不覆盖暗色模式、品牌集与 APCA，因此不参与 verified 判定。WCAG 2.0 AA 要求对比度至少为 {PANEL_MIN_CONTRAST_RATIO}:1{" • "}
              <a
                href="https://www.w3.org/TR/WCAG21/"
                target="_blank"
                rel="noopener noreferrer"
                className="text-primary hover:text-primary/80 underline transition-colors"
              >
                了解更多
              </a>
            </ResponsiveDialogDescription>
          </ResponsiveDialogHeader>

          <div className="hidden items-center gap-2 md:flex">
            <Tooltip>
              <TooltipTrigger asChild>
                <Button
                  aria-label="切换主题"
                  variant="ghost"
                  size="sm"
                  onClick={(e) => toggleTheme({ x: e.clientX, y: e.clientY })}
                >
                  {theme === "light" ? (
                    <Sun className="h-3.5 w-3.5" />
                  ) : (
                    <Moon className="h-3.5 w-3.5" />
                  )}
                </Button>
              </TooltipTrigger>
              <TooltipContent side="bottom">
                <p className="text-xs">切换主题</p>
              </TooltipContent>
            </Tooltip>
            <Button
              variant={filter === "all" ? "default" : "outline"}
              size="sm"
              onClick={() => setFilter("all")}
            >
              全部
            </Button>
            <Button
              size="sm"
              disabled={totalIssues === 0}
              variant={filter === "issues" ? "default" : "outline"}
              onClick={() => setFilter("issues")}
            >
              <AlertTriangle className={cn("mr-1 h-3 w-3")} />
              问题（{totalIssues}）
            </Button>
          </div>
        </div>

        {/* 用原生 overflow-y-auto 而不是 ScrollArea：Radix ScrollArea 在这个弹窗里
            只给出 viewport、不渲染 scrollbar/thumb，用户看不到任何滚动条。
            min-h-0 必需，否则这个 flex 子项按内容撑高，被外层 overflow-hidden 裁掉。 */}
        <div className="scrollbar-thin relative min-h-0 flex-1 overflow-y-auto overscroll-contain">
          <div className="space-y-6 px-6">
            {groupedPairs.map((group) => (
              <div key={group.category} className="">
                <div className="bg-background sticky -top-px z-10 flex items-center gap-2 pb-4 sm:rounded-b-xl">
                  <h2 className="text-md font-semibold">{group.label}</h2>
                  <Separator className="flex-1" />
                </div>

                <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
                  {group.pairs.map((pair) => {
                    const result = getContrastResult(pair.id);
                    // 三态：达标 / 不达标 / 无法判定（NaN 不能算通过）
                    const judged =
                      result?.contrastRatio !== undefined &&
                      !Number.isNaN(result.contrastRatio);
                    const isValid = judged && result!.contrastRatio >= PANEL_MIN_CONTRAST_RATIO;
                    const contrastRatio = judged ? result!.contrastRatio.toFixed(2) : "N/A";
                    return (
                      <Card
                        key={pair.id}
                        className={cn("transition-all duration-200", !isValid && "border-dashed")}
                      >
                        <CardContent className="p-4">
                          <div className="mb-3 flex items-center justify-between">
                            <h3
                              className={cn(
                                "flex items-center font-medium",
                                !isValid && "text-destructive"
                              )}
                            >
                              {pair.label}
                              {!isValid && <AlertTriangle className="ml-1 size-3.5" />}
                            </h3>
                            <Badge
                              variant={isValid ? "default" : "destructive"}
                              className={cn(
                                "flex items-center gap-1 text-xs",
                                isValid
                                  ? "bg-muted text-muted-foreground"
                                  : "bg-destructive text-destructive-foreground"
                              )}
                            >
                              {isValid ? (
                                <>
                                  <Check className="h-3 w-3" />
                                  {contrastRatio}
                                </>
                              ) : (
                                <>
                                  <AlertTriangle className="h-3 w-3" />
                                  {contrastRatio}
                                </>
                              )}
                            </Badge>
                          </div>
                          <div className="flex items-center gap-2">
                            <div className="flex flex-1 flex-col items-center gap-3">
                              <div className="flex w-full items-center gap-3">
                                <div
                                  style={{
                                    backgroundColor: pair.background ?? "#000000",
                                  }}
                                  className="h-12 w-12 flex-shrink-0 rounded-md border-[length:var(--border-width)] shadow-sm"
                                ></div>
                                <div className="flex flex-col">
                                  <span className="text-xs font-medium">背景</span>
                                  <span className="text-muted-foreground font-mono text-xs">
                                    {pair.background}
                                  </span>
                                </div>
                              </div>
                              <div className="flex w-full items-center gap-3">
                                <div
                                  style={{
                                    backgroundColor: pair.foreground ?? "#ffffff",
                                  }}
                                  className="h-12 w-12 flex-shrink-0 rounded-md border-[length:var(--border-width)] shadow-sm"
                                ></div>
                                <div className="flex flex-col">
                                  <span className="text-xs font-medium">前景</span>
                                  <span className="text-muted-foreground font-mono text-xs">
                                    {pair.foreground}
                                  </span>
                                </div>
                              </div>
                            </div>
                            <div
                              style={{
                                backgroundColor: pair.background ?? "transparent",
                              }}
                              className="flex h-full min-h-[120px] flex-1 items-center justify-center overflow-hidden rounded-lg border-[length:var(--border-width)] shadow-sm"
                            >
                              {/* 按真实用法渲染：36px 的「Aa」属于大文本，3:1 就够，
                                  反而会让人以为没问题；真正会翻车的是 12–14px 的按钮/徽章标签。 */}
                              {pair.foreground && pair.background ? (
                                <div className="w-full space-y-2 p-3">
                                  <div
                                    style={{ color: pair.foreground }}
                                    className="rounded-md px-3 py-1.5 text-center text-[14px] font-semibold"
                                  >
                                    主要按钮 14px
                                  </div>
                                  <div
                                    style={{ color: pair.foreground }}
                                    className="rounded-md px-2 py-1 text-center text-[12px] font-medium"
                                  >
                                    徽章 12px
                                  </div>
                                  <p
                                    style={{ color: pair.foreground }}
                                    className="text-center text-[13px] leading-relaxed"
                                  >
                                    正文示例 13px：这段字就是它真实的样子
                                  </p>
                                </div>
                              ) : (
                                <p className="text-muted-foreground text-xs">预览</p>
                              )}
                            </div>
                          </div>
                        </CardContent>
                      </Card>
                    );
                  })}
                </div>
              </div>
            ))}
          </div>
        </div>
      </ResponsiveDialogContent>
    </ResponsiveDialog>
  );
};

export default ContrastChecker;
