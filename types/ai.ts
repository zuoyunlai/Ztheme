import { THEME_GENERATION_TOOLS } from "@/lib/ai/generate-theme/tools";
import { DeepPartial, InferUITools, UIMessage, UIMessageStreamWriter } from "ai";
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
