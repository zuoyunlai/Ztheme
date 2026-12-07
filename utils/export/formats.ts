import type { ColorFormat } from "@/types";
import type { ThemeEditorState } from "@/types/editor";
import { themeToDtcg } from "@/utils/dtcg-export";
import { buildFlatTokenDocument } from "@/utils/export/flat-token";
import { themeToAndroidColors, themeToIosColors } from "@/utils/platform-export";
import { generateThemeRegistryItemFromStyles } from "@/utils/registry/themes";
import {
  generateLayoutCode,
  generateTailwindConfigCode,
  generateThemeCode,
} from "@/utils/theme-style-generator";

/**
 * 导出格式注册表（R-03）。
 *
 * 机制来自 iTerm2-Color-Schemes 的 `tools/templates/`：一个格式 = 一个文件，
 * 生成器遍历目录自动发现，新增目标不需要改分派逻辑。
 * 本仓没有 PHP/Jinja 模板引擎的位置，所以取它的**结构**而不是语法：
 * 格式是一条数据（id / 标签 / 语言 / 可用性 / 渲染函数），面板遍历注册表出 tab，
 * 不再维护 `activeTab === "x" ? a : activeTab === "y" ? b : ...` 这种七层三元链。
 *
 * 与对方的两处刻意差异：
 * - 不做「模板文件 + 占位符替换」（多数格式需要结构化逻辑，字符串模板会更难读）；
 * - 不在注册表里塞格式特例（对方把 `vim` 去空格、itermcolors 不覆盖自身写进了主循环），
 *   可用性统一走 `available(request)`。
 */

export type ExportFormatId =
  | "index.css"
  | "tailwind.config.ts"
  | "layout.tsx"
  | "tokens.json"
  | "tokens.flat.json"
  | "registry.json"
  | "cssvars.json"
  | "ios"
  | "android"
  | "android-night";

/** 渲染一个格式需要的全部输入。面板负责组装，注册表只消费。 */
export type ExportRequest = {
  /** 已合成品牌后的编辑器状态（所见即所得）。 */
  state: ThemeEditorState;
  /** 主题名；未保存时为 `custom`。 */
  name: string;
  colorFormat: ColorFormat;
  tailwindVersion: "3" | "4";
};

export type ExportFormat = {
  id: ExportFormatId;
  /** 面板 tab 文案。 */
  label: string;
  /** 代码块语法高亮语言。 */
  language: string;
  /** 当前配置下是否出现（缺省表示总是出现）。 */
  available?: (request: ExportRequest) => boolean;
  render: (request: ExportRequest) => string;
};

/** 兼容形态只带这些颜色变量：都是 shadcn 语义色的标准名，扩展项一律不带。 */
const COMPAT_COLOR_KEYS = [
  "background",
  "foreground",
  "card",
  "card-foreground",
  "popover",
  "popover-foreground",
  "primary",
  "primary-foreground",
  "secondary",
  "secondary-foreground",
  "muted",
  "muted-foreground",
  "accent",
  "accent-foreground",
  "destructive",
  "destructive-foreground",
  "border",
  "input",
  "ring",
  "chart-1",
  "chart-2",
  "chart-3",
  "chart-4",
  "chart-5",
  "sidebar",
  "sidebar-foreground",
  "sidebar-primary",
  "sidebar-primary-foreground",
  "sidebar-accent",
  "sidebar-accent-foreground",
  "sidebar-border",
  "sidebar-ring",
] as const;

const platformInput = (request: ExportRequest) => ({
  name: request.name,
  light: request.state.styles.light,
  dark: request.state.styles.dark,
});

export const EXPORT_FORMATS: ExportFormat[] = [
  {
    id: "index.css",
    label: "index.css",
    language: "css",
    render: (request) =>
      generateThemeCode(request.state, request.colorFormat, request.tailwindVersion),
  },
  {
    /**
     * shadcn registry 条目（`registry:style`）：很多应用「粘贴主题 JSON」要的就是这一份。
     * 与站点端点 /r/themes/<slug> 同源同构——那边是同一个生成函数，这里只是把它搬进面板，
     * 让用户能直接复制，而不用去猜 URL。
     */
    id: "registry.json",
    label: "Registry JSON",
    language: "json",
    render: (request) =>
      JSON.stringify(
        generateThemeRegistryItemFromStyles(request.name, request.state.styles),
        null,
        2
      ),
  },
  {
    id: "tailwind.config.ts",
    label: "tailwind.config.ts",
    language: "typescript",
    // v4 用 @theme inline，不再需要 tailwind.config
    available: (request) => request.tailwindVersion === "3",
    render: (request) =>
      generateTailwindConfigCode(request.state, request.colorFormat, request.tailwindVersion),
  },
  {
    /**
     * 只含「颜色变量」的兼容形态：`{ "cssVars": { "light": { "--primary": ... }, "dark": {...} } }`。
     *
     * 有些应用不吃完整的 registry 条目（会逐条报 "cssVars.light.background is not a supported
     * theme variable"），只认 cssVars.light/dark 下带 `--` 前缀的变量。这里就只给这一层：
     * 不带 name/type/css，不带 theme 组，也不带 shadows/tracking/fonts 这些扩展项。
     */
    id: "cssvars.json",
    label: "变量 JSON（兼容）",
    language: "json",
    render: (request) => {
      const item = generateThemeRegistryItemFromStyles(request.name, request.state.styles) as {
        cssVars: { light: Record<string, unknown>; dark: Record<string, unknown> };
      };
      const pick = (set: Record<string, unknown>) => {
        const out: Record<string, string> = {};
        for (const key of COMPAT_COLOR_KEYS) {
          const value = set[key];
          if (typeof value === "string") out["--" + key] = value;
        }
        return out;
      };
      return JSON.stringify(
        { cssVars: { light: pick(item.cssVars.light), dark: pick(item.cssVars.dark) } },
        null,
        2
      );
    },
  },
  {
    id: "layout.tsx",
    label: "Next.js 布局",
    language: "tsx",
    render: (request) => generateLayoutCode(request.state),
  },
  {
    id: "tokens.json",
    label: "DTCG 令牌",
    language: "json",
    render: (request) =>
      JSON.stringify(
        themeToDtcg({
          name: request.name,
          light: request.state.styles.light,
          dark: request.state.styles.dark,
          brands: request.state.styles.brands,
        }),
        null,
        2
      ),
  },
  {
    id: "tokens.flat.json",
    label: "扁平令牌",
    language: "json",
    /**
     * 借鉴对方 `schemes.jsonl` 的机器可读镜像，但用我们自己的扁平命名空间：
     * 键是下划线形式，颜色附带 `_hex` / `_rgb` / `_oklch` 投影，外加 `dark_theme` 等派生元数据。
     * 给脚本、CI、外部工具消费——它们不需要解析嵌套 light/dark 结构。
     */
    render: (request) =>
      JSON.stringify(
        buildFlatTokenDocument({ name: request.name, styles: request.state.styles }),
        null,
        2
      ),
  },
  {
    id: "ios",
    label: "iOS 颜色",
    language: "swift",
    render: (request) => themeToIosColors(platformInput(request)),
  },
  {
    id: "android",
    label: "Android 颜色",
    language: "xml",
    render: (request) => themeToAndroidColors(platformInput(request), "light"),
  },
  {
    id: "android-night",
    label: "Android 夜间颜色",
    language: "xml",
    render: (request) => themeToAndroidColors(platformInput(request), "dark"),
  },
];

/** 当前配置下可见的格式，顺序即 tab 顺序。 */
export const visibleExportFormats = (request: ExportRequest): ExportFormat[] =>
  EXPORT_FORMATS.filter((format) => format.available?.(request) ?? true);

/** 按 id 取格式；id 不存在时返回 undefined（调用方负责回落）。 */
export const exportFormatById = (id: string): ExportFormat | undefined =>
  EXPORT_FORMATS.find((format) => format.id === id);

/**
 * 渲染指定格式。id 不可用或不存在时回落到第一个可见格式，
 * 这样 tab 状态与配置切换（v3→v4）之间不会出现空白面板。
 */
export const renderExport = (id: string, request: ExportRequest): string => {
  const format =
    EXPORT_FORMATS.find((candidate) => candidate.id === id && (candidate.available?.(request) ?? true)) ??
    visibleExportFormats(request)[0] ??
    EXPORT_FORMATS[0];
  if (!format) throw new Error("导出格式列表为空");
  return format.render(request);
};
