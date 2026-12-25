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

  /**
   * 积分包模式下「免费额度用完」不等于不能用：可能还有付费积分。
   * 客户端拿不到可信余额，这里只等状态加载完成后放行请求，
   * 真正的扣费裁决在服务端；积分不足时服务端返回 402，调用方再弹出购买引导。
   */
  const checkValidSubscription = () => {
    if (isPending) return false;
    return subscriptionStatus != null;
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
  const checkValidAiFeature = (_feature: AiFeature) => {
    if (isPending) return false;
    return subscriptionStatus != null;
  };

  return {
    checkValidSubscription,
    checkValidProSubscription,
    checkValidAiFeature,
  };
}
