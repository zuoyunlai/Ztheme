"use client";

import { HorizontalScrollArea } from "@/components/horizontal-scroll-area";
import { ThemeToggle } from "@/components/theme-toggle";
import { TooltipWrapper } from "@/components/tooltip-wrapper";
import { Button } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { ScrollArea, ScrollBar } from "@/components/ui/scroll-area";
import { Tabs, TabsContent, TabsList } from "@/components/ui/tabs";
import { useDialogActions } from "@/hooks/use-dialog-actions";
import { useFullscreen } from "@/hooks/use-fullscreen";
import { useThemeInspector } from "@/hooks/use-theme-inspector";
import { cn } from "@/lib/utils";
import { ThemeEditorPreviewProps } from "@/types/theme";
import { Inspect, Maximize, Minimize, MoreVertical } from "lucide-react";
import { useQueryState } from "nuqs";
import { lazy, type ComponentType, type LazyExoticComponent } from "react";
import InspectorOverlay from "./inspector-overlay";
import ColorPreview from "./theme-preview/color-preview";
import ExamplesPreviewContainer from "./theme-preview/examples-preview-container";
import TabsTriggerPill from "./theme-preview/tabs-trigger-pill";
import type { SceneId } from "@/components/examples/scenes.generated";

/**
 * 场景加载器：`Record<SceneId, …>` 让 tsc 强制每个清单 id 都有对应组件。
 * 清单本身在 data/scenes.json，改名或新增场景时这里必须同步，否则编译失败。
 */
export const SCENE_LOADERS: Record<SceneId, LazyExoticComponent<ComponentType>> = {
  cards: lazy(() => import("@/components/examples/cards")),
  dashboard: lazy(() => import("@/components/examples/dashboard")),
  application: lazy(() => import("@/components/examples/application")),
  marketing: lazy(() => import("@/components/examples/marketing")),
  mail: lazy(() => import("@/components/examples/mail")),
  typography: lazy(() => import("@/components/examples/typography/typography-demo")),
};

/** 调色板与自定义 iframe 预览不是静态示例场景，不参与契约清单。 */
export const NON_SCENE_TABS = ["colors", "custom"] as const;

const DemoCards = SCENE_LOADERS.cards;
const DemoApplication = SCENE_LOADERS.application;
const DemoMarketing = SCENE_LOADERS.marketing;
const DemoMail = SCENE_LOADERS.mail;
const DemoDashboard = SCENE_LOADERS.dashboard;
const TypographyDemo = SCENE_LOADERS.typography;
const CustomDemo = lazy(() => import("@/components/examples/custom"));

const V0Logo = ({ className }: { className?: string }) => (
  <svg viewBox="0 0 40 20" fill="none" xmlns="http://www.w3.org/2000/svg" className={className}>
    <path
      d="M23.3919 0H32.9188C36.7819 0 39.9136 3.13165 39.9136 6.99475V16.0805H36.0006V6.99475C36.0006 6.90167 35.9969 6.80925 35.9898 6.71766L26.4628 16.079C26.4949 16.08 26.5272 16.0805 26.5595 16.0805H36.0006V19.7762H26.5595C22.6964 19.7762 19.4788 16.6139 19.4788 12.7508V3.68923H23.3919V12.7508C23.3919 12.9253 23.4054 13.0977 23.4316 13.2668L33.1682 3.6995C33.0861 3.6927 33.003 3.68923 32.9188 3.68923H23.3919V0Z"
      fill="currentColor"
    />
    <path
      d="M13.7688 19.0956L0 3.68759H5.53933L13.6231 12.7337V3.68759H17.7535V17.5746C17.7535 19.6705 15.1654 20.6584 13.7688 19.0956Z"
      fill="currentColor"
    />
  </svg>
);

const ThemePreviewPanel = ({
  styles,
  currentMode,
  themeId,
  themeName,
}: ThemeEditorPreviewProps & { themeId?: string; themeName?: string }) => {
  const { isFullscreen, toggleFullscreen } = useFullscreen();
  const [activeTab, setActiveTab] = useQueryState("p", {
    defaultValue: "cards",
  });
  const { handleOpenInV0 } = useDialogActions();

  const {
    rootRef,
    inspector,
    inspectorEnabled,
    handleMouseMove,
    handleMouseLeave,
    toggleInspector,
  } = useThemeInspector();

  if (!styles || !styles[currentMode]) {
    return null;
  }

  const handleTabChange = (value: string) => {
    void setActiveTab(value);
  };

  return (
    <>
      <div
        className={cn(
          "flex min-h-0 flex-1 flex-col",
          isFullscreen && "bg-background fixed inset-0 z-50"
        )}
      >
        <Tabs
          value={activeTab}
          onValueChange={setActiveTab}
          className="flex flex-1 flex-col overflow-hidden"
        >
          <HorizontalScrollArea className="mt-2 mb-1 flex w-full items-center justify-between px-4">
            <TabsList className="bg-background text-muted-foreground inline-flex w-fit items-center justify-center rounded-full px-0">
              <TabsTriggerPill value="custom">自定义</TabsTriggerPill>
              <TabsTriggerPill value="cards">卡片</TabsTriggerPill>

              <TabsTriggerPill value="dashboard" className="hidden md:inline-flex">
                仪表盘
              </TabsTriggerPill>
              <TabsTriggerPill value="application" className="hidden md:inline-flex">
                应用
              </TabsTriggerPill>
              <TabsTriggerPill value="marketing">营销</TabsTriggerPill>

            </TabsList>

            <DropdownMenu>
              <DropdownMenuTrigger asChild>
                <TooltipWrapper label="更多预览" asChild>
                  <Button variant="ghost" size="icon">
                    <MoreVertical />
                  </Button>
                </TooltipWrapper>
              </DropdownMenuTrigger>
              <DropdownMenuContent align="end">
                <DropdownMenuItem onClick={() => handleTabChange("mail")}>邮件</DropdownMenuItem>
                <DropdownMenuItem onClick={() => handleTabChange("typography")}>
                  排版
                </DropdownMenuItem>
                <DropdownMenuItem onClick={() => handleTabChange("colors")}>
                  调色板
                </DropdownMenuItem>
              </DropdownMenuContent>
            </DropdownMenu>

            <div className="flex items-center gap-0.5">
              <TooltipWrapper label="在 v0 中打开主题" asChild>
                <Button
                  variant="ghost"
                  onClick={() => handleOpenInV0(themeId, themeName)}
                  className="group px-2.5"
                >
                  <span className="flex items-center justify-center gap-1 transition-all group-hover:scale-110">
                    在  <V0Logo className="mb-0.5 !size-5" />
                  </span>
                </Button>
              </TooltipWrapper>
              {isFullscreen && (
                <ThemeToggle
                  variant="ghost"
                  size="icon"
                  className="group size-8 hover:[&>svg]:scale-120 hover:[&>svg]:transition-all"
                />
              )}
              {/* Inspector toggle button */}
              <TooltipWrapper label="切换检查器" asChild>
                <Button
                  variant="ghost"
                  size="sm"
                  onClick={toggleInspector}
                  className={cn(
                    "group size-8",
                    inspectorEnabled && "bg-accent text-accent-foreground w-auto"
                  )}
                >
                  <Inspect className="transition-all group-hover:scale-120" />
                  {inspectorEnabled && <span className="text-xs tracking-wide uppercase">on</span>}
                </Button>
              </TooltipWrapper>
              <TooltipWrapper
                label={isFullscreen ? "退出全屏" : "全屏"}
                className="hidden md:inline-flex"
                asChild
              >
                <Button
                  variant="ghost"
                  size="icon"
                  onClick={toggleFullscreen}
                  className="group size-8"
                >
                  {isFullscreen ? (
                    <Minimize className="transition-all group-hover:scale-120" />
                  ) : (
                    <Maximize className="transition-all group-hover:scale-120" />
                  )}
                </Button>
              </TooltipWrapper>
            </div>
          </HorizontalScrollArea>

          <section
            className={cn(
              "relative size-full overflow-hidden",
              activeTab === "cards" ? "pb-4" : "p-4 pt-1"
            )}
          >
            <div
              className={cn(
                "relative isolate size-full overflow-hidden",
                activeTab !== "cards" && "rounded-lg"
              )}
              ref={rootRef}
              onMouseMove={handleMouseMove}
              onMouseLeave={handleMouseLeave}
            >
              <TabsContent value="cards" className="m-0 size-full">
                <ExamplesPreviewContainer className="size-full">
                  <ScrollArea className="size-full">
                    <DemoCards />
                  </ScrollArea>
                </ExamplesPreviewContainer>
              </TabsContent>

              <TabsContent value="custom" className="@container m-0 size-full">
                <ExamplesPreviewContainer className="size-full">
                  <CustomDemo />
                </ExamplesPreviewContainer>
              </TabsContent>

              <TabsContent value="dashboard" className="@container m-0 size-full">
                <ExamplesPreviewContainer className="size-full">
                  <ScrollArea className="size-full">
                    <div className="size-full min-w-[1400px]">
                      <DemoDashboard />
                    </div>
                    <ScrollBar orientation="horizontal" />
                  </ScrollArea>
                </ExamplesPreviewContainer>
              </TabsContent>

              <TabsContent value="application" className="@container m-0 size-full">
                <ExamplesPreviewContainer className="size-full">
                  <ScrollArea className="size-full">
                    <DemoApplication />
                  </ScrollArea>
                </ExamplesPreviewContainer>
              </TabsContent>

              <TabsContent value="marketing" className="@container m-0 size-full">
                <ExamplesPreviewContainer className="size-full">
                  <ScrollArea className="size-full [&_[data-slot=scroll-area-scrollbar]]:z-[60]">
                    <DemoMarketing />
                  </ScrollArea>
                </ExamplesPreviewContainer>
              </TabsContent>

              <TabsContent value="mail" className="@container m-0 size-full">
                <ExamplesPreviewContainer className="size-full">
                  <ScrollArea className="size-full">
                    <div className="size-full min-w-[1300px] rounded-lg border">
                      <DemoMail />
                    </div>
                    <ScrollBar orientation="horizontal" />
                  </ScrollArea>
                </ExamplesPreviewContainer>
              </TabsContent>

              <TabsContent value="typography" className="m-0 size-full">
                <ExamplesPreviewContainer className="size-full">
                  <ScrollArea className="size-full">
                    <TypographyDemo />
                  </ScrollArea>
                </ExamplesPreviewContainer>
              </TabsContent>

              <TabsContent value="colors" className="m-0 size-full">
                <ScrollArea className="size-full">
                  <div className="p-4">
                    <ColorPreview styles={styles} currentMode={currentMode} />
                  </div>
                </ScrollArea>
              </TabsContent>
            </div>
          </section>
        </Tabs>
      </div>

      <InspectorOverlay inspector={inspector} enabled={inspectorEnabled} rootRef={rootRef} />
    </>
  );
};

export default ThemePreviewPanel;
