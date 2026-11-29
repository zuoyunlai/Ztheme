# 公开审计页规格（Public Audit）

2026-11-29。范围：主题审计页 `/themes/<id>/audit`、徽章端点
`/r/themes/<id>/badge`、主题页入口。本文只描述「把现有判定结果公开、可分享、可嵌入」，
不新增任何阈值或第二套判定算法。

> 前置事实：`verifyTheme()` 已经在主题详情页跑过一次，但结果只落在「已验证」徽章的
> tooltip 和管理页弹窗里（`utils/theme-verified.ts`、`utils/verification-summary.ts`、
> `app/settings/components/theme-card.tsx`）。审计页不是再做一个校验器，而是给这份结果
> 一个**可分享的地址**和**可嵌入的徽章**。

---

## 1. 目标与非目标

### 1.1 目标

1. 任何人拿到一个主题链接，都能看到「它为什么通过 / 为什么没通过」的分项依据，而不是一个布尔值。
2. 提供一张可贴进 README 的 SVG 徽章，让验证结果离开本站也能传播。
3. 审计页上的每个结论都能被第三方复现：给出契约来源、`boundary`、配对数量与 CLI 命令。
4. 判定口径与现有徽章**完全一致**：`verifyTheme(...).ok`，不得另立标准。

### 1.2 非目标

- 不新增 JSON API。`GET /r/themes/<id>/rules` 已经返回 `verified / apca / assertions /
  assertionResults / constraints / checks / lifecycle`，审计页服务端直接复用同一批函数，
  外部与 agent 继续用 `/rules`。
- 不做社区列表「仅看已验证」筛选（需要批量计算与排序，另立 spec）。
- 不做审计历史/趋势（版本历史已有，趋势属另一个产品）。
- 不做「审计报告 Markdown 导出」；规格卡与 `/r/themes/<id>/card` 已覆盖 agent 场景。
- 不把 APCA 纳入 `verified` 判定（见 §6 开放问题）。

---

## 2. 页面路由与取数

### 2.1 路由

| 路径 | 类型 | 说明 |
|---|---|---|
| `/themes/<themeId>/audit` | 页面 | 公开审计页 |
| `/r/themes/<id>/badge` | SVG | 可嵌入徽章 |

`<id>` 同时接受内置预设 slug（经 `resolveSlug`）与数据库主题 id，与 `/r/themes/[id]/rules`
的取数顺序保持一致：

1. `defaultPresets[resolveSlug(id)]` 命中 → 内置预设，`origin = "内置预设"`，`source = curated`。
2. 否则 `getViewableTheme(id)` → 用户/社区主题，`origin = "用户/社区主题"`，`source = derived`。
   未发布且非本人抛 `ThemeNotFoundError`，按**不存在**处理（不返回 403，避免存在性探测）。

页面使用 `getViewableTheme`（本人可看自己的草稿）；徽章使用 `getPublicTheme`（只认已发布），
原因见 §5.3。

### 2.2 渲染与缓存

- 页面：`export const dynamic = "force-dynamic"`。主题可随时保存，不能吃构建期快照。
- 徽章：内置预设与已发布主题 `cache-control: public, max-age=300, s-maxage=3600,
  stale-while-revalidate=86400`；判定是纯 CPU 函数，单次毫秒以下，不需要更重的缓存层。

### 2.3 404 语义

- 页面：在同步位置调用 `notFound()`（不要在 `generateMetadata` 或 promise 的 catch 里调，
  沿用 `app/themes/[themeId]/page.tsx` 的注释与写法）。
- 徽章：不存在的 id、私有主题一律 `404`，`content-type: text/plain`，空 body。
  不返回「红色失败徽章」——那会把 404 和真失败混成一种视觉。

---

## 3. 数据层：一份判定，两种输出形态

### 3.1 对比度明细（对 `utils/contrast-check.ts` 的最小改动）

现状 `evaluateThemeContrast()` 只返回三个字符串桶，审计页需要「配对 / 比值 / 阈值 / 结论」表格。
做法是**同一个循环多产出一份结构化结果**，不做第二套算法：

```ts
export type ContrastOutcome = "pass" | "warn" | "fail" | "unknown" | "skip";

export type ContrastItem = {
  scope: "light" | "dark" | `brand:${string} light` | `brand:${string} dark`;
  fg: string;              // 令牌名，如 "primary"
  bg: string;              // 令牌名，如 "primary-foreground"
  ratio: number | null;    // 解析失败为 null
  min: number;
  boundary: number;
  outcome: ContrastOutcome;
  reason?: string;         // unknown / skip 的原因
};

export function evaluateThemeContrastDetailed(
  styles: StylesLike,
  pairs: ContrastPair[],
  boundary?: number
): { report: ContrastReport; items: ContrastItem[] };
```

- `evaluateThemeContrast()` 改为委托 detailed 并只返回 `report`，**签名与三个桶的字符串格式
  逐字不变**（`<scope> <fg>/<bg>=<ratio> < min（正文级）` 等，见现有 `evaluateSets`）。
- `skip` 仅用于「该档一个令牌都没声明」；只声明一半仍进 `unknown`。页面默认折叠 `skip`。
- 新增强制回归测试：同一组输入下，旧实现的桶内容与新实现逐条相等（`tests/contrast-detailed.test.ts`）。

### 3.2 审计报告组装（新增 `utils/theme-audit.ts`）

只做组装、排序与措辞，不定义阈值：

```ts
export type AuditBadgeState = "verified" | "unverified" | "failing";

export type AuditReport = {
  slug: string;
  label: string;
  origin: string;
  verified: boolean;                 // = verifyTheme(...).ok
  badgeState: AuditBadgeState;
  contrast: {
    ok: boolean;
    fails: string[];
    warns: string[];
    unknown: string[];
    items: ContrastItem[];
  };
  apca: { advisory: true; findings: ApcaFinding[] };
  rules: {
    ok: boolean;
    basis: "curated" | "derived";
    results: RuleAssertionResult[];
    constraints: { text: string; level: "hard" | "advisory" }[];
  };
  cjk: CjkReport;
  inputs: { boundary: number; pairCount: number; lifecycle: ReturnType<typeof lifecycleOf> };
};

export function assembleAudit(input: {
  slug: string;
  label?: string;
  origin: string;
  source: "curated" | "derived";
  styles: StylesLike;
}): AuditReport;
```

实现约束：

- `verified`、`contrast.ok`、`rules.ok`、`cjk` 全部取自 `verifyTheme()`，**不重新推导**。
- `rules.results` 用与 `verifyTheme` 相同的断言来源：
  `rules.assertions ?? assertionsFor(rules, styles)`，再 `evaluateAssertions()`。
  如两者结论不一致，以 `verifyTheme` 的 `rules.failed` 为准，并补一条单测锁死一致性。
- `contrast.items` 来自 `evaluateThemeContrastDetailed(styles, PRESET_CHECKS.pairs, PRESET_CHECKS.boundary)`。
- `badgeState`：
  - `verified`：`verified === true`；
  - `unverified`：`verified === false` 且 `contrast.unknown.length > 0`（有判不了的东西）；
  - `failing`：其余。
- 排序：`light` → `dark` → 品牌按 id 字典序 → 每个 scope 内按 `PRESET_CHECKS.pairs` 原顺序。
  排序必须稳定，便于页面与测试比对。

---

## 4. 页面结构与输出契约

### 4.1 结构（自上而下）

1. **头部**
   - 主题名 + slug + 来源（内置预设 / 用户社区主题）。
   - 结论条：`已验证` / `有问题` / `无法完全判定`，带图标与文字（不能只靠颜色）。
   - 操作：返回主题页、在编辑器中打开、复制徽章。
2. **四项检查卡**
   | 区块 | 依据 | 是否计入 `verified` |
   |---|---|---|
   | 对比度（WCAG） | `contrast.fails / warns / unknown` + 明细表 | 是（`unknown` 视为未通过） |
   | 规则断言 | `rules.results` + hard / advisory 约束 | 是 |
   | CJK 字体回退 | `cjk.checks` | 是 |
   | APCA | `apca.findings` | **否**，明确标注「补充检查」 |
   规则 leg 必须显示 `basis`：`derived` 时写「该主题没有人工断言，规则由令牌派生，只能证明与自身令牌一致」，不得写成「通过」。
3. **对比度明细表**
   列：范围（亮/暗/品牌）、前景、背景、实测比值、阈值、结论。
   `unknown` 单独着色并在行内给原因；`skip` 默认折叠在「未声明的配对」里。
4. **复现区**
   - 契约：`data/preset-checks.json`（`boundary`、配对数量）。
   - 命令：`ztheme check --file <your.css> --rules <slug>`。
   - 链接：`/r/themes/<id>/rules`。
   - 计算时间（UTC ISO）。
5. **嵌入区**
   - 徽章预览（`<img>` 指向 `/r/themes/<id>/badge`）。
   - Markdown 片段 + 复制按钮（client 小组件）。

### 4.2 文案

新增页面与组件沿用主题页周边的**中文硬编码**风格（现有 `theme-view.tsx`、
`verification-summary.ts` 均如此），不强行引入未落地的 i18n 体系；待全站 i18n 统一迁移时
再整体抽 key。所有新增 JSX 文本必须含中文或进入 `scripts/i18n-allowlist.json`，
保证 `i18n:scan:strict` 不回归。

---

## 5. 徽章端点契约

### 5.1 查询参数

| 参数 | 取值 | 默认 | 说明 |
|---|---|---|---|
| `label` | ASCII 1–32 字符，`[A-Za-z0-9 ._/-]` | `ztheme` | 不合法时**回落默认**，不报错 |
| `style` | `flat` / `flat-square` | `flat` | 其他值按 `flat` |

不允许 `link` 参数（避免开放重定向），徽章链接固定指向审计页。

### 5.2 输出

- `content-type: image/svg+xml; charset=utf-8`。
- SVG 必须包含 `role="img"`、`<title>`、`<desc>`，`<title>` 写清三态与依据：
  - `verified`：`ztheme: verified（对比度、规则、CJK 三项通过）`
  - `unverified`：`ztheme: unverified（存在无法判定的配对，不计为通过）`
  - `failing`：`ztheme: failing（对比度或规则未通过）`
- 三态文案与颜色：

  | state | message | 颜色 |
  |---|---|---|
  | `verified` | `verified` | `#4c1` |
  | `unverified` | `unverified` | `#dfb317` |
  | `failing` | `failing` | `#e05d44` |

  徽章**不宣称** WCAG/APCA 认证，只表达本站的三项判定结论。
- 宽度：左段 `6.2 * label.length + 10`，右段按固定 message 查表，四舍五入取整；
  使用等宽字体栈 `ui-monospace, SFMono-Regular, Menlo, monospace`。
- 所有文本节点必须转义 `& < > " '`。`label` 在白名单校验之外，额外拒绝与三态 message
  相同的文案（避免伪造 `ztheme: verified` 外观）。

### 5.3 可见性硬约束

- 徽章**只对公开可读的主题**开放：内置预设，或 `getPublicTheme(id)` 命中（已发布）。
- 私有主题（仅本人可见）→ `404`。原因：SVG 请求无法携带 Bearer；把它做成 200 会让任何
  人用 `<img>` 探测他人草稿是否存在，且徽章一旦贴出就是永久公开。
- 判定仍用 `verifyTheme`，不因「公开」放宽任何标准。

### 5.4 实现位置

- 纯函数：`utils/audit-badge.ts`（`renderAuditBadgeSvg`、`sanitizeBadgeLabel`），可单测。
- 路由：`app/r/themes/[id]/badge/route.ts`，只负责取数、404、缓存头与 Content-Type。

---

## 6. 入口改动

`components/theme-view.tsx`：

1. 现有「已验证」徽章改为链接：`<Link href={`/themes/${theme.id}/audit`}>`，保留 tooltip。
2. 未通过时也必须有入口：在操作区新增「检查报告」按钮（outline），文案不写「审计」以外的
   营销词，指向同一页面。
3. 入口不得依赖 `verification.ok` 才出现——否则最需要看报告的人看不到入口。

可选（P1，不阻塞验收）：`app/settings/components/theme-card.tsx` 的验证弹窗底部加
「查看完整报告」链接。

---

## 7. SEO 与可访问性

- 审计页 `robots: { index: false, follow: true }`；数据库主题额外设置
  `alternates.canonical = "/themes/<id>"`。
  理由：与主题页高度重复，先把它当作「可分享的工具页」，不参与搜索竞争；
  内置预设是否允许索引留作开放问题（§9）。
- 不加入 `app/sitemap.ts`。
- 可访问性：
  - 三态用「图标 + 文字」，不只靠颜色；
  - 表格使用语义化 `<table>`，比值列右对齐；
  - 复制按钮可键盘聚焦，成功后用 `aria-live="polite"` 提示「已复制」；
  - 徽章 `<img>` 必须有 `alt`（同 `<title>` 文案）。

---

## 8. 验收

### 8.1 命令

```bash
npm run verify:full
```

### 8.2 手工冒烟（dev，端口 3001）

| # | 操作 | 期望 |
|---|---|---|
| 1 | `GET /themes/<publishedId>/audit` | 200；含「对比度」「规则」「CJK」「APCA」四个区块 |
| 2 | `GET /themes/<privateId>/audit`（未登录） | 404 |
| 3 | `GET /r/themes/modern-minimal/badge` | 200，`image/svg+xml`，含 `verified` |
| 4 | `GET /r/themes/mocha-mousse/badge` | 含 `failing` 与 `#e05d44` |
| 5 | `GET /r/themes/<privateId>/badge` | 404，`text/plain` |
| 6 | `GET /r/themes/modern-minimal/badge?label=%3Cscript%3E` | label 回落 `ztheme`，输出不含 `<script` |
| 7 | `GET /r/themes/modern-minimal/badge?style=flat-square` | `rect` 无圆角 |
| 8 | 主题页点「检查报告」 | 进入审计页；未通过主题也能进入 |

### 8.3 自动化测试

- `tests/contrast-detailed.test.ts`：新旧桶字符串逐字一致；`items` 中
  `fail + warn + unknown` 数量与三个桶长度分别相等；`skip` 不计入。
- `tests/theme-audit.test.ts`：固定 styles 下 `verified` 与 `verifyTheme().ok` 一致；
  `badgeState` 三态映射正确；排序稳定。
- `tests/audit-badge.test.ts`：三态颜色/文案；label 白名单与转义；`flat-square` 分支；
  非法 label 回落。

---

## 9. 开放问题

1. **APCA 是否纳入 `verified`**：当前只作补充检查。纳入会改变既有徽章语义，需产品决策，
   本次不做。
2. **内置预设的审计页是否允许索引**：42 个页面结构相同，可能被判重复内容；建议先
   `noindex`，有真实搜索需求再单独评估。
3. 是否需要 CLI 侧 `ztheme audit --badge` 直接产出同一 SVG（复用纯函数即可，非本次范围）。

---

## 10. 风险与反方

| 风险 | 处置 |
|---|---|
| 审计页只是主题页子集，白做一次 | 它的独有值是「可分享地址 + 可嵌入徽章 + 可复现命令」；不做徽章就等于不做 |
| 徽章被当成官方认证 | 三态文案只陈述本站判定；`<title>` 写明依据；规则 leg 是 `derived` 时页面必须如实标注 |
| 新增第五份判定实现 | 禁止；`detailed` 只扩输出结构，阈值全部来自 `PRESET_CHECKS`，并用回归测试锁格式 |
| 私有主题经徽章泄漏 | 徽章只走 `getPublicTheme`，私有一律 404 |
| SVG 注入 | 文本全转义 + label 白名单 + 拒绝与三态同文案 |
| 每次请求重复计算 | 纯函数毫秒以下；徽章加 `s-maxage`；不做提前优化 |

---

## 11. 落地顺序

1. **M1 数据层**：`evaluateThemeContrastDetailed` + `utils/theme-audit.ts` + 两份单测。
2. **M2 徽章**：`utils/audit-badge.ts` + `app/r/themes/[id]/badge/route.ts` + 单测。
3. **M3 页面**：`app/themes/[themeId]/audit/page.tsx` + 展示组件 + 复制小组件。
4. **M4 入口与验收**：`theme-view.tsx` 入口、`verify:full`、§8.2 冒烟。

每一步独立可提交；M1 合并前 `verify:full` 必须全绿。
