"use client";

import { useState } from "react";

import { verifyMyTheme } from "@/actions/themes";
import type { VerificationSummary } from "@/utils/verification-summary";

/**
 * 主题卡片的验证状态（打开弹窗、现算、错误）。
 *
 * 徽章以服务端现算结果为初始值；点「提交验证」后按最新保存内容重算并就地更新，
 * 不改动主题本身。抽成 hook 是为了把「请求 + 三态」从卡片 JSX 里拿出来，
 * 也让弹窗组件只负责展示。
 */
export function useThemeVerification(themeId: string, initial: VerificationSummary) {
  const [verification, setVerification] = useState<VerificationSummary>(initial);
  const [open, setOpen] = useState(false);
  const [verifying, setVerifying] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const run = async () => {
    setVerifying(true);
    setError(null);
    try {
      const result = await verifyMyTheme(themeId);
      if (result.success) {
        setVerification(result.data);
      } else {
        setError(result.error.message);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : "验证失败，请稍后重试");
    } finally {
      setVerifying(false);
    }
  };

  const openDialog = () => {
    setOpen(true);
    void run();
  };

  const handleOpenChange = (next: boolean) => {
    setOpen(next);
    if (!next) setError(null);
  };

  return { verification, open, verifying, error, openDialog, handleOpenChange };
}
