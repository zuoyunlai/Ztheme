---
name: ztheme
description: 用 Ztheme 主题库（42 套 shadcn/ui 兼容主题）给项目换配色与圆角。当用户说「用某套主题」「换成 X 风格的配色」「按某个主题改一下 CSS 变量」，或需要挑一套配色时使用。主题以纯 HTTP 提供，不需要安装任何 CLI 或 MCP。
---

# Ztheme 主题套用

## 何时用

- 用户点名某个主题（如「用 mocha-mousse」）或描述风格（「暖咖啡色、圆角小一点」）
- 项目已用 shadcn/ui 的 CSS 变量体系，需要换一套 token
- 需要给已有页面换配色但不想改组件结构

不确定用哪套时，先读索引再让用户挑，不要凭名字猜配色。

## 数据在哪（纯 HTTP，无需工具）

站点地址记为 `$BASE`（用户会给出，或问）。

| 用途 | 地址 |
|---|---|
| 目录索引（42 套 + 主色 + 圆角） | `$BASE/llms.txt` |
| 全量令牌（17 个变量 × 亮暗 × 42 套） | `$BASE/llms-full.txt` |
| 单套完整 JSON | `$BASE/r/themes/<slug>` |
| 单套用法规则 | `$BASE/r/themes/<slug>/rules`（constraints 里 level=hard 必守，advisory 是建议） |
| 单套规格卡（一页 Markdown，含约束与用法） | `$BASE/r/themes/<slug>/card` |

## 标准流程

1. 读 `$BASE/llms.txt` 找候选，向用户确认 slug（除非用户已点名）
2. 读 `$BASE/r/themes/<slug>`，取出 `cssVars.light` 与 `cssVars.dark`
3. 读 `$BASE/r/themes/<slug>/rules`：
   - `source: "curated"` 是人工规则，优先遵守
   - `source: "derived"` 是从令牌派生的（圆角/字体/明暗），可参考但别当圣旨
4. 把变量写进项目的 CSS：`:root` 放 light，`.dark` 放 dark
5. 若项目是 Tailwind v4，确认变量已在 `@theme inline` 里映射（shadcn v4 初始化会自带），否则类名如 `bg-background` 不会生效

## 硬性约束

- **只写 JSON 里存在的变量**，不要自造 `--xxx`
- `primary` 只有一个强调位；不要把 `primary` 当背景用
- 亮暗必须成对写入，只写一套会导致切主题时炸
- 改完必须自己核对至少一处对比度：正文/背景 ≥ 4.5:1、按钮文字/按钮底 ≥ 3:1
- 不要顺手改组件结构或间距；主题只换 token

## 常见坑

| 现象 | 原因 |
|---|---|
| 换了变量但页面没变 | 变量没进 `@theme inline`（Tailwind v4），或类名不是 `bg-background` 这类语义类 |
| 深色模式一半是旧色 | 只写了 `:root` 没写 `.dark` |
| 文字看不清 | 命中了 `constraints` 里 level=advisory 的建议（如深色底配纯黑字），或 hard 断言没过 |
| 圆角不跟着变 | 组件用的是固定 `rounded-[8px]` 而不是 `rounded-lg` |

## 输出

交付时说清三件事：用了哪个 slug、写了哪两段（`:root` / `.dark`）、核对过哪一对对比度。
