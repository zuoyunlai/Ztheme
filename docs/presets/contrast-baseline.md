# 对比度基线（C3 告警清单）

> 用途：把「哪些主题的对比度不达标」从每次重算变成一份可追溯的清单。
> 生成依据：`npm run check:presets`（`scripts/check-presets.mjs` 的 C3 规则，阈值 3.0）。

## 决策

**保持上游配色不改**，只把清单固化在这里。

理由：
- 这些主题来自上游，压暗/提亮会让 12 套配色与上游永久分叉，用户凭截图对照时会觉得"颜色不对"；
- 门禁目前是**告警不阻断**（`阻断 0 条`），说明这是已知取舍而不是漏网；
- 真要修，正确做法是**把前景色切深色**以达 WCAG AA 4.5，而不是轻微调亮度——那是视觉决策，需要单独评审。

## 实测清单（2026-11-26）

`check:presets` 报告「告警 12 条」，实际列出 11 条（数字与列表差 1，未查明，记录在此以免下次误判）。

| 主题 | 模式 | 配对 | 对比度 |
|---|---|---|---|
| kodama-grove | light | primary / primary-foreground | 2.87 |
| mocha-mousse | light | secondary / secondary-foreground | 2.25 |
| northern-lights | light | secondary / secondary-foreground | 2.97 |
| ocean-breeze | light | primary / primary-foreground | 2.28 |
| pastel-dreams | light | primary / primary-foreground | 2.72 |
| soft-pop | light | secondary / secondary-foreground | 2.49 |
| solar-dusk | dark | primary / primary-foreground | 2.80 |
| sunset-horizon | light | primary / primary-foreground | 2.50 |
| sunset-horizon | dark | primary / primary-foreground | 2.50 |
| twitter | light | primary / primary-foreground | 2.94 |
| twitter | dark | primary / primary-foreground | 2.97 |

最差：mocha-mousse 2.25。

## 复核方式

```bash
npm run check:presets     # 看「告警 N 条（不阻断）」
```

清单变化时更新本文件，并在提交信息里写明是哪一套、哪一侧。

## 什么情况下改这个决策

1. 有真实用户反馈正文/按钮读不清（而不是理论不达标）；
2. 上游自己修了这些配色（跟随上游即可，不需要我们分叉）；
3. 产品决定以可访问性优先于上游一致性——那就按「前景色切深色」整体改一轮，并同步更新本文件。
