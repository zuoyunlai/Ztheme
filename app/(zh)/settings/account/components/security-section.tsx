"use client";

import { useState } from "react";
import { KeyRound } from "lucide-react";

import { ChangePasswordDialog } from "@/components/change-password-dialog";
import { Button } from "@/components/ui/button";

interface SecuritySectionProps {
  hasCredentialPassword: boolean;
  linkedProviders: string[];
}

export function SecuritySection({ hasCredentialPassword, linkedProviders }: SecuritySectionProps) {
  const [open, setOpen] = useState(false);

  const socialProviders = linkedProviders.filter((provider) => provider !== "credential");

  return (
    <div className="rounded-lg border-[length:var(--border-width)] p-6">
      <h3 className="text-lg font-semibold">安全</h3>

      {hasCredentialPassword ? (
        <>
          <p className="text-muted-foreground mt-1 text-sm">
            修改登录密码，成功后其它设备上的会话会失效。
          </p>
          <Button variant="outline" className="mt-4" onClick={() => setOpen(true)}>
            <KeyRound />
            修改密码
          </Button>
          <ChangePasswordDialog open={open} onOpenChange={setOpen} />
        </>
      ) : (
        // 没有密码的账号不该给一个必然失败的改密按钮
        <p className="text-muted-foreground mt-1 text-sm">
          当前账号通过 {socialProviders.join(" / ") || "第三方"} 登录，尚未设置密码，
          登录密码由对应服务商管理。
        </p>
      )}
    </div>
  );
}
