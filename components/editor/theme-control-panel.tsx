"use client";

import { AlertCircle, Sparkle } from "lucide-react";
import React from "react";

import { ChatInterface } from "@/components/editor/ai/chat-interface";
import { ColorsTabContent } from "@/components/editor/colors-tab-content";
import ControlSection from "@/components/editor/control-section";
import { FontPicker } from "@/components/editor/font-picker";
import HslAdjustmentControls from "@/components/editor/hsl-adjustment-controls";
import ShadowControl from "@/components/editor/shadow-control";
import { SliderWithInput } from "@/components/editor/slider-with-input";
import ThemePresetSelect from "@/components/editor/theme-preset-select";
import TabsTriggerPill from "@/components/editor/theme-preview/tabs-trigger-pill";
import { HorizontalScrollArea } from "@/components/horizontal-scroll-area";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import { ScrollArea } from "@/components/ui/scroll-area";
import { Tabs, TabsContent, TabsList } from "@/components/ui/tabs";
import { COMMON_STYLES, defaultThemeState } from "@/config/theme";
import { BrandBar } from "./brand-bar";
import { useAIThemeGenerationCore } from "@/hooks/use-ai-theme-generation-core";
import { useControlsTabFromUrl, type ControlTab } from "@/hooks/use-controls-tab-from-url";
import { useEditorStore } from "@/store/editor-store";
import { type FontInfo } from "@/types/fonts";
import { ThemeStyles, ThemeStyleProps } from "@/types/theme";
import { buildFontFamily } from "@/utils/fonts";
import { getAppliedThemeFont } from "@/utils/theme-fonts";

interface ThemeControlPanelProps {
  styles: ThemeStyles;
  currentMode: "light" | "dark";
  onChange: (styles: ThemeStyles) => void;
  /** 审计页深链：要高亮的令牌 */
  highlight?: string | null;
}

const ThemeControlPanel = ({ styles, currentMode, onChange, highlight = null }: ThemeControlPanelProps) => {
  const themeState = useEditorStore((state) => state.themeState);
  const { tab, handleSetTab } = useControlsTabFromUrl();
  const { isGeneratingTheme } = useAIThemeGenerationCore();

  const currentStyles = React.useMemo(
    () => ({
      ...defaultThemeState.styles[currentMode],
      ...styles?.[currentMode],
    }),
    [currentMode, styles]
  );

  const updateStyle = React.useCallback(
    <K extends keyof typeof currentStyles>(key: K, value: (typeof currentStyles)[K]) => {
      // apply common styles to both light and dark modes
      if (COMMON_STYLES.includes(key)) {
        onChange({
          ...styles,
          light: { ...styles.light, [key]: value },
          dark: { ...styles.dark, [key]: value },
        });
        return;
      }

      onChange({
        ...styles,
        [currentMode]: {
          ...currentStyles,
          [key]: value,
        },
      });
    },
    [onChange, styles, currentMode, currentStyles]
  );

  const updateStyles = React.useCallback(
    (updates: Partial<ThemeStyleProps>) => {
      onChange({
        ...styles,
        [currentMode]: {
          ...currentStyles,
          ...updates,
        },
      });
    },
    [onChange, styles, currentMode, currentStyles]
  );

  // Ensure we have valid styles for the current mode
  if (!currentStyles) {
    return null; // Or some fallback UI
  }

  const radius = parseFloat(currentStyles.radius.replace("rem", ""));
  const borderWidth = parseFloat(currentStyles["border-width"]?.replace("px", "") ?? "1");

  return (
    <>
      <div className="border-b-[length:var(--border-width)]">
        <ThemePresetSelect className="h-14 rounded-none" disabled={isGeneratingTheme} />
      </div>
      <BrandBar />
      <div className="flex min-h-0 flex-1 flex-col space-y-4">
        <Tabs
          value={tab}
          onValueChange={(v) => handleSetTab(v as ControlTab)}
          className="flex min-h-0 w-full flex-1 flex-col"
        >
          <HorizontalScrollArea className="mt-2 mb-1 px-4">
            <TabsList className="bg-background text-muted-foreground inline-flex w-fit items-center justify-center rounded-[var(--radius-cta)] px-0">
              <TabsTriggerPill value="colors">颜色</TabsTriggerPill>
              <TabsTriggerPill value="typography">排版</TabsTriggerPill>
              <TabsTriggerPill value="other">其他</TabsTriggerPill>
              <TabsTriggerPill
                value="ai"
                className="data-[state=active]:[--effect:var(--secondary-foreground)] data-[state=active]:[--foreground:var(--muted-foreground)] data-[state=active]:[--muted-foreground:var(--effect)]"
              >
                <Sparkle className="mr-1 size-3.5 text-current" />
                <span className="animate-text via-foreground from-muted-foreground to-muted-foreground flex items-center gap-1 bg-gradient-to-r from-50% via-60% to-100% bg-[200%_auto] bg-clip-text text-sm text-transparent">
                  生成
                </span>
              </TabsTriggerPill>
            </TabsList>
          </HorizontalScrollArea>

          <TabsContent value="colors" className="mt-1 size-full overflow-hidden">
            <ColorsTabContent
              currentStyles={currentStyles}
              updateStyle={updateStyle}
              updateStyles={updateStyles}
              highlight={highlight}
            />
          </TabsContent>

          <TabsContent value="typography" className="mt-1 size-full overflow-hidden">
            <ScrollArea className="h-full px-4">
              <div className="text-muted-foreground mb-2 flex items-center gap-2 text-[11px]">
                <AlertCircle className="size-3.5 shrink-0" />
                <p>
                  自定义字体需要嵌入。
                  <a
                    href="https://tailwindcss.com/docs/font-family"
                    target="_blank"
                    className="text-foreground/70 hover:text-foreground underline underline-offset-2 transition-colors"
                  >
                    了解更多
                  </a>
                </p>
              </div>

              <ControlSection title="字体族" expanded>
                <div className="space-y-1.5">
                  <div className="flex items-start justify-between gap-2">
                    <p className="text-muted-foreground pt-1 text-[11px] leading-tight">
                      三个槽互相独立：标题/正文用的槽不同，只改一个不会全页变
                    </p>
                    <Button
                      type="button"
                      variant="outline"
                      size="sm"
                      className="h-6 shrink-0 px-2 text-[11px]"
                      onClick={() => {
                        const sans = getAppliedThemeFont(themeState, "font-sans");
                        if (!sans) return;
                        // 一次写入三个键、并且亮暗两套都写：
                        // 连续两次 updateStyle 会各拿同一份旧 styles，后一次覆盖前一次（实测只有 mono 生效）
                        onChange({
                          ...styles,
                          light: { ...styles.light, "font-sans": sans, "font-serif": sans, "font-mono": sans },
                          dark: { ...styles.dark, "font-sans": sans, "font-serif": sans, "font-mono": sans },
                        });
                      }}
                    >
                      三处统一
                    </Button>
                  </div>
                  <div className="flex items-center gap-2">
                    <Label htmlFor="font-sans" className="text-muted-foreground w-16 shrink-0 text-[11px] font-medium">
                      无衬线
                    </Label>
                    <div className="min-w-0 flex-1">
                      <FontPicker
                        value={getAppliedThemeFont(themeState, "font-sans") || undefined}
                        category="sans-serif"
                        placeholder="无衬线字体…"
                        onSelect={(font: FontInfo) => {
                          const fontFamily = buildFontFamily(font.family, font.category);
                          updateStyle("font-sans", fontFamily);
                        }}
                      />
                    </div>
                  </div>

                  <div className="flex items-center gap-2">
                    <Label htmlFor="font-serif" className="text-muted-foreground w-16 shrink-0 text-[11px] font-medium">
                      衬线
                    </Label>
                    <div className="min-w-0 flex-1">
                      <FontPicker
                        value={getAppliedThemeFont(themeState, "font-serif") || undefined}
                        category="serif"
                        placeholder="衬线字体…"
                        onSelect={(font: FontInfo) => {
                          const fontFamily = buildFontFamily(font.family, font.category);
                          updateStyle("font-serif", fontFamily);
                        }}
                      />
                    </div>
                  </div>

                  <div className="flex items-center gap-2">
                    <Label htmlFor="font-mono" className="text-muted-foreground w-16 shrink-0 text-[11px] font-medium">
                      等宽
                    </Label>
                    <div className="min-w-0 flex-1">
                      <FontPicker
                        value={getAppliedThemeFont(themeState, "font-mono") || undefined}
                        category="monospace"
                        placeholder="等宽字体…"
                        onSelect={(font: FontInfo) => {
                          const fontFamily = buildFontFamily(font.family, font.category);
                          updateStyle("font-mono", fontFamily);
                        }}
                      />
                    </div>
                  </div>
                </div>
              </ControlSection>

              <ControlSection title="字间距" expanded>
                <SliderWithInput
                  value={parseFloat(currentStyles["letter-spacing"]?.replace("em", ""))}
                  onChange={(value) => updateStyle("letter-spacing", `${value}em`)}
                  min={-0.5}
                  max={0.5}
                  step={0.025}
                  unit="em"
                  label="字距"
                />
              </ControlSection>
            </ScrollArea>
          </TabsContent>

          <TabsContent value="other" className="mt-1 size-full overflow-hidden">
            <ScrollArea className="h-full px-4">
              <ControlSection title="HSL 调整" expanded>
                <HslAdjustmentControls />
              </ControlSection>

              <ControlSection title="圆角" expanded>
                <SliderWithInput
                  value={radius}
                  onChange={(value) => updateStyle("radius", `${value}rem`)}
                  min={0}
                  max={5}
                  step={0.025}
                  unit="rem"
                  label="圆角"
                />
              </ControlSection>

              <ControlSection title="边框" expanded>
                <SliderWithInput
                  value={Number.isFinite(borderWidth) ? borderWidth : 1}
                  onChange={(value) => updateStyle("border-width", `${value}px`)}
                  min={0}
                  max={4}
                  step={0.25}
                  unit="px"
                  label="粗细"
                />
              </ControlSection>

              <ControlSection title="间距">
                <SliderWithInput
                  value={parseFloat(currentStyles?.spacing?.replace("rem", "") || "0")}
                  onChange={(value) => updateStyle("spacing", `${value}rem`)}
                  min={0.15}
                  max={0.35}
                  step={0.01}
                  unit="rem"
                  label="间距"
                />
              </ControlSection>

              <ControlSection title="阴影">
                <ShadowControl
                  shadowColor={currentStyles["shadow-color"]}
                  shadowOpacity={parseFloat(currentStyles["shadow-opacity"])}
                  shadowBlur={parseFloat(currentStyles["shadow-blur"]?.replace("px", ""))}
                  shadowSpread={parseFloat(currentStyles["shadow-spread"]?.replace("px", ""))}
                  shadowOffsetX={parseFloat(currentStyles["shadow-offset-x"]?.replace("px", ""))}
                  shadowOffsetY={parseFloat(currentStyles["shadow-offset-y"]?.replace("px", ""))}
                  onChange={(key, value) => {
                    if (key === "shadow-color") {
                      updateStyle(key, value as string);
                    } else if (key === "shadow-opacity") {
                      updateStyle(key, value.toString());
                    } else {
                      updateStyle(key as keyof ThemeStyleProps, `${value}px`);
                    }
                  }}
                />
              </ControlSection>
            </ScrollArea>
          </TabsContent>

          <TabsContent value="ai" className="mt-1 size-full overflow-hidden">
            <ChatInterface />
          </TabsContent>
        </Tabs>
      </div>
    </>
  );
};

export default ThemeControlPanel;
