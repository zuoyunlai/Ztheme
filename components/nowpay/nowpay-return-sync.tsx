"use client";

import { useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";

type SyncState = "syncing" | "done" | "error";

const POLL_ATTEMPTS = 3;
const POLL_DELAY_MS = 2500;

/**
 * 从支付宝购买页返回定价页后，有限次查询余额并刷新服务端渲染的数据。
 *
 * 购买后的额度到账可能有短暂延迟：查询成功后只刷新页面显示当前余额，
 * 不把「余额暂未变化」当作支付失败，也不会自动再次发起支付。
 */
export function NowpayReturnSync() {
  const router = useRouter();
  const [state, setState] = useState<SyncState>("syncing");
  const startedRef = useRef(false);

  useEffect(() => {
    if (startedRef.current) return;
    startedRef.current = true;

    let cancelled = false;
    let attempt = 0;
    let timer: ReturnType<typeof setTimeout> | undefined;

    const poll = async () => {
      attempt += 1;
      let readable = false;
      try {
        const res = await fetch("/api/payments/nowpay/quota", { cache: "no-store" });
        const data = (await res.json().catch(() => null)) as
          | { quota?: { remaining?: number } }
          | null;
        readable = res.ok && typeof data?.quota?.remaining === "number";
      } catch {
        readable = false;
      }
      if (cancelled) return;
      if (readable) router.refresh();
      if (attempt >= POLL_ATTEMPTS) {
        setState(readable ? "done" : "error");
        return;
      }
      timer = setTimeout(() => void poll(), POLL_DELAY_MS);
    };

    void poll();
    return () => {
      cancelled = true;
      if (timer) clearTimeout(timer);
    };
  }, [router]);

  return (
    <div
      role="status"
      className="bg-muted/40 text-muted-foreground mx-auto max-w-3xl rounded-lg border-[length:var(--border-width)] px-4 py-3 text-center text-sm"
    >
      {state === "syncing"
        ? "支付完成，正在同步积分余额…"
        : state === "done"
          ? "积分余额已刷新。若刚支付，到账可能有几秒延迟，请核对下方余额。"
          : "暂时没能读取积分余额：支付结果以支付宝为准，请稍后刷新本页查看。"}
    </div>
  );
}
