# Ztheme 最小漏斗事件规格（M0，2026-12-27）

> 目的：回答「访客 → 编辑 → 保存/导出/验证 → CLI/DSH 导入 → 7 日回访；AI 免费 → 付费」这条漏斗每一段有没有数。
> 现状：PostHog 已按需接入（`lib/posthog.ts`：仅生产环境且配置 `NEXT_PUBLIC_POSTHOG_KEY` 时初始化；未配置时 `posthog.capture` 为空操作，不外发请求）。本规格只补缺口、不新建埋点系统、不引入新依赖。

## 1. 原则

- **最小面**：能算漏斗即可，不做全站行为追踪。
- **不传敏感内容**：只传事件名、来源类型（`editorType`）、预设 slug、计数等；不传令牌值、主题样式、提示词、生成结果、用户输入、页面文本。
- **无 key 即空操作**：开发环境/未配置 PostHog 时不上报；不影响功能。
- **服务端事实优先**：付费、订阅、订单、额度这类事件以数据库/现有支付记录为准，不靠客户端埋点补账。
- 事件名与既有事件保持同一风格；新增事件在代码中就地注释用途。

## 2. 漏斗与事件映射

| 漏斗阶段 | 事件 | 触发点（文件） | 状态 |
|---|---|---|---|
| 访客 | PostHog 自动 pageview；关键落地页 `PageViewBeacon`：`CLI_PAGE_VIEWED`、`COMMUNITY_VIEWED`、`PRICING_VIEWED`、`AUDIT_VIEWED`、（已发布的主题页） | `components/page-view-beacon.tsx` 及 `app/(zh)/cli`、`community`、`pricing`、`themes/[themeId]` 等页面 | 既有 |
| 访客 → 编辑 | **`EDITOR_VIEWED`**（`editorType:"theme"`, `preset` slug 或 null） | 新增：`components/editor/editor-funnel-beacon.tsx`（挂在 `components/editor/editor.tsx`），进入编辑器时一次 | **M0 新增** |
| 编辑 | **`THEME_EDITED`**（`editorType:"theme"`） | 同上：订阅 `useEditorStore`，本次进入后 `history.length` 首次增长时记一次（同次进入不重复） | **M0 新增** |
| 保存 / 创建主题 | `CREATE_THEME`（`theme_id`, `theme_name`） | `hooks/use-dialog-actions.tsx` `saveTheme` | 既有 |
| 发布（社区供给） | `PUBLISH_THEME`（`themeId`, `tagCount`） | `components/editor/action-bar/components/publish-button.tsx` | 既有 |
| 分享 | `SHARE_THEME`（`theme_id`, `theme_name`, `is_saved`） | `hooks/use-dialog-actions.tsx` | 既有 |
| 导出 | `COPY_CODE`、`COPY_REGISTRY_COMMAND`（经 `captureCopyEvent`，带 `editorType/preset/colorFormat/tailwindVersion`）；`OPEN_IN_V0`；社区卡片 `THEME_CARD_DOWNLOADED` | `components/editor/code-panel.tsx`、`hooks/use-dialog-actions.tsx`、社区卡片 | 既有 |
| 验证 / 审计 | `AUDIT_VIEWED`（`slug`） | `app/(zh)/themes/[themeId]/audit/page.tsx` 的 `PageViewBeacon` | 既有 |
| AI 使用 | `ENHANCE_PROMPT_START / FINISH / CANCEL / ERROR`；**`AI_THEME_GENERATED`**（`editorType:"theme"`，`data.status === "ready"` 时记一次 = 成功产出一套主题） | 既有：`hooks/use-ai-enhance-prompt.ts`；新增：`hooks/use-chat-context.tsx` 的 `onData` | **M0 新增**（AI 成功产出） |
| AI 免费 → 付费 | 站内没有订单/支付埋点；用现有订阅/订单/额度记录的数据库口径（免费额度用尽 → 购买 / 积分包）。免额度耗尽时的购买弹窗代码见 `hooks/use-chat-context.tsx` 的 `SUBSCRIPTION_REQUIRED` 分支 | `db/`、支付记录 | **不在本规格新增埋点**：以服务端事实为准 |
| CLI 使用 | （无：CLI 目前无遥测） | `cli/` | **未覆盖（本周期不做）**：按 `docs/plans/…产品实施方案` 的隐私约束，CLI 遥测需显式 opt-in，另行设计 |
| DSH 导入 | （无：导入发生在 `dsh-zhuoer-theme` 插件侧） | 插件仓库 | **不在本仓库**；ztheme 侧只做兼容口径与导入冒烟（`npm run check:dsh-import`），不做用户级追踪 |
| 7 日回访 | 由 PostHog 按 person/device 计算留存（已登录用户经 `auth-dialog-wrapper.tsx` 的 identify） | PostHog 内置 | 无需新增事件 |

## 3. 本轮代码改动（M0）

| 文件 | 改动 |
|---|---|
| `components/editor/editor-funnel-beacon.tsx` | 新增：`EDITOR_VIEWED`（进入时一次）+ `THEME_EDITED`（首次真实编辑一次）；try/catch，不阻塞渲染；无 key 无外发 |
| `components/editor/editor.tsx` | 挂载 `<EditorFunnelBeacon />`（零渲染） |
| `hooks/use-chat-context.tsx` | `data-generated-theme-styles` 且 `status === "ready"` 时 `posthog.capture("AI_THEME_GENERATED", { editorType: "theme" })` |

## 4. 在 PostHog 里看什么（配置好 key 之后）

1. **漏斗**：`EDITOR_VIEWED → THEME_EDITED → CREATE_THEME → COPY_CODE`（或 `AUDIT_VIEWED`）；按 `preset` 拆分可看「从哪套预设开始」。
2. **AI 漏斗**：`ENHANCE_PROMPT_START → ENHANCE_PROMPT_FINISH`（提示词润色）；`AI_THEME_GENERATED` 作为成功产出计数，配合服务端额度/订阅记录看免费额度耗尽后的购买转化。
3. **留存**：按 PostHog 的 Retention 看 7 日/30 日回访（未登录为设备维度）。
4. **落地页**：`CLI_PAGE_VIEWED`、`PRICING_VIEWED`、`COMMUNITY_VIEWED`、`AUDIT_VIEWED`。

## 5. 验收（本轮）

- `EDITOR_VIEWED`、`THEME_EDITED` 在源码中存在且只在真实进入/首次编辑后触发；拖动滑块同一次进入不刷 `THEME_EDITED`。
- `AI_THEME_GENERATED` 只在 `status === "ready"` 的 `data-generated-theme-styles` 上触发，不把请求失败算作产出。
- 未配置 `NEXT_PUBLIC_POSTHOG_KEY` 时（开发环境/自托管）不产生任何外发请求（沿用 `lib/posthog.ts` 既有行为）。
- 不新增依赖项，不新增环境变量。
