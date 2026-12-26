"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { Loader2 } from "lucide-react";

import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { useAuthStore } from "@/store/auth-store";
import type { NowpayChargingOption } from "@/lib/nowpay/types";

interface PurchaseLink {
  outRequestNo: string;
  purchaseUrl: string;
  purchaseQrCode: string;
  expireTime: string;
}

interface CreditPlansProps {
  enabled: boolean;
  options: NowpayChargingOption[];
  loggedIn: boolean;
  unavailableMessage: string | null;
}

/**
 * 定价页的积分包购买区。
 *
 * 档位、名称与价格全部来自服务端 charge.query（不在前端写死）；点击后向本站
 * /api/payments/nowpay/purchase 取购买入口，再由用户打开支付宝或扫码。
 * 支付成功与否由服务端 quota.query 刷新，本组件不自行加积分。
 */
export function CreditPlans({ enabled, options, loggedIn, unavailableMessage }: CreditPlansProps) {
  const router = useRouter();
  const openAuthDialog = useAuthStore((state) => state.openAuthDialog);
  const [busySku, setBusySku] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [purchase, setPurchase] = useState<PurchaseLink | null>(null);
  const [refreshing, setRefreshing] = useState(false);
  const [refreshNote, setRefreshNote] = useState<string | null>(null);
  const [isMobile, setIsMobile] = useState(false);

  useEffect(() => {
    const ua = navigator.userAgent;
    const touchMac = navigator.maxTouchPoints > 1 && /Macintosh/.test(ua);
    setIsMobile(/Android|iPhone|iPad|iPod|Mobile|HarmonyOS/i.test(ua) || touchMac);
  }, []);

  const handleBuy = async (skuId: string) => {
    if (!loggedIn) {
      openAuthDialog("signin");
      return;
    }
    setError(null);
    setBusySku(skuId);
    try {
      const res = await fetch("/api/payments/nowpay/purchase", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ skuId }),
      });
      const data = (await res.json().catch(() => null)) as
        | (PurchaseLink & { message?: string })
        | null;
      if (!res.ok || !data?.purchaseUrl) {
        throw new Error(data?.message ?? "获取购买入口失败，请稍后再试。");
      }
      setRefreshNote(null);
      setPurchase({
        outRequestNo: data.outRequestNo,
        purchaseUrl: data.purchaseUrl,
        purchaseQrCode: data.purchaseQrCode,
        expireTime: data.expireTime,
      });
    } catch (err) {
      setError(err instanceof Error ? err.message : "获取购买入口失败，请稍后再试。");
    } finally {
      setBusySku(null);
    }
  };

  const refreshQuota = async () => {
    setRefreshing(true);
    setRefreshNote(null);
    try {
      const res = await fetch("/api/payments/nowpay/quota", { cache: "no-store" });
      const data = (await res.json().catch(() => null)) as
        | { quota?: { remaining?: number }; message?: string }
        | null;
      if (!res.ok || typeof data?.quota?.remaining !== "number") {
        setRefreshNote(data?.message ?? "暂时无法读取积分余额，请稍后再试。");
        return;
      }
      setRefreshNote(
        `当前剩余 ${data.quota.remaining} 积分。若刚支付，到账可能有几秒延迟，可稍后再刷新。`
      );
      router.refresh();
    } catch {
      setRefreshNote("网络异常，暂时无法读取积分余额，请稍后再试。");
    } finally {
      setRefreshing(false);
    }
  };

  if (!enabled) {
    return (
      <div className="space-y-3">
        <p className="text-muted-foreground text-sm">
          {unavailableMessage ?? "商品暂不可购买，请稍后再试。"}
        </p>
        <p className="text-muted-foreground text-xs">
          免费额度仍可使用；积分包开放后会在本页展示档位与价格。
        </p>
      </div>
    );
  }

  return (
    <div className="space-y-3">
      <ul className="space-y-3">
        {options.map((option) => (
          <li
            key={option.skuId}
            className="flex items-center justify-between gap-3 rounded-lg border-[length:var(--border-width)] p-3"
          >
            <div>
              <p className="text-sm font-medium">{option.displayName}</p>
              <p className="text-muted-foreground text-xs">
                到账 {option.quotaAmount} 积分 · 支付宝托管收款
              </p>
            </div>
            <div className="flex shrink-0 items-center gap-3">
              <span className="text-lg font-semibold">¥{option.price}</span>
              <Button
                size="sm"
                onClick={() => void handleBuy(option.skuId)}
                disabled={busySku !== null}
              >
                {busySku === option.skuId ? (
                  <>
                    <Loader2 className="mr-1.5 size-3.5 animate-spin" />
                    获取入口
                  </>
                ) : (
                  "购买"
                )}
              </Button>
            </div>
          </li>
        ))}
      </ul>
      <p className="text-muted-foreground text-xs">
        一次购买、不自动续费；可多次购买，新增积分自动累加。档位与价格以支付宝“即刻收”为准。
      </p>
      {error ? (
        <p role="alert" className="text-destructive text-sm">
          {error}
        </p>
      ) : null}

      <Dialog
        open={purchase !== null}
        onOpenChange={(open) => {
          if (!open) {
            setPurchase(null);
            setRefreshNote(null);
          }
        }}
      >
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle>用支付宝购买积分包</DialogTitle>
            <DialogDescription>
              电脑上请用手机支付宝扫描二维码支付；手机上可点“打开支付宝购买页”。支付完成后回到本站刷新余额。
            </DialogDescription>
          </DialogHeader>
          {purchase ? (
            <div className="space-y-4">
              <p className="text-center text-sm font-medium">用手机支付宝扫一扫</p>
              <div className="flex justify-center">
                {/* 二维码地址由支付宝接口直接返回，不解析、不拼接、不经过图片优化域名 */}
                <img
                  src={purchase.purchaseQrCode}
                  alt="支付宝购买二维码"
                  className="size-52 rounded-lg border-[length:var(--border-width)] bg-white object-contain p-2"
                />
              </div>
              <p className="text-muted-foreground text-center text-xs">
                购买入口有效期至 {purchase.expireTime}（北京时间）
              </p>
              {isMobile ? (
                <Button asChild className="w-full">
                  <a href={purchase.purchaseUrl}>打开支付宝购买页</a>
                </Button>
              ) : (
                <p className="bg-muted/40 text-muted-foreground rounded-md border-[length:var(--border-width)] px-3 py-2 text-center text-xs">
                  电脑浏览器无法直接打开支付宝手机端链接，请用手机支付宝扫描上方二维码付款。
                </p>
              )}
              <Button
                variant="outline"
                className="w-full"
                onClick={() => void refreshQuota()}
                disabled={refreshing}
              >
                {refreshing ? "正在刷新…" : "我已支付，刷新余额"}
              </Button>
              {refreshNote ? (
                <p role="status" className="text-muted-foreground text-center text-xs">
                  {refreshNote}
                </p>
              ) : null}
            </div>
          ) : null}
        </DialogContent>
      </Dialog>
    </div>
  );
}
