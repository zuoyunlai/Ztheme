"use client";

import { useState } from "react";

import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { toast } from "@/components/ui/use-toast";
import { authClient } from "@/lib/auth-client";

interface ChangePasswordDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
}

/**
 * 修改密码。
 *
 * 之前只能 `npm run db:reset-password`（还得先停 dev），用户忘了密码就彻底卡死；
 * 这里走 better-auth 的 changePassword：校验当前密码、改哈希、并吊销其它设备的会话。
 * 只绑了第三方登录、没有密码的账号会失败——那种情况提示用命令行重置。
 */
export function ChangePasswordDialog({ open, onOpenChange }: ChangePasswordDialogProps) {
  const [currentPassword, setCurrentPassword] = useState("");
  const [newPassword, setNewPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const reset = () => {
    setCurrentPassword("");
    setNewPassword("");
    setConfirmPassword("");
    setError(null);
  };

  const handleSubmit = async (event: React.FormEvent) => {
    event.preventDefault();
    setError(null);

    if (newPassword.length < 8) {
      setError("新密码至少 8 位");
      return;
    }
    if (newPassword !== confirmPassword) {
      setError("两次输入的新密码不一致");
      return;
    }

    setPending(true);
    const { error: requestError } = await authClient.changePassword({
      currentPassword,
      newPassword,
      revokeOtherSessions: true,
    });
    setPending(false);

    if (requestError) {
      const message = requestError.message ?? "";
      setError(message.toLowerCase().includes("invalid") ? "当前密码不正确" : message || "修改失败，请稍后再试");
      return;
    }

    toast({ title: "密码已修改", description: "其它设备上的登录会话已失效，请用新密码重新登录。" });
    reset();
    onOpenChange(false);
  };

  return (
    <Dialog open={open} onOpenChange={(next) => { if (!next) reset(); onOpenChange(next); }}>
      <DialogContent className="max-w-md">
        <DialogHeader>
          <DialogTitle>修改密码</DialogTitle>
          <DialogDescription>修改后其它设备需要重新登录。忘记当前密码时用命令行重置。</DialogDescription>
        </DialogHeader>
        <form onSubmit={handleSubmit} className="space-y-3">
          <Input type="password" autoComplete="current-password" placeholder="当前密码" value={currentPassword} onChange={(event) => setCurrentPassword(event.target.value)} />
          <Input type="password" autoComplete="new-password" placeholder="新密码（至少 8 位）" value={newPassword} onChange={(event) => setNewPassword(event.target.value)} />
          <Input type="password" autoComplete="new-password" placeholder="再输一次新密码" value={confirmPassword} onChange={(event) => setConfirmPassword(event.target.value)} />
          {error ? <p className="text-destructive text-sm">{error}</p> : null}
          <div className="flex justify-end gap-2 pt-1">
            <Button type="button" variant="ghost" size="sm" onClick={() => onOpenChange(false)}>取消</Button>
            <Button type="submit" size="sm" disabled={pending}>{pending ? "提交中…" : "确认修改"}</Button>
          </div>
        </form>
      </DialogContent>
    </Dialog>
  );
}
