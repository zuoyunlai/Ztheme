# AI 风格库 Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: superpowers:executing-plans. Steps use checkbox syntax.

**Goal:** 把 AI 主题生成的风格从 3 个扩展到 20 个，新增按 minimal/modern/expressive/retro 分组的风格库弹窗，同时保留 3 个快捷 pill。

**Architecture:** 新增纯数据模块 `utils/ai/styles.ts`（20 套风格 + 分类 + 快捷 id），`utils/ai/prompts.ts` 从该模块派生现有 `PROMPTS`，新增 `StyleLibraryDialog`，AI 首页与编辑器聊天区共用。

**Tech Stack:** Next.js/React、Tailwind、现有 `ResponsiveDialog`/`PillActionButton`，不引入新依赖。

**Spec:** `docs/superpowers/specs/2026-12-06-ai-style-library-design.md`

## Global Constraints

- 不新增主题 token，不修改 AI 生成管线、schema、额度、限流。
- 风格 prompt 由本仓写中文版本，不复制 StyleKit 英文文案。
- 3 个快捷 pill 保持不变：扁平设计、极简风格、粗野风格。

---

### Task 1: 风格数据模块

**Files:**
- Create: `utils/ai/styles.ts`
- Test: `tests/ai-style-catalog.test.ts`

- [x] 定义 `AiStyleCategory`、`AiStyle`、`AI_STYLE_CATEGORIES`、`AI_STYLES`、`QUICK_STYLE_IDS`。
- [x] 写入 20 套风格，每套 prompt 明确表面色、radius、border、shadow、字体与色彩情绪。
- [x] 测试：20 套、id 唯一、分类合法、快捷 id 存在、prompt 非空且包含 token 名。

### Task 2: 派生现有 PROMPTS

**Files:**
- Modify: `utils/ai/prompts.ts`

- [x] `PROMPTS` 从 `AI_STYLES` 中取 `QUICK_STYLE_IDS` 派生，保留原有 key/结构。
- [x] `VARIANT_PROMPTS` 保持现有三条，文案不变。

### Task 3: 风格库弹窗

**Files:**
- Create: `components/editor/ai/style-library-dialog.tsx`

- [x] 使用 `ResponsiveDialog` 展示四类分组；每类一个标题 + 卡片网格。
- [x] 卡片显示 label + summary；点击调用 `onSelect(prompt)` 并关闭。
- [x] 移动端单列/双列，桌面三列；可滚动，不超出视口。

### Task 4: 接入两个入口

**Files:**
- Modify: `app/ai/components/suggested-pill-actions.tsx`
- Modify: `components/editor/ai/closeable-suggested-pill-actions.tsx`
- Modify: `components/editor/ai/no-messages-placeholder.tsx`

- [x] 增加“更多风格”pill，打开 `StyleLibraryDialog`（编辑器无消息态在“微调”tab 顶部提供入口）。
- [x] 选择后走现有 `handleSetPrompt`（`createCurrentThemePrompt`）。
- [x] 生成中禁用。

### Task 5: 验收

- [x] `npm run test`（含新测试）
- [x] `npm run verify`
- [x] `NEXT_DIST_DIR=.next-audit npm run build`
- [x] 浏览器确认：AI 首页与编辑器都能打开弹窗、点击风格后发送 prompt。
