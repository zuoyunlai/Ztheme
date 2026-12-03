import type { AiFeature } from "@/lib/ai/features";

export interface SubscriptionCheck extends SubscriptionStatus {
  canProceed: boolean;
  error?: string;
}

export interface SubscriptionStatus {
  isSubscribed: boolean;
  /**
   * **生成主题**的免费额度已消耗。
   *
   * 与 `requestsRemaining` 同源（同一功能的已用/剩余），
   * 这样 UI 才能直接呈现「已用 X / 剩余 Y / 共 Z」而不需要自己换算。
   * 全功能加总值请用 `byFeature` 自行求和。
   */
  requestsUsed: number;
  /** **生成主题**的免费剩余次数。 */
  requestsRemaining: number;
  /**
   * 按功能的额度明细。
   *
   * 额度按功能分档之后，「还剩几次」不再是一个数——生成 3 次、
   * 辅助功能各 1 次。UI 要显示「哪个功能还能用」就必须拿到这份明细。
   */
  byFeature?: Record<AiFeature, { used: number; limit: number; remaining: number }>;
}
