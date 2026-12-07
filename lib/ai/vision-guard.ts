import type { ChatMessage } from "@/types/ai";

/**
 * 多模态能力守卫。
 *
 * 背景：`lib/ai/providers.ts` 在服务商没有预置 vision 模型时，会**静默**把
 * `visionModel` 回落成 `textModel`。对「图片生成主题」这种必须读图的功能，
 * 结果是模型假装看不见图、按文字猜一套配色——不报错，只是结果变差。
 *
 * 这里把「静默降级」变成「明确拒绝」：请求里带图片、而当前 provider 没有显式
 * 多模态模型时，直接给可操作的错误，而不是悄悄降级。
 */

type MessagePart = {
  type?: string;
  mediaType?: string;
  [key: string]: unknown;
};

/** 消息里是否含图片输入（AI SDK UIMessage 的 file/image part，或 promptData.images）。 */
export function messagesHaveImage(messages: ChatMessage[] | undefined | null): boolean {
  if (!Array.isArray(messages)) return false;
  for (const message of messages) {
    const typed = message as {
      parts?: MessagePart[];
      metadata?: { promptData?: { images?: unknown } };
    };
    // 编辑器把待读图片放在 metadata.promptData.images，不走 file part。
    // 只看 parts 会漏掉这类请求，让「静默降级」重新出现。
    const images = typed.metadata?.promptData?.images;
    if (Array.isArray(images) && images.length > 0) return true;

    const parts = typed.parts;
    if (!Array.isArray(parts)) continue;
    for (const part of parts) {
      if (!part || typeof part !== "object") continue;
      if (part.type === "image") return true;
      if (part.type === "file" && typeof part.mediaType === "string") {
        if (part.mediaType.startsWith("image/")) return true;
      }
    }
  }
  return false;
}

export type VisionGuardInput = {
  hasImage: boolean;
  provider: string;
  /** 是否显式配置了多模态模型（AI_VISION_MODEL / 服务商预置 / Google 默认） */
  visionExplicit: boolean;
};

/** 需要拦截时返回人话错误；无需拦截返回 null。 */
export function visionGuardError(input: VisionGuardInput): string | null {
  if (!input.hasImage) return null;
  if (input.visionExplicit) return null;
  return (
    `当前 AI_PROVIDER="${input.provider}" 没有可用的多模态模型` +
    "（未设置 AI_VISION_MODEL，该服务商也没有预置 vision 模型）。" +
    "「图片生成主题」需要读图，为避免静默降级成纯文本猜测，本次请求已拒绝；" +
    "请设置 AI_VISION_MODEL，或改用带 vision 预置的服务商（如 google / qwen / glm）。"
  );
}
