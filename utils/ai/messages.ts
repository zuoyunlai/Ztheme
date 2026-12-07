import { MAX_CHAT_REQUEST_BYTES } from "@/lib/constants";
import { ChatMessage } from "@/types/ai";

function shouldDisplayMessage(message: ChatMessage): boolean {
  const hasTextPart = message.parts.some((part) => part.type === "text" && Boolean(part.text));
  const images = message.metadata?.promptData?.images;
  const hasAttachments = images && images.length > 0;
  return Boolean(hasTextPart || hasAttachments);
}

function filterMessagesToDisplay(messages: ChatMessage[]): ChatMessage[] {
  return messages.filter(shouldDisplayMessage);
}

/**
 * 展示列表 + 原始下标。
 *
 * UI 的回调（重试/编辑/截断）必须操作完整 messages；只用过滤后的下标会错位：
 * AI 只返回工具调用的回合没有文本，会被过滤掉，但其后的消息下标整体前移。
 */
export function filterMessagesToDisplayWithIndex(
  messages: ChatMessage[]
): { message: ChatMessage; index: number }[] {
  return messages
    .map((message, index) => ({ message, index }))
    .filter(({ message }) => shouldDisplayMessage(message));
}

function getUserMessages(messages: ChatMessage[]): ChatMessage[] {
  return messages.filter((message) => message.role === "user");
}

function getLastUserMessage(messages: ChatMessage[]): ChatMessage | undefined {
  return getUserMessages(messages).at(-1);
}

function getAssistantMessages(messages: ChatMessage[]): ChatMessage[] {
  return messages.filter((message) => message.role === "assistant");
}

function getLastAssistantMessage(messages: ChatMessage[]): ChatMessage | undefined {
  return getAssistantMessages(messages).at(-1);
}

function withoutImages(message: ChatMessage): ChatMessage {
  const promptData = message.metadata?.promptData;
  if (!promptData) return message;

  return {
    ...message,
    metadata: { ...message.metadata, promptData: { ...promptData, images: [] } },
  };
}

/**
 * Uploaded images ride along as base64 in the message metadata, and the whole history is sent
 * on every request. Long conversations can therefore outgrow the request body limit, which the
 * platform rejects before the route runs. Drop the attachments of the oldest messages first —
 * losing context from earlier images beats failing the request outright.
 */
function trimMessagesToRequestBudget(
  messages: ChatMessage[],
  budgetBytes: number = MAX_CHAT_REQUEST_BYTES
): ChatMessage[] {
  const encoder = new TextEncoder();
  const sizeOf = (msgs: ChatMessage[]) => encoder.encode(JSON.stringify(msgs)).length;

  if (sizeOf(messages) <= budgetBytes) return messages;

  const trimmed = [...messages];
  for (let i = 0; i < trimmed.length; i++) {
    const message = trimmed[i];
    if (!message) continue;
    const images = message.metadata?.promptData?.images;
    if (!images || images.length === 0) continue;

    trimmed[i] = withoutImages(message);
    if (sizeOf(trimmed) <= budgetBytes) break;
  }

  return trimmed;
}

export {
  filterMessagesToDisplay,
  getAssistantMessages,
  getLastAssistantMessage,
  getLastUserMessage,
  getUserMessages,
  trimMessagesToRequestBudget,
};
