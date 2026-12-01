"use client";

import { useState } from "react";
import { Loader2 } from "lucide-react";

import { Button } from "@/components/ui/button";
import { toast } from "@/components/ui/use-toast";
import { authClient } from "@/lib/auth-client";
import { useAuthStore } from "@/store/auth-store";

/** 登录后创建支付宝订单并跳转收银台；未登录先弹登录框。 */
export function BuyProButton({ className }: { className?: string }) {
  const { data: session } = authClient.useSession();
  const { openAuthDialog } = useAuthStore();
  const [loading, setLoading] = useState(false);

  const handleClick = async () => {
    if (!session?.user) {
      openAuthDialog("signup");
      return;
    }

    setLoading(true);
    try {
      const res = await fetch("/api/payments/alipay/create", { method: "POST" });
      const data = (await res.json().catch(() => null)) as
        | { url?: string; error?: string }
        | null;

      if (!res.ok || !data?.url) {
        if (data?.error === "alipay_not_configured") {
          throw new Error("支付宝支付暂未开放，开放后会在定价页说明。");
        }
        if (res.status === 401) {
          openAuthDialog("signin");
          return;
        }
        throw new Error("创建订单失败，请稍后再试。");
      }

      window.location.assign(data.url);
    } catch (error) {
      toast({
        title: "无法发起支付",
        description: (error as Error).message,
        variant: "destructive",
      });
    } finally {
      setLoading(false);
    }
  };

  return (
    <Button
      size="lg"
      className={className}
      onClick={handleClick}
      disabled={loading}
    >
      {loading ? (
        <>
          <Loader2 className="mr-2 size-4 animate-spin" />
          正在前往支付宝
        </>
      ) : (
        "开通专业版"
      )}
    </Button>
  );
}
