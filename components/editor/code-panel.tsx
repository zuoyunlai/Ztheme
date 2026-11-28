import { useMemo, useState } from "react";
import { Button } from "@/components/ui/button";
import { Copy, Check, Heart, FileDown } from "lucide-react";
import { ThemeEditorState } from "@/types/editor";
import { ScrollArea, ScrollBar } from "../ui/scroll-area";
import { CodeBlock } from "@/components/ai-elements/code-block";
import {
  Tabs,
  TabsList,
  TabsTrigger,
  TabsContent,
  TabsIndicator,
} from "@/components/ui/base-ui-tabs";
import {
  Select,
  SelectContent,
  SelectTrigger,
  SelectValue,
  SelectItem,
} from "@/components/ui/select";
import { usePostHog } from "posthog-js/react";
import { useBrandStore } from "@/store/brand-store";
import { useEditorStore } from "@/store/editor-store";
import { usePreferencesStore } from "@/store/preferences-store";
import {
  generateThemeCode,
  generateTailwindConfigCode,
  generateLayoutCode,
} from "@/utils/theme-style-generator";
import { useThemePresetStore } from "@/store/theme-preset-store";
import { useDialogActions } from "@/hooks/use-dialog-actions";
import { ColorFormat } from "@/types";
import { themeToDtcg } from "@/utils/dtcg-export";
import { composeBrandStyles } from "@/utils/brand-compose";
import { themeToAndroidColors, themeToIosColors } from "@/utils/platform-export";
import { buildThemeCardMarkdown, downloadTextFile, themeCardFilename } from "@/utils/theme-card-download";

interface CodePanelProps {
  themeEditorState: ThemeEditorState;
  themeId?: string;
}

const CodePanel: React.FC<CodePanelProps> = ({ themeEditorState, themeId }) => {
  const [registryCopied, setRegistryCopied] = useState(false);
  const [copied, setCopied] = useState(false);
  const [activeTab, setActiveTab] = useState<string>("index.css");
  const posthog = usePostHog();
  const { handleSaveClick } = useDialogActions();

  const preset = useEditorStore((state) => state.themeState.preset);
  const activeBrand = useBrandStore((state) => state.activeBrand);
  const colorFormat = usePreferencesStore((state) => state.colorFormat);
  const tailwindVersion = usePreferencesStore((state) => state.tailwindVersion);
  const packageManager = usePreferencesStore((state) => state.packageManager);
  const setColorFormat = usePreferencesStore((state) => state.setColorFormat);
  const setTailwindVersion = usePreferencesStore((state) => state.setTailwindVersion);
  const setPackageManager = usePreferencesStore((state) => state.setPackageManager);
  const hasUnsavedChanges = useEditorStore((state) => state.hasUnsavedChanges);

  const isSavedPreset = useThemePresetStore(
    (state) => preset && state.getPreset(preset)?.source === "SAVED"
  );
  const presetLabel = useThemePresetStore((state) => (preset ? state.getPreset(preset)?.label : undefined));
  const getAvailableColorFormats = usePreferencesStore((state) => state.getAvailableColorFormats);

  // 品牌编辑时导出跟随「正在编辑的那一套」（所见即所得）
  const composedState = {
    ...themeEditorState,
    styles: composeBrandStyles(themeEditorState.styles, activeBrand),
  };

  const code = generateThemeCode(composedState, colorFormat, tailwindVersion);
  const configCode = generateTailwindConfigCode(composedState, colorFormat, tailwindVersion);
  const layoutCode = generateLayoutCode(composedState);
  // DTCG 导出：给设计工具/ Figma Tokens / Style Dictionary 消费的那一份
  const dtcgCode = JSON.stringify(
    themeToDtcg({
      name: preset ?? "custom",
      light: composedState.styles.light,
      dark: composedState.styles.dark,
      brands: composedState.styles.brands,
    }),
    null,
    2
  );

  // 平台落地代码：同一份 styles 转成 SwiftUI / Android XML（颜色统一转 hex）
  const platformInput = {
    name: preset ?? "custom",
    light: composedState.styles.light,
    dark: composedState.styles.dark,
  };
  const iosCode = themeToIosColors(platformInput);
  const androidCode = themeToAndroidColors(platformInput, "light");
  const androidNightCode = themeToAndroidColors(platformInput, "dark");

  const activeCode =
    activeTab === "index.css"
      ? code
      : activeTab === "layout.tsx"
        ? layoutCode
        : activeTab === "tokens.json"
          ? dtcgCode
          : activeTab === "ios"
            ? iosCode
            : activeTab === "android"
              ? androidCode
              : activeTab === "android-night"
                ? androidNightCode
                : configCode;

  const getRegistryCommand = (id: string, isSaved: boolean) => {
    const url = isSaved
      ? `${window.location.origin}/r/themes/${id}`
      : `${window.location.origin}/r/themes/${id}.json`;
    switch (packageManager) {
      case "pnpm":
        return `pnpm dlx shadcn@latest add ${url}`;
      case "npm":
        return `npx shadcn@latest add ${url}`;
      case "yarn":
        return `yarn dlx shadcn@latest add ${url}`;
      case "bun":
        return `bunx shadcn@latest add ${url}`;
    }
  };

  const registryId = themeId ?? preset;
  const isRegistrySaved = !!themeId || !!isSavedPreset;

  const copyRegistryCommand = async () => {
    try {
      await navigator.clipboard.writeText(getRegistryCommand(registryId ?? "default", isRegistrySaved));
      setRegistryCopied(true);
      setTimeout(() => setRegistryCopied(false), 2000);
      captureCopyEvent("COPY_REGISTRY_COMMAND");
    } catch (err) {
      console.error("复制失败：", err);
    }
  };

  const captureCopyEvent = (event: string) => {
    posthog.capture(event, {
      editorType: "theme",
      preset,
      colorFormat,
      tailwindVersion,
    });
  };

  const copyToClipboard = async (text: string) => {
    try {
      await navigator.clipboard.writeText(text);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
      captureCopyEvent("COPY_CODE");
    } catch (err) {
      console.error("复制失败：", err);
    }
  };

  const showRegistryCommand = useMemo(() => {
    if (themeId) return true;
    return preset && preset !== "default" && !hasUnsavedChanges();
  }, [themeId, preset, hasUnsavedChanges]);

  const PackageManagerHeader = ({ actionButton }: { actionButton: React.ReactNode }) => (
    <div className="flex border-b">
      {(["pnpm", "npm", "yarn", "bun"] as const).map((pm) => (
        <button
          key={pm}
          onClick={() => setPackageManager(pm)}
          className={`px-3 py-1.5 text-sm font-medium ${
            packageManager === pm
              ? "bg-muted text-foreground"
              : "text-muted-foreground hover:text-foreground"
          }`}
        >
          {pm}
        </button>
      ))}
      {actionButton}
    </div>
  );

  return (
    <div className="flex h-full flex-col">
      <div className="mb-4 flex-none">
        <div className="flex items-center justify-between gap-2">
          <h2 className="text-lg font-semibold">主题代码</h2>
          <Button
            variant="ghost"
            size="sm"
            className="h-8 gap-1"
            aria-label="下载主题规格卡（Markdown）"
            onClick={() => {
              const slug = preset ?? "custom";
              const markdown = buildThemeCardMarkdown({
                slug,
                label: presetLabel ?? slug,
                styles: composedState.styles,
              });
              // 规格卡 = 定位 + 令牌 + 两级约束 + 用法；给 agent 的落点是这一份，不是一堆 CSS 变量
              downloadTextFile(themeCardFilename(slug), markdown);
              try {
                posthog?.capture("THEME_CARD_DOWNLOADED", { preset: slug });
              } catch {
                // PostHog 未初始化时静默
              }
            }}
          >
            <FileDown className="size-4" />
            <span className="sr-only sm:not-sr-only">规格卡</span>
          </Button>
        </div>
        <div className="mt-4 overflow-hidden rounded-md border">
          <PackageManagerHeader
            actionButton={
              showRegistryCommand ? (
                <Button
                  variant="ghost"
                  size="sm"
                  onClick={copyRegistryCommand}
                  className="ml-auto h-8"
                  aria-label={registryCopied ? "已复制到剪贴板" : "复制到剪贴板"}
                >
                  {registryCopied ? <Check className="size-4" /> : <Copy className="size-4" />}
                </Button>
              ) : (
                <Button
                  variant="ghost"
                  size="sm"
                  onClick={() => handleSaveClick()}
                  className="ml-auto h-8 gap-1"
                  aria-label="保存主题"
                >
                  <Heart className="size-4" />
                  <span className="sr-only sm:not-sr-only">保存</span>
                </Button>
              )
            }
          />
          <div className="bg-muted/50 flex items-center justify-between p-2">
            {showRegistryCommand ? (
              <ScrollArea className="w-full">
                <div className="overflow-y-hidden pb-2 whitespace-nowrap">
                  <code className="font-mono text-sm">{getRegistryCommand(registryId as string, isRegistrySaved)}</code>
                </div>
                <ScrollBar orientation="horizontal" />
              </ScrollArea>
            ) : (
              <div className="text-muted-foreground text-sm">
                保存主题后可获得 registry 命令
              </div>
            )}
          </div>
        </div>
      </div>
      <div className="mb-4 flex items-center gap-2">
        <Select
          value={tailwindVersion}
          onValueChange={(value: "3" | "4") => {
            setTailwindVersion(value);
            if (value === "4" && colorFormat === "hsl") {
              setColorFormat("oklch");
            }
            if (activeTab === "tailwind.config.ts") {
              setActiveTab("index.css");
            }
          }}
        >
          <SelectTrigger className="bg-muted/50 w-fit gap-1 border-none outline-hidden focus:border-none focus:ring-transparent">
            <SelectValue className="focus:ring-transparent" />
          </SelectTrigger>
          <SelectContent className="z-99999">
            <SelectItem value="3">Tailwind v3</SelectItem>
            <SelectItem value="4">Tailwind v4</SelectItem>
          </SelectContent>
        </Select>
        <Select value={colorFormat} onValueChange={(value: ColorFormat) => setColorFormat(value)}>
          <SelectTrigger className="bg-muted/50 w-fit gap-1 border-none outline-hidden focus:border-none focus:ring-transparent">
            <SelectValue className="focus:ring-transparent" />
          </SelectTrigger>
          <SelectContent className="z-99999">
            {getAvailableColorFormats().map((colorFormat) => (
              <SelectItem key={colorFormat} value={colorFormat}>
                {colorFormat}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
      </div>
      <Tabs
        value={activeTab}
        onValueChange={setActiveTab}
        defaultValue="index.css"
        className="flex min-h-0 flex-1 flex-col overflow-hidden rounded-lg border"
      >
        <div className="bg-muted/50 flex flex-none items-center justify-between border-b px-4 py-2">
          <TabsList className="h-8 bg-transparent p-0">
            <TabsTrigger value="index.css" className="h-7 px-3 text-sm font-medium">
              index.css
            </TabsTrigger>
            {tailwindVersion === "3" && (
              <TabsTrigger value="tailwind.config.ts" className="h-7 px-3 text-sm font-medium">
                tailwind.config.ts
              </TabsTrigger>
            )}
            <TabsTrigger value="layout.tsx" className="h-7 px-3 text-sm font-medium">
              layout.tsx (Next.js)
            </TabsTrigger>
            <TabsTrigger value="tokens.json" className="h-7 px-3 text-sm font-medium">
              tokens.json (DTCG)
            </TabsTrigger>
            <TabsTrigger value="ios" className="h-7 px-3 text-sm font-medium">
              Colors.swift (iOS)
            </TabsTrigger>
            <TabsTrigger value="android" className="h-7 px-3 text-sm font-medium">
              values/colors.xml
            </TabsTrigger>
            <TabsTrigger value="android-night" className="h-7 px-3 text-sm font-medium">
              values-night/colors.xml
            </TabsTrigger>
            <TabsIndicator className="bg-background rounded-sm" />
          </TabsList>

          <div className="flex items-center gap-2">
            <Button
              variant="outline"
              size="sm"
              onClick={() => copyToClipboard(activeCode)}
              className="h-8"
              aria-label={copied ? "Copied to clipboard" : "Copy to clipboard"}
            >
              {copied ? (
                <>
                  <Check className="size-4" />
                  <span className="sr-only md:not-sr-only">已复制</span>
                </>
              ) : (
                <>
                  <Copy className="size-4" />
                  <span className="sr-only md:not-sr-only">复制</span>
                </>
              )}
            </Button>
          </div>
        </div>

        <TabsContent value="tokens.json" className="overflow-hidden">
          <ScrollArea className="relative h-full">
            <CodeBlock code={dtcgCode} language="json" className="h-full rounded-none border-0" />
            <ScrollBar orientation="horizontal" />
            <ScrollBar orientation="vertical" />
          </ScrollArea>
        </TabsContent>

        <TabsContent value="ios" className="overflow-hidden">
          <ScrollArea className="relative h-full">
            <CodeBlock code={iosCode} language="swift" className="h-full rounded-none border-0" />
            <ScrollBar orientation="horizontal" />
            <ScrollBar orientation="vertical" />
          </ScrollArea>
        </TabsContent>

        <TabsContent value="android" className="overflow-hidden">
          <ScrollArea className="relative h-full">
            <CodeBlock code={androidCode} language="xml" className="h-full rounded-none border-0" />
            <ScrollBar orientation="horizontal" />
            <ScrollBar orientation="vertical" />
          </ScrollArea>
        </TabsContent>

        <TabsContent value="android-night" className="overflow-hidden">
          <ScrollArea className="relative h-full">
            <CodeBlock
              code={androidNightCode}
              language="xml"
              className="h-full rounded-none border-0"
            />
            <ScrollBar orientation="horizontal" />
            <ScrollBar orientation="vertical" />
          </ScrollArea>
        </TabsContent>

        <TabsContent value="index.css" className="overflow-hidden">
          <ScrollArea className="relative h-full">
            <CodeBlock code={code} language="css" className="h-full rounded-none border-0" />
            <ScrollBar orientation="horizontal" />
            <ScrollBar orientation="vertical" />
          </ScrollArea>
        </TabsContent>

        {tailwindVersion === "3" && (
          <TabsContent value="tailwind.config.ts" className="overflow-hidden">
            <ScrollArea className="relative h-full">
              <CodeBlock
                code={configCode}
                language="typescript"
                className="h-full rounded-none border-0"
              />
              <ScrollBar orientation="horizontal" />
              <ScrollBar orientation="vertical" />
            </ScrollArea>
          </TabsContent>
        )}

        <TabsContent value="layout.tsx" className="overflow-hidden">
          <ScrollArea className="relative h-full">
            <CodeBlock
              code={layoutCode}
              language="tsx"
              className="h-full rounded-none border-0"
            />
            <ScrollBar orientation="horizontal" />
            <ScrollBar orientation="vertical" />
          </ScrollArea>
        </TabsContent>
      </Tabs>
    </div>
  );
};

export default CodePanel;
