"use client";

import Link from "next/link";

import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { cn } from "@/lib/utils";
import type { VerificationSummary } from "@/utils/verification-summary";
import { CheckCircle2, Edit, Loader2, XCircle } from "lucide-react";

type ThemeCardVerifyDialogProps = {
  themeId: string;
  themeName: string;
  open: boolean;
  onOpenChange: (open: boolean) => void;
  verification: VerificationSummary;
  verifying: boolean;
  error: string | null;
};

export function ThemeCardVerifyDialog({
  themeId,
  themeName,
  open,
  onOpenChange,
  verification,
  verifying,
  error,
}: ThemeCardVerifyDialogProps) {
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-h-[80vh] overflow-y-auto">
        <DialogHeader>
          <DialogTitle>验证「{themeName}」</DialogTitle>
          <DialogDescription>
            对比度、规则、CJK 三项都通过才会显示「已验证」徽章。
            <span className="block">验证按当前保存的内容现算，不会改动主题。</span>
          </DialogDescription>
        </DialogHeader>

        {verifying ? (
          <div className="text-muted-foreground flex items-center gap-2 py-8 text-sm">
            <Loader2 className="h-4 w-4 animate-spin" />
            验证中…
          </div>
        ) : error ? (
          <p className="text-destructive py-6 text-sm">验证失败：{error}</p>
        ) : (
          <div className="space-y-4">
            <div
              className={cn(
                "flex items-center gap-2 text-sm font-medium",
                verification.ok ? "text-emerald-600" : "text-destructive"
              )}
            >
              {verification.ok ? (
                <CheckCircle2 className="size-4" />
              ) : (
                <XCircle className="size-4" />
              )}
              {verification.ok ? "三项都通过" : "未通过，原因如下"}
            </div>
            <ul className="space-y-3">
              {verification.checks.map((check) => (
                <li key={check.id} className="rounded-md border-[length:var(--border-width)] p-3">
                  <div className="flex items-center gap-2 text-sm font-medium">
                    {check.ok ? (
                      <CheckCircle2 className="size-4 text-emerald-600" />
                    ) : (
                      <XCircle className="text-destructive size-4" />
                    )}
                    {check.label}
                  </div>
                  <ul className="text-muted-foreground mt-1.5 space-y-1 text-xs">
                    {check.details.map((detail) => (
                      <li key={detail}>{detail}</li>
                    ))}
                  </ul>
                </li>
              ))}
            </ul>
          </div>
        )}

        <DialogFooter>
          {!verifying && !verification.ok && (
            <Button variant="outline" asChild>
              <Link href={`/editor/theme/${themeId}`}>
                <Edit className="mr-2 size-4" />
                去编辑主题
              </Link>
            </Button>
          )}
          <Button onClick={() => onOpenChange(false)}>关闭</Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
