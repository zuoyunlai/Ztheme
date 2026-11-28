import { THEME_GENERATION_TOOLS } from "@/lib/ai/generate-theme/tools";
import { DeepPartial, InferUITools, UIMessage, UIMessageStreamWriter } from "ai";
import type { ContrastReport } from "@/utils/contrast-check";

import { ThemeStylesWithoutSpacing, type ThemeStyleProps, type ThemeStyles } from "./theme";

export type MentionReference = {
  id: string;
  label: string;
  themeData: {
    light: Partial<ThemeStyleProps>;
    dark: Partial<ThemeStyleProps>;
  };
};

export type PromptImage = {
  url: string;
};

export type AIPromptData = {
  content: string;
  mentions: MentionReference[];
  images?: PromptImage[];
};

export type MyMetadata = {
  promptData?: AIPromptData;
  themeStyles?: ThemeStyles;
  /**
   * 本次生成参考到的候选预设（检索前置的结果）。
   *
   * 为什么要透出：检索与规则此前对用户完全不可见——用户只看到结果，
   * 无从判断「这次踩的是哪套主题的路子」，也就无法给检索质量任何反馈。
   */
  basedOn?: { slug: string; label: string }[];
  /** 生成后立刻算好的对比度结论（与发布时的 toast、/rules 的 checks 同一套） */
  contrast?: ContrastReport;
  /** 模型给的主题名建议：只用于保存对话框预填，最终名字由用户确认 */
  suggestedName?: string;
};

export type MyUIDataParts = {
  "generated-theme-styles":
    | {
        status: "streaming";
        themeStyles: DeepPartial<ThemeStylesWithoutSpacing>;
      }
    | {
        status: "ready";
        themeStyles: ThemeStylesWithoutSpacing;
      };
};

type ThemeGenerationUITools = InferUITools<typeof THEME_GENERATION_TOOLS>;
export type MyUITools = ThemeGenerationUITools;

export type ChatMessage = UIMessage<MyMetadata, MyUIDataParts, MyUITools>;

export type AdditionalAIContext = {
  writer: UIMessageStreamWriter<ChatMessage>;
  /**
   * 内层产值调用的附加说明（检索候选 + 硬约束）。
   *
   * 为什么要单独传：工具内部会再调一次模型产出 JSON，那次调用只收到 messages，
   * **不读外层 instructions**。不显式转交，外层写再多约束也不会影响最终颜色。
   */
  brief?: string;
};
