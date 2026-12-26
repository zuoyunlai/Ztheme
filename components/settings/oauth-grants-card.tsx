"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { Loader2, ShieldOff } from "lucide-react";

import { Button } from "@/components/ui/button";
import { toast } from "@/hooks/use-toast";
import { revokeMyOauthGrant, type OauthGrant } from "@/actions/oauth-grants";
import { formatDate } from "@/utils/format-date";

export function OauthGrantsCard({ grants }: { grants: OauthGrant[] }) {
  const router = useRouter();
  const [pendingApp, setPendingApp] = useState<string | null>(null);
  const [isPending, startTransition] = useTransition();

  const handleRevoke = (grant: OauthGrant) => {
    setPendingApp(grant.appId);
    startTransition(async () => {
      const result = await revokeMyOauthGrant(grant.appId);
      if (result.success) {
        toast({
          title: "已撤销授权",
          description: `${grant.name} 将无法再访问你的账号数据。`,
        });
        router.refresh();
      } else {
        toast({
          title: "撤销失败",
          description: result.error.message,
          variant: "destructive",
        });
      }
      setPendingApp(null);
    });
  };

  return (
    <div className="rounded-lg border-[length:var(--border-width)] p-6">
      <h3 className="text-lg font-semibold">已授权的应用</h3>
      <p className="text-muted-foreground mt-1 text-sm">
        第三方应用经你同意后可以访问下列数据。撤销后，它持有的访问令牌与刷新令牌会立即失效。
      </p>

      {grants.length === 0 ? (
        <p className="text-muted-foreground mt-4 text-sm">还没有授权过任何应用。</p>
      ) : (
        <ul className="mt-4 space-y-3">
          {grants.map((grant) => (
            <li
              key={grant.appId}
              className="flex flex-col gap-2 rounded-md border-[length:var(--border-width)] p-3 sm:flex-row sm:items-center sm:justify-between"
            >
              <div className="space-y-1">
                <p className="text-sm font-medium">{grant.name}</p>
                {grant.description ? (
                  <p className="text-muted-foreground text-xs">{grant.description}</p>
                ) : null}
                <p className="text-muted-foreground text-xs">
                  权限：{grant.scopes.join("、")} · 最近授权 {formatDate(grant.lastGrantedAt)}
                </p>
              </div>
              <Button
                variant="outline"
                size="sm"
                disabled={isPending && pendingApp === grant.appId}
                onClick={() => handleRevoke(grant)}
              >
                {isPending && pendingApp === grant.appId ? (
                  <Loader2 className="mr-1 size-4 animate-spin" />
                ) : (
                  <ShieldOff className="mr-1 size-4" />
                )}
                撤销授权
              </Button>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
