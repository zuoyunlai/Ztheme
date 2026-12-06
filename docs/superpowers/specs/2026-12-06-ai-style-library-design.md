# AI 风格库设计（2026-12-06）

## 目标

把 AI 主题生成的风格从 3 个（扁平 / 极简 / 粗野）扩展到约 **20 套**，覆盖 StyleKit 公开分类中的
`minimal / modern / expressive / retro`，同时不把首屏 pill 行撑爆。

## 非目标

- 不照搬 StyleKit 的 151 套内容或英文文案；只参考分类与风格名，prompt 由本仓写中文版本。
- 不做风格缩略图/实时预览（后续可加）。
- 不改 AI 生成管线、token schema、校验与配额。

## 交互

- 保留现有 3 个快捷 pill：扁平设计、极简风格、粗野风格。
- 新增 **“更多风格”** pill，打开风格库弹窗。
- 弹窗按四类分组，每类 4–6 套；点击一套即关闭弹窗并发送对应 prompt。
- AI 首页与编辑器聊天区共用同一个风格库组件。

## 风格清单（20 套）

| 分类 | 风格 |
|---|---|
| minimal | 极简风格、编辑杂志风、日系清新、北欧极简、侘寂 |
| modern | 扁平设计、玻璃拟态、新拟物、包豪斯、瑞士国际、苹果风 |
| expressive | 粗野风格、赛博朋克霓虹、漫画风、吉卜力、波普艺术 |
| retro | 复古终端、像素艺术、蒸汽波、装饰艺术 |

## 数据结构

新增 `utils/ai/styles.ts`：

```ts
export type AiStyleCategory = "minimal" | "modern" | "expressive" | "retro";
export type AiStyle = {
  id: string;
  label: string;
  category: AiStyleCategory;
  summary: string;  // 一句话定位，弹窗里显示
  prompt: string;   // 发给模型的完整约束
};
export const AI_STYLE_CATEGORIES: { id; label }[];
export const AI_STYLES: AiStyle[];
export const QUICK_STYLE_IDS = ["flat", "minimal", "brutalist"];
```

`utils/ai/prompts.ts` 的 `PROMPTS` 改为从 `AI_STYLES` 派生三个快捷项，保留现有导出，避免消费者改动。

## Prompt 约束

每套 prompt 固定写清：

- 表面色：background / card / popover / muted 的关系；
- 边框与圆角：`radius`、border 对比度；
- 阴影：`shadow-color / blur / opacity / offset / spread`；
- 字体：`font-sans / font-serif / font-mono` 与 tracking；
- 色彩情绪与禁止项（如不混用第三种强调色）。

不新增 token，不要求模型输出 schema 之外的字段。

## 文件

- 新增：`utils/ai/styles.ts`
- 新增：`components/editor/ai/style-library-dialog.tsx`
- 修改：`utils/ai/prompts.ts`（派生快捷项）
- 修改：`app/ai/components/suggested-pill-actions.tsx`（加“更多风格”）
- 修改：`components/editor/ai/closeable-suggested-pill-actions.tsx`（同上）
- 修改：`components/editor/ai/no-messages-placeholder.tsx`（“微调”tab 顶部加“更多风格…”，覆盖编辑器无消息态）
- 测试：`tests/ai-style-catalog.test.ts`

## 验收

- 快捷 pill 仍是 3 个；“更多风格”能打开弹窗，四类共 20 套。
- 任意一套点击后走现有 `onThemeGeneration`，不绕过身份/额度/限流。
- `npm run verify` 全绿；AI 评测与主题 schema 不受影响。
