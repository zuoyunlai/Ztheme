"use client";

import { ResizableHandle, ResizablePanel, ResizablePanelGroup } from "@/components/ui/resizable";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { DialogActionsProvider } from "@/hooks/use-dialog-actions";
import { useIsMobile } from "@/hooks/use-media-query";
import { applyBrandAwareChange, composeBrandStyles } from "@/utils/brand-compose";
import { applyGeneratedTheme } from "@/hooks/use-apply-generated-theme";
import { shouldApplyInitialTheme, toMillis } from "@/utils/initial-theme-apply";
import { useBrandStore } from "@/store/brand-store";
import { useEditorStore } from "@/store/editor-store";
import { useThemePresetFromUrl } from "@/hooks/use-theme-preset-from-url";
import { Theme, ThemeStyles } from "@/types/theme";
import { Sliders } from "lucide-react";
import React, { use, useEffect } from "react";
import { ActionBar } from "./action-bar/action-bar";
import { EditorFunnelBeacon } from "./editor-funnel-beacon";
import ThemeControlPanel from "./theme-control-panel";
import ThemePreviewPanel from "./theme-preview-panel";

interface EditorProps {
  themePromise: Promise<Theme | null>;
  /** 从审计页深链进来的目标令牌（?highlight=），用于展开并高亮对应控件 */
  highlight?: string | null;
}

const isThemeStyles = (styles: unknown): styles is ThemeStyles => {
  return (
    !!styles &&
    typeof styles === "object" &&
    styles !== null &&
    "light" in styles &&
    "dark" in styles
  );
};

const Editor: React.FC<EditorProps> = ({ themePromise, highlight = null }) => {
  const themeState = useEditorStore((state) => state.themeState);
  const setThemeState = useEditorStore((state) => state.setThemeState);
  const isMobile = useIsMobile();
  const activeBrand = useBrandStore((state) => state.activeBrand);

  // ?theme=<preset|savedId> 只在编辑器生效；放在根 ThemeProvider 会让全站都依赖 searchParams
  useThemePresetFromUrl();

  const initialTheme = themePromise ? use(themePromise) : null;
  // 记住上次灌入的主题与它的服务端 updatedAt，用来判断「服务端是不是变新了」
  const appliedThemeRef = React.useRef<{ id: string; updatedAt: number | null } | null>(null);

  const styles = themeState.styles;
  // 品牌只覆盖颜色：面板与预览看到的是「默认集 + 当前品牌颜色」的合成视图
  const viewStyles = React.useMemo(
    () => composeBrandStyles(styles, activeBrand),
    [styles, activeBrand]
  );

  // 面板回传的是合成视图，这里把颜色键拆进品牌、其余键写回默认集
  const handleStyleChange = React.useCallback(
    (newStyles: ThemeStyles) => {
      const prev = useEditorStore.getState().themeState;
      setThemeState({
        ...prev,
        styles: applyBrandAwareChange(
          prev.styles,
          composeBrandStyles(prev.styles, activeBrand),
          newStyles,
          activeBrand
        ),
      });
    },
    [activeBrand, setThemeState]
  );

  // 灌入时机：换主题必灌；同一主题只在服务端 updatedAt 变新、且本地没有未保存改动时才灌。
  // 以前是「同一主题只灌一次」，于是别处改过的主题在这台机器上要等用户换预设才更新（陈旧颜色）。
  // 无条件每次重渲染都灌则会冲掉用户未保存的编辑，所以按时间戳 + 脏标记双向把守。
  useEffect(() => {
    if (!initialTheme || !isThemeStyles(initialTheme.styles)) return;
    const applied = appliedThemeRef.current;
    const incomingUpdatedAt = toMillis((initialTheme as { updatedAt?: unknown }).updatedAt);
    const shouldApply = shouldApplyInitialTheme({
      appliedThemeId: applied?.id ?? null,
      appliedUpdatedAt: applied?.updatedAt ?? null,
      incomingThemeId: initialTheme.id,
      incomingUpdatedAt,
      hasUnsavedChanges: useEditorStore.getState().hasUnsavedChanges(),
    });
    if (!shouldApply) return;
    appliedThemeRef.current = { id: initialTheme.id, updatedAt: incomingUpdatedAt };
    const prev = useEditorStore.getState().themeState;
    // 同一个预设刷新时保住用户没保存的品牌集：预设本身不带 brands，直接覆盖会静默丢
    const keepBrands = prev.preset === initialTheme.id ? prev.styles.brands : undefined;
    setThemeState({
      ...prev,
      styles: keepBrands ? { ...initialTheme.styles, brands: keepBrands } : initialTheme.styles,
      preset: initialTheme.id,
    });
  }, [initialTheme, setThemeState]);

  // 开发期测试钩子：AI 生成路径的「丢弃非法色 → 弹提示」分支很难被真实模型触发，
  // 这里给浏览器留一个手动入口，生产构建里整段不生效。
  useEffect(() => {
    if (process.env.NODE_ENV === "production") return;
    (window as unknown as Record<string, unknown>).__zthemeSimulateDropped = () =>
      applyGeneratedTheme({ light: { primary: "zzz" }, dark: {} } as never);
  }, []);

  // 品牌切换落到 <html data-brand>：与生成代码里的 [data-brand] 选择器保持一致
  useEffect(() => {
    const root = document.documentElement;
    if (activeBrand) root.dataset.brand = activeBrand;
    else delete root.dataset.brand;
    return () => {
      delete root.dataset.brand;
    };
  }, [activeBrand]);

  if (initialTheme && !isThemeStyles(initialTheme.styles)) {
    return (
      <div className="text-destructive flex h-full items-center justify-center">
        获取到的主题数据无效。
      </div>
    );
  }


  // Mobile layout
  if (isMobile) {
    return (
      <DialogActionsProvider>
        <h1 className="sr-only">主题编辑器</h1>
      <div className="relative isolate flex flex-1 overflow-hidden">
          <div className="size-full flex-1 overflow-hidden">
            <Tabs defaultValue="controls" className="h-full">
              <TabsList className="w-full rounded-none">
                <TabsTrigger value="controls" className="flex-1">
                  <Sliders className="mr-2 h-4 w-4" />
                  控件
                </TabsTrigger>
                <TabsTrigger value="preview" className="flex-1">
                  预览
                </TabsTrigger>
              </TabsList>
              <TabsContent value="controls" className="mt-0 h-[calc(100%-2.5rem)]">
                <div className="flex h-full flex-col">
                  <ThemeControlPanel
                    highlight={highlight}
                    styles={viewStyles}
                    onChange={handleStyleChange}
                    currentMode={themeState.currentMode}
                  />
                </div>
              </TabsContent>
              <TabsContent value="preview" className="mt-0 h-[calc(100%-2.5rem)]">
                <div className="flex h-full flex-col">
                  <ActionBar />
                  <ThemePreviewPanel styles={viewStyles} currentMode={themeState.currentMode} />
                </div>
              </TabsContent>
            </Tabs>
          </div>
        </div>
      </DialogActionsProvider>
    );
  }

  // Desktop layout
  return (
    <DialogActionsProvider>
      <EditorFunnelBeacon />
      <div className="relative isolate flex flex-1 overflow-hidden">
        <div className="size-full">
          <ResizablePanelGroup orientation="horizontal" className="isolate">
            <ResizablePanel
              defaultSize="30%"
              minSize="20%"
              maxSize="40%"
              className="z-1"
            >
              <div className="relative isolate flex h-full flex-1 flex-col overflow-hidden">
                <ThemeControlPanel
                  styles={viewStyles}
                  onChange={handleStyleChange}
                  currentMode={themeState.currentMode}
                />
              </div>
            </ResizablePanel>
            {/* 分隔条由 react-resizable-panels 自己管理 role/aria，它不写 aria-valuenow，
                我们补的值会被库覆盖（实测 props 与 setAttribute 都留不住）。
                这里只给可访问名，语义值缺口记在设计文档的残留清单里。 */}
            <ResizableHandle aria-label="拖拽调整左侧编辑面板宽度" />
            <ResizablePanel defaultSize="70%">
              <div className="flex h-full flex-col">
                <div className="flex min-h-0 flex-1 flex-col">
                  <ActionBar />
                  <ThemePreviewPanel styles={viewStyles} currentMode={themeState.currentMode} />
                </div>
              </div>
            </ResizablePanel>
          </ResizablePanelGroup>
        </div>
      </div>
    </DialogActionsProvider>
  );
};

export default Editor;
