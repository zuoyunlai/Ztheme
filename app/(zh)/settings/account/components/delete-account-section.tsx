"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { usePostHog } from "posthog-js/react";
import { AlertTriangle, Loader2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import {
  AlertDialog,
  AlertDialogContent,
  AlertDialogHeader,
  AlertDialogTitle,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogCancel,
} from "@/components/ui/alert-dialog";
import { Input } from "@/components/ui/input";
import { toast } from "@/hooks/use-toast";
import { authClient } from "@/lib/auth-client";
import { deleteAccount } from "@/actions/account";

const CONFIRMATION_TEXT = "DELETE";

export function DeleteAccountSection() {
  const [open, setOpen] = useState(false);
  const [confirmText, setConfirmText] = useState("");
  const [isDeleting, setIsDeleting] = useState(false);
  const router = useRouter();
  const posthog = usePostHog();

  const isConfirmed = confirmText === CONFIRMATION_TEXT;

  const handleDelete = async () => {
    if (!isConfirmed) return;

    setIsDeleting(true);
    const result = await deleteAccount();

    if (result.success) {
      posthog.reset();
      await authClient.signOut();
      router.push("/");
    } else {
      toast({
        title: "删除账号失败",
        description: result.error.message,
        variant: "destructive",
      });
      setIsDeleting(false);
    }
  };

  return (
    <>
      <div className="border-destructive/50 rounded-lg border-[length:var(--border-width)] p-6">
        <h3 className="text-lg font-semibold text-destructive">危险操作区</h3>
        <p className="text-muted-foreground mt-1 text-sm">
          永久删除你的账号及所有关联数据，此操作不可撤销。
        </p>
        <Button
          variant="destructive"
          className="mt-4"
          onClick={() => setOpen(true)}
        >
          删除账号
        </Button>
      </div>

      <AlertDialog open={open} onOpenChange={(v) => {
        if (!isDeleting) {
          setOpen(v);
          if (!v) setConfirmText("");
        }
      }}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle className="flex items-center gap-2">
              <AlertTriangle className="size-5 text-destructive" />
              删除你的账号
            </AlertDialogTitle>
            <AlertDialogDescription asChild>
              <div className="space-y-3">
                <p>
                  这将永久删除你的账号及全部关联数据，包括：
                </p>
                <ul className="list-disc space-y-1 pl-5">
                  <li>所有已保存的主题</li>
                  <li>已发布到社区的主题</li>
                  <li>AI 使用记录</li>
                  <li>生效中的订阅（如有）</li>
                </ul>
                <p className="font-medium">此操作不可撤销。</p>
                <div className="pt-1">
                  <label
                    htmlFor="confirm-delete"
                    className="text-sm font-medium"
                  >
                     输入  <span className="font-mono font-bold">{CONFIRMATION_TEXT}</span>  以确认
                  </label>
                  <Input
                    id="confirm-delete"
                    className="mt-1.5"
                    value={confirmText}
                    onChange={(e) => setConfirmText(e.target.value)}
                    placeholder={CONFIRMATION_TEXT}
                    disabled={isDeleting}
                    autoComplete="off"
                  />
                </div>
              </div>
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel disabled={isDeleting}>取消</AlertDialogCancel>
            <Button
              variant="destructive"
              onClick={handleDelete}
              disabled={!isConfirmed || isDeleting}
            >
              {isDeleting && <Loader2 className="mr-2 size-4 animate-spin" />}
              删除账号
            </Button>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </>
  );
}
