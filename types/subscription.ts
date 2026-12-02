import type { AiFeature } from "@/lib/ai/features";

export interface SubscriptionCheck extends SubscriptionStatus {
  canProceed: boolean;
  error?: string;
}

export interface SubscriptionStatus {
  isSubscribed: boolean;
  /** 免费额度已消耗（所有 AI 功能加总）。 */
  requestsUsed: number;
  /** 兼容字段：**生成主题**的免费剩余次数。 */
  requestsRemaining: number;
  /**
   * 按功能的额度明细。
   *
   * 额度按功能分档之后，「还剩几次」不再是一个数——生成 3 次、
   * 辅助功能各 1 次。UI 要显示「哪个功能还能用」就必须拿到这份明细。
   */
  byFeature?: Record<AiFeature, { used: number; limit: number; remaining: number }>;
}
