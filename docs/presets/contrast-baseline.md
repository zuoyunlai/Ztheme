# 对比度基线（C3 分档）

> 用途：把「哪些主题对比度不够」从每次重算变成一份**能指导动作**的清单。
> 生成依据：`npm run check:presets`（`scripts/check-presets.ts`）。
> 当前状态（2026-12-04）：**C3-a 0 条 / C3-b 0 条**，42 套预设全部达标，台账为空。

## 2026-12-04 的口径变更

本仓不再跟随上游配色，契约也一并扩宽：

- 契约从 5 组扩到 **11 组**（`data/preset-checks.json` v2），另加 4 组非文本 1.4.11 的 advisory。
- 40 套预设共 **144 处色值调整**（`scripts/fix-preset-contrast.ts --check` 可复现）：
  `muted-foreground` 改字色 35 处、彩面压深 103 处、`primary`/`secondary` 改字 6 处。
- 站点默认主题（`config/theme.ts`）同步修正：`muted-foreground` 0.556→0.547、
  dark `destructive` 0.704→0.581。
- 2026-11-26 那份「C3-b 6 条刻意保留上游」的决策**作废**，这 6 条已并入本轮修完。

## 规则到底在查什么

11 组配对分两档（`data/preset-checks.json` 的 `tiers`）：

| 档位 | 阈值 | 配对 |
|---|---|---|
| `text`（1.4.3 小文本） | 4.5 | `background/foreground`、`card/card-foreground`、`popover/popover-foreground`、`muted-foreground/muted`、`accent-foreground/accent`、`destructive-foreground/destructive`、`sidebar-foreground/sidebar`、`sidebar-primary-foreground/sidebar-primary`、`sidebar-accent-foreground/sidebar-accent` |
| `control`（1.4.3 大字 / 1.4.11 控件标签） | 3.0 | `primary/primary-foreground`、`secondary/secondary-foreground` |

两档都进 `verified`。另有 4 组**非文本** advisory（`input-boundary`、`ring-focus`、
`primary-surface`、`destructive-surface`），用「3:1 填充 **或** 3:1 边框」的或逻辑，
**只告警、不进 verified**——1.4.11 判的是控件能否被识别，不是每根发丝线都要 3:1。

APCA（C3-c）仍是第二道门，只告警。当前 113 条，全部是「WCAG 过、感知不足」的 dark 模式配对。

## 分档计数怎么读

```
C3-a  正文级 < 4.5 / 控件级 < 2.6      → 建议修（门禁仍不阻断，但徽章会掉）
C3-b  控件级 2.6–3.0                   → 边界
C3-c  APCA |Lc| 不足                   → 只告警
C3-n  非文本 1.4.11 未达 3:1           → 只告警
C3-u  无法判定（color-mix / 半透明）    → 不算通过
```

## 修色怎么选（改这一处的人先看这段）

`scripts/fix-preset-contrast.ts` 的策略，不是随便压：

- **白字按钮族**（`destructive`、`sidebar-primary`）：压**底色**。保住白字惯例，
  否则 42 个危险按钮会集体变黑字。
- **其余彩面 / 中性底**：比较「改字色」与「改底色」的 OKLCH L 位移，取更小的一侧。
  一刀切压底会把浅色主题的 hover 面（例如 `twitter` 的 `accent`）翻成黑块。
- 目标值带 0.01 余量，且以写进文件的 hex 复算，避免 8 位取整后掉回阈值以下。

## 复核方式

```bash
npm run check:presets
# 期望：C3-a 0 条 / C3-b 0 条 / C3-c 113 条 / C3-n 111 条 / C3-u 0 条
node --import tsx scripts/fix-preset-contrast.ts --check
# 期望：0 处改动（幂等），修不动 0 处
```

契约变化时更新本文件，并在提交信息里写明是哪一档、动了多少处。

## 对外口径（不许含糊）

- **可以说**：正文、卡片、弹层、侧栏与按钮标签共 11 组配对按 WCAG 阈值检查，42 套预设全部达标；
  非文本边界另有 advisory 明细。
- **不能说**：「所有主题符合 WCAG AA」。我们只覆盖颜色对比度，键盘、焦点、ARIA、
  语义这些由真机 axe 审计负责（见 `docs/superpowers/specs/2026-12-04-ztheme-a11y-complete-design.md`）。
- 检查器给的是**数值与提示**，不是合规认证。

## 什么情况下改这个决策

1. 契约再扩（例如把 `card/background` 纳入非文本档）——先算存量影响，再决定是否修主题；
2. 有真实用户反馈按钮/徽章读不清；
3. 决定引入真机审计结果作为 verified 的一部分——那是另一个批次，不在本轮。
