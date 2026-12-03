# ADR-0002：AI 免费额度按功能分档

- 状态：已采纳（2026-12-03）
- 取代：ADR-0001 中「免费额度 = 单一计数器 `user.ai_requests_used`、上限 5 次」的相关决策
- 涉及：`lib/ai/features.ts`、`lib/ai-usage-core.ts`、`lib/entitlements.ts`、`lib/subscription.ts`

## 背景

ADR-0001 时期所有 AI 功能共用一份免费额度（单一计数器）。接入六项 AI 能力后，
这个模型回答不了一个问题：**用户到底用了几次生成、几次辅助？**

- 生成主题最贵（多步工具调用），却是核心价值，必须让用户试够；
- 辅助功能（润色、审计解释、网页提取、社区标签、品牌推导）便宜，
  给 1 次体验即可；
- 单一计数器下，用一次润色也会吃掉一次「生成」额度，用户会认为产品在偷额度。

## 决策

1. 免费额度**按功能分档**，真源是 `ai_feature_quota(user_id, feature, used)` 复合主键表；
   生成 3 次、其余辅助功能各 1 次（`lib/constants.ts` 的 `AI_GENERATE_FREE_LIMIT` /
   `AI_HELPER_FREE_LIMIT` 与 `AI_FEATURE_QUOTA` 表）。
2. 旧计数器 `user.ai_requests_used` **不再参与任何判定**，并已删除（迁移 0018）。
   存量用户的历史用量**不回填**——等于重新给满额度，作为迁移让利。
3. 扣减用单条 `INSERT ... ON CONFLICT DO UPDATE ... WHERE used < quota` 原子完成，
   并与用量流水行放在同一事务里：配额与流水要么一起成功，要么一起回滚。
4. 服务端失败（provider 5xx、schema 校验失败、流中断）退还**对应功能**的额度；
   客户端主动中断不退（这是「先占后调」要防的刷流场景）。
5. `SubscriptionStatus.requestsUsed` 与 `requestsRemaining` 必须同源（都是生成档），
   全功能明细一律走 `byFeature`。

## 后果

- 前端任何「还能用几次」的判断都必须带 `feature` 参数
  （`checkValidAiFeature(feature)`），不能再用一个全局剩余次数代替。
- 新增 AI 功能时，必须同步 `AiFeature` 联合类型、`AI_FEATURE_QUOTA` 与
  `scripts/check-ai-endpoints.mjs` 的常量清单；门禁会拦住未声明 feature 的 `chargeAiRequest`。
- 额度展示分为「生成档」与「辅助档」，定价页与门户页需要分别说明。

## 与 ADR-0001 的关系

ADR-0001 的判定分层（`lib/entitlements.ts` 单一真源、到期即回收、支付通道解耦）继续有效；
只有「单一免费计数器」部分被本 ADR 取代。
