# 对比度基线（C3 分档清单）

> 用途：把「哪些主题对比度不够」从每次重算变成一份**能指导动作**的清单。
> 生成依据：`npm run check:presets`（`scripts/check-presets.mjs` 的 C3 规则）。
> 视觉证据：[contrast-11-real-sizes.png](../assets/contrast-11-real-sizes.png)（11 条按真实字号渲染的截图）

## 规则到底在查什么

C3 查 5 组配对，前 3 组按 WCAG AA 正文级 4.5，后 2 组按「大文本 / UI 组件」3.0：

| 配对 | 阈值 | 本次结果 |
|---|---|---|
| `background` / `foreground` | 4.5 | 全部通过 |
| `card` / `card-foreground` | 4.5 | 全部通过 |
| `popover` / `popover-foreground` | 4.5 | 全部通过 |
| `primary` / `primary-foreground` | 3.0 | 见下（全部是白字压彩色底） |
| `secondary` / `secondary-foreground` | 3.0 | 见下 |

也就是说：**正文、卡片、弹层对比度全部合格**，所有问题都集中在「按钮/徽章的底色 + 白字」这一组。

## 分两档，而不是一刀切

之前把 2.97 和 2.25 报成同一件事，清单就失去了指导意义。现在按 2.6 分成两档：

### C3-a：建议修（对比度 < 2.6，5 条）

| 主题 | 模式 | 配对 | 对比度 |
|---|---|---|---|
| mocha-mousse | light | secondary / secondary-foreground | **2.25** |
| ocean-breeze | light | primary / primary-foreground | **2.28** |
| soft-pop | light | secondary / secondary-foreground | 2.49 |
| sunset-horizon | light | primary / primary-foreground | 2.50 |
| sunset-horizon | dark | primary / primary-foreground | 2.50 |

截图里能直接看出来：**mocha-mousse（米色底 + 白字）明显发灰**，ocean-breeze（绿底 + 白字）次之。这几条是真·读起来吃力。

### C3-b：边界（2.6–3.0，6 条，肉眼基本看不出）

| 主题 | 模式 | 配对 | 对比度 |
|---|---|---|---|
| kodama-grove | light | primary / primary-foreground | 2.87 |
| northern-lights | light | secondary / secondary-foreground | 2.97 |
| pastel-dreams | light | primary / primary-foreground | 2.72 |
| solar-dusk | dark | primary / primary-foreground | 2.80 |
| twitter | light | primary / primary-foreground | 2.94 |
| twitter | dark | primary / primary-foreground | 2.97 |

差 0.03 到 0.4 的组合，在 14–16px 粗体白字上视觉与达标值几乎无法区分——这就是「看不出问题」的原因。

## 为什么数值不达标但眼睛觉得行

1. **3.0 本来就是宽容阈值**：WCAG 对正文要求 4.5，3.0 只适用于大文本或非文本 UI。小号按钮标签其实连 4.5 都没到——指标不算冤枉，只是门槛不严。
2. **公式只算亮度、不算色相**：白字压饱和蓝/绿/橙，人眼有色彩对比加成，而对比度公式是纯亮度计算。
3. **短、粗、高饱和**的白字比同比例正文好读得多。

## 决策

- **C3-b（6 条）：保持上游不改。** 为了 0.03 分叉一套配色不值得，且与上游对照会"颜色不对"。
- **C3-a 里最差的两条（mocha-mousse 2.25、ocean-breeze 2.28）：应修**，但修法不是压暗底色，而是**把 `*-foreground` 换成深色**（深字压浅底），对比度可直接上 4.5 以上。
- C3-a 其余三条（2.49 / 2.50 ×2）：属边界偏下，是否同批处理取决于视觉评审，不建议机械统一。

## 附：之前「告警 12 条只列 11 条」的原因

已查明：第 12 条不是对比度，而是 **C1 提示**——

```
C1 非颜色令牌「tracking-normal（仅 light 声明）」出现在 42 套预设（继承 :root，可接受）
```

之前我的输出把 C1 和 C3 混在同一个「告警」计数里，而人工只看 C3 行，于是差了 1。现在脚本按 C3-a / C3-b / 其他提示分段输出，计数与列表一一对应。

## 复核方式

```bash
npm run check:presets
# 期望：C3-a 5 条 / C3-b 6 条 / 阻断 0 条
```

清单变化时更新本文件，并在提交信息里写明是哪一套、哪一侧、为什么跨了档。

## 什么情况下改这个决策

1. 有真实用户反馈按钮/徽章读不清（而不是理论不达标）；
2. 上游自己修了这些配色（跟随上游即可，不需要我们分叉）；
3. 决定以可访问性优先于上游一致性——那就按「前景色切深色」整体改一轮，并同步本文件与截图。
