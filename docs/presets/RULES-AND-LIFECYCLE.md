# 规则分层与预设生命周期

> 两件事，各一句话：**判不了的约束不许伪装成硬约束**；**改了 slug 不许让旧链接死掉**。

## 1. 规则为什么分两层

此前每条人工规则的 `forbidden` 是纯散文。它被 `/r/themes/<id>/rules` 原样返回给 agent，
agent 无从分辨「必须遵守」与「作者感想」。现在拆成两半：

| 字段 | 谁写 | 能不能判 | 消费方 |
|---|---|---|---|
| `assertions` | 可选；省略时由令牌派生 | 能（纯函数，无 unknown） | `check:rules`、`/rules` 的 `assertionResults`、`constraints[level=hard]` |
| `advisory` | 人工 | 不能（散文） | `constraints[level=advisory]`、CLI 的 AGENTS.md 片段 |

规则：

- `forbidden` 字段已废弃，出现即被 `check:rules` 阻断。
- 新增一个判定轴，必须同时有消费方（`promotionPolicy.newAssertionAxisRequiresConsumer`），否则不加。
- 断言只收四类：`radius-tier`、`tracking`、`dark-surface`、`light-surface`。
  刻意没做 `no-shadow`：Tailwind v4 默认就有 shadow 令牌，判不出「该不该用」。

## 2. 生命周期

`data/preset-lifecycle.json` 只登记**非默认**的条目；没有条目的 slug 一律视为 active 主键。

```json
{
  "old-slug": { "status": "deprecated", "aliases": ["older-slug"], "replacedBy": "new-slug" }
}
```

- `aliases`：旧 slug 重定向到主键，`/r/themes/<old>` 仍然 200（不复制令牌）。
- `status: deprecated`：必须给 `replacedBy` 或 `reason`，否则 `check:lifecycle` 阻断。
- `replacedBy` 指向的主题不能也是 deprecated（不做多级跳转）。

当前表为空：本仓尚未发生过 slug 改名或合并。机制已就位（`tests/preset-lifecycle.test.ts` 用合成表验证），
加条目前不需要改代码。

## 3. 目录自述

`data/catalog-summary.json` 是「现在到底有多少东西」的机器真源（42 套、253 条断言、9 条 advisory……）。
文档里要写数字时引用它，不要手抄。改源数据不重跑 `npm run gen:catalog`，`check:catalog` 会红。

### 3.1 promotionPolicy 由谁执行

`promotionPolicy` 里每条为 `true` 的策略都必须在数据里登记归属：
`$enforcedBy`（有机器执行）或 `$humanOnly`（只能靠评审人）。没有归属的会被 `check:catalog` 拦。

**但这个门禁只验证执行点「存在且接进 `npm run verify`」，不验证它「真的在管这条策略」**——
语义机器判不了。所以下面是人工核对的判据位置，改脚本或改策略时对着它检查：

| 策略 | 执行方 | 判据在哪 |
|---|---|---|
| `promptChangeRequiresEvalReapproval` | `check:ai-eval` | `scripts/eval-ai-themes.ts` 指纹比对，不一致即 exit 1 |
| `apcaThresholdChangeRequiresParity` | `check:parity` + `tests/apca.test.ts` | `scripts/check-parity.mjs`：共用 `utils/color-core.mjs` 的 APCA/WCAG 实现与 `data/apca-parity.json` 及外部锚点（106.04 / −107.88）比对 |
| `deprecatedPresetNeedsReplacedByOrReason` | `check:lifecycle` | `utils/preset-lifecycle.ts` 的 `validatePresetLifecycle`（由 `scripts/check-lifecycle.ts` 调用）：`deprecated` 必须给 `replacedBy` 或 `reason` |
| `newAssertionAxisRequiresConsumer` | **部分**：只查种类白名单 | `scripts/check-rules.ts` 的 `ASSERTION_KINDS` 会拦未知种类；但「是否真有消费方」无人校验，靠评审人 |

## 4. 相关命令

```bash
npm run gen:catalog      # 重算 catalog-summary.json
npm run check:catalog    # 比对（verify 链里跑）
npm run check:rules      # 规则分层门禁
npm run check:lifecycle  # 生命周期自洽门禁
npm run check:fonts      # 字体快照比对（--strict 才阻断）
npm run check:ai-eval    # AI 生成离线评测（--approve 重批基线）
```
