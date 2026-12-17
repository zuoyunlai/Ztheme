import { useState } from "react";
import { toast } from "@/hooks/use-toast";

type CopyToastMessage = { title?: string; description?: string };

export interface CopyToClipboardOptions {
  /** 复制成功后复位 hasCopied 的延时（毫秒），默认 2000。 */
  resetMs?: number;
  /** 复制成功后回调（埋点、自定义反馈等）。 */
  onCopied?: () => void;
  /** 自定义失败处理；不传时默认打日志并弹错误 toast。 */
  onError?: (error: unknown) => void;
  /** 默认失败 toast 的文案覆盖。 */
  errorMessage?: CopyToastMessage;
}

export function useCopyToClipboard(options: CopyToClipboardOptions = {}) {
  const { resetMs = 2000, onCopied, onError, errorMessage } = options;
  const [isCopying, setIsCopying] = useState(false);
  const [hasCopied, setHasCopied] = useState(false);

  const copyToClipboard = async (text: string, successMessage?: CopyToastMessage) => {
    try {
      setIsCopying(true);
      await navigator.clipboard.writeText(text);
      setHasCopied(true);
      onCopied?.();

      if (successMessage) {
        toast({
          title: successMessage.title || "已复制到剪贴板",
          description:
            successMessage.description ||
            "文字已复制到你的剪贴板",
        });
      }

      setTimeout(() => {
        setHasCopied(false);
      }, resetMs);
    } catch (error) {
      if (onError) {
        onError(error);
        return;
      }
      console.error("复制失败：", error);
      toast({
        title: errorMessage?.title || "复制失败",
        description: errorMessage?.description || "无法复制到剪贴板",
        variant: "destructive",
      });
    } finally {
      setIsCopying(false);
    }
  };

  return {
    isCopying,
    hasCopied,
    copyToClipboard,
  };
}
