import { authClient } from "@/lib/auth-client";
import { useAuthStore } from "@/store/auth-store";
import { useGetProDialogStore } from "@/store/get-pro-dialog-store";
import type { AiFeature } from "@/lib/ai/features";
import { PostLoginActionType, type PostLoginActionData } from "./use-post-login-action";
import { useSubscription } from "./use-subscription";

export function useGuards() {
  const { checkValidSession } = useSessionGuard();
  const { checkValidSubscription, checkValidProSubscription, checkValidAiFeature } =
    useSubscriptionGuard();

  return {
    checkValidSession,
    checkValidSubscription,
    checkValidProSubscription,
    checkValidAiFeature,
  };
}

export function useSessionGuard() {
  const { data: session, isPending } = authClient.useSession();
  const { openAuthDialog } = useAuthStore();

  const checkValidSession = (
    mode: "signin" | "signup" = "signin",
    postLoginActionType?: PostLoginActionType,
    postLoginActionData?: PostLoginActionData
  ) => {
    // 会话还在加载时 session 为空，不能据此弹登录框：已登录用户也会被拦下
    if (isPending) return false;

    if (!session) {
      openAuthDialog(mode, postLoginActionType, postLoginActionData);
      return false;
    }

    return true;
  };

  return {
    checkValidSession,
  };
}

export function useSubscriptionGuard() {
  const { subscriptionStatus, isPending } = useSubscription();
  const { openGetProDialog } = useGetProDialogStore();

  const checkValidSubscription = () => {
    if (isPending) return false;

    if (!subscriptionStatus) return false;

    const { isSubscribed, requestsRemaining } = subscriptionStatus;

    if (isSubscribed) return true;

    if (requestsRemaining <= 0) {
      openGetProDialog();
      return false;
    }

    return true; // Allow if not subscribed but still has requests left
  };

  // Use this guard for features that are Pro only, not including free pro usage
  const checkValidProSubscription = () => {
    if (isPending) return false;

    if (!subscriptionStatus) return false;

    const { isSubscribed } = subscriptionStatus;

    if (isSubscribed) return true;

    openGetProDialog();
    return false;
  };

  /**
   * 按**功能档**判定额度。
   *
   * 额度按功能分档之后（生成 3 次、辅助各 1 次），
   * 用生成档的剩余次数去管润色/审计/提取，会把「还有润色额度」的用户误拦，
   * 反之也会把「润色已用完」的按钮显示出来。
   */
  const checkValidAiFeature = (feature: AiFeature) => {
    if (isPending) return false;

    if (!subscriptionStatus) return false;

    if (subscriptionStatus.isSubscribed) return true;

    const quota = subscriptionStatus.byFeature?.[feature];
    // 明细缺失（老接口/解析失败）时不猜：以服务端的扣费判定为准
    if (!quota) return true;

    if (quota.remaining <= 0) {
      openGetProDialog();
      return false;
    }

    return true;
  };

  return {
    checkValidSubscription,
    checkValidProSubscription,
    checkValidAiFeature,
  };
}
