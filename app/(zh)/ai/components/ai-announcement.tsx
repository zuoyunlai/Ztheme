"use client";

import { useSubscription } from "@/hooks/use-subscription";
import { ArrowRight } from "lucide-react";
import Link from "next/link";

export function AIAnnouncement() {
  const { subscriptionStatus, isPending } = useSubscription();
  const isPro = subscriptionStatus?.isSubscribed ?? false;

  if (isPending || isPro) {
    return null;
  }

  const remaining = subscriptionStatus?.requestsRemaining;
  const text =
    remaining === undefined
      ? "AI 创作有免费体验额度，用完后可用积分包继续"
      : remaining > 0
        ? `AI 生成主题还剩 ${remaining} 次免费额度，用完后可用积分包继续`
        : "免费额度已用完，可用积分包继续 AI 创作";

  return (
    <div className="mx-auto max-w-3xl">
      <Link
        href="/pricing"
        className="group bg-muted flex items-center justify-between gap-2 rounded-[var(--radius-cta)] px-2 py-1.5 shadow-sm transition-all duration-200 hover:shadow-md"
      >
        <span className="text-muted-foreground group-hover:text-foreground text-sm font-medium transition-colors">
          {text}
        </span>

        <ArrowRight className="text-muted-foreground group-hover:text-foreground size-4 -rotate-45 transition-all group-hover:rotate-0" />
      </Link>
    </div>
  );
}
