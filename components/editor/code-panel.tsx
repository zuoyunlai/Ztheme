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
import { useThemePresetStore } from "@/store/theme-preset-store";
import { useDialogActions } from "@/hooks/use-dialog-actions-context";
import { ColorFormat } from "@/types";
import { composeBrandStyles } from "@/utils/brand-compose";
import { ExportRequest, renderExport, visibleExportFormats } from "@/utils/export/formats";
import { buildThemeCardMarkdown, downloadTextFile, themeCardFilename } from "@/utils/theme-card-download";

interface CodePanelProps {
  themeEditorState: ThemeEditorState;
  themeId?: string;
}

const CodePanel: React.FC<CodePanelProps> = ({ themeEditorState, themeId }) => {
  const [registryCopied, setRegistryCopied] = useState(false);
  const [copied, setCopied] = useState(false);
  const [registryJsonCopied, setRegistryJsonCopied] = useState(false);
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

  // 导出统一走注册表（R-03）：面板只负责组装输入与出 tab，不再逐个格式维护三元链。
  // 输入与旧实现逐项对齐（同一份 composedState、同一个 name/colorFormat/tailwindVersion），
  // 因此既有 7 个格式的输出保持逐字节不变。
  const exportRequest: ExportRequest = {
    state: composedState,
    name: preset ?? "custom",
    colorFormat,
    tailwindVersion,
  };
  const visibleFormats = visibleExportFormats(exportRequest);
  const activeCode = renderExport(activeTab, exportRequest);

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
          <div className="flex items-center gap-1">
            <Button
              variant="ghost"
              size="sm"
              className="h-8 gap-1"
              aria-label={registryJsonCopied ? "已复制 Registry JSON" : "复制 Registry JSON"}
              onClick={async () => {
                // 直接复制 registry 条目：不少应用「粘贴主题 JSON」认的就是这份，
                // 但代码面板默认停在 index.css，用户很容易复制错东西，所以这里给一个直达入口。
                try {
                  await navigator.clipboard.writeText(renderExport("registry.json", exportRequest));
                  setRegistryJsonCopied(true);
                  setTimeout(() => setRegistryJsonCopied(false), 2000);
                } catch (err) {
                  console.error("复制失败：", err);
                }
              }}
            >
              {registryJsonCopied ? <Check className="size-4" /> : <Copy className="size-4" />}
              <span className="sr-only sm:not-sr-only">Registry JSON</span>
            </Button>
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
          <SelectTrigger aria-label="选择导出选项" className="bg-muted/50 w-fit gap-1 border-none outline-hidden focus:border-none focus:ring-transparent">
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
            {visibleFormats.map((format) => (
              <TabsTrigger
                key={format.id}
                value={format.id}
                className="h-7 px-3 text-sm font-medium"
              >
                {format.label}
              </TabsTrigger>
            ))}
            <TabsIndicator aria-hidden="true" role="presentation" className="bg-background rounded-sm" />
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

        {visibleFormats.map((format) => (
          <TabsContent key={format.id} value={format.id} className="overflow-hidden">
            <ScrollArea className="relative h-full">
              <CodeBlock
                code={renderExport(format.id, exportRequest)}
                language={format.language}
                className="h-full rounded-none border-0"
              />
              <ScrollBar orientation="horizontal" />
              <ScrollBar orientation="vertical" />
            </ScrollArea>
          </TabsContent>
        ))}
      </Tabs>
    </div>
  );
};

export default CodePanel;
