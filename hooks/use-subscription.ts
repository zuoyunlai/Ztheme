import { authClient } from "@/lib/auth-client";
import { SubscriptionStatus } from "@/types/subscription";
import { parseSubscriptionStatus } from "@/utils/subscription";
import { useQuery } from "@tanstack/react-query";

async function fetchSubscriptionStatus(): Promise<SubscriptionStatus> {
  const res = await fetch("/api/subscription", { method: "GET" });
  if (!res.ok) {
    throw new Error("读取订阅状态失败（" + res.status + "）");
  }
  // 500 时接口返回 {error}，直接当状态用会放行本应被拦下的请求
  return parseSubscriptionStatus(await res.json());
}

export const SUBSCRIPTION_STATUS_QUERY_KEY = "subscriptionStatus";

export function useSubscription() {
  const { data: session } = authClient.useSession();
  const isLoggedIn = !!session?.user.id;

  const { data: subscriptionStatus, ...query } = useQuery({
    queryKey: [SUBSCRIPTION_STATUS_QUERY_KEY],
    queryFn: fetchSubscriptionStatus,
    enabled: isLoggedIn,
    // 订阅状态决定 Pro 界面与额度提示，改动后必须尽快反映：
    // 进页面/切回窗口都重新拉一次，缓存只留 30 秒（原来 5 分钟，导致刚开通 Pro 仍显示免费版）
    staleTime: 1000 * 30,
    refetchOnMount: "always",
    refetchOnWindowFocus: true,
  });

  return { subscriptionStatus, ...query };
}
