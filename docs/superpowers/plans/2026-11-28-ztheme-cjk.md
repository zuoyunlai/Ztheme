# Ztheme CJK 就绪与 verified 徽章（批次 C 第一刀）实施计划

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** 42 套预设的字体栈都带显式中文回退；`/r/themes/<slug>/rules`、`/r/themes/index.json` 与主题页能给出「对比度 + 规则 + CJK」三项的判定依据与徽章。

**Architecture:** 判定与修数据分开：`utils/preset-fonts.ts` 在预设定义处统一补齐 CJK 回退（纯函数、不改手写源文件里的字符串），`utils/cjk-check.ts` 判字体栈，`utils/theme-verified.ts` 复用已有的对比度与断言结果合成 `verified`。徽章只读这个结构，不自己算。

**Spec:** `docs/specs/ztheme-audit-MVP.md` 之外的报告批次 C；行高与 `font-display` 明确不在主题层判（主题没有这两个令牌）。

## Global Constraints

- 判定单一真源：对比度用 `summarizeThemeContrast`，规则用 `evaluateAssertions`，不另写一份。
- 解析不了的配色（`unknown`）不得算通过——`verified` 要求「无 fail 且无 unknown」。
- `index.json` 体积上限 < 8KB 有测试盯着；新增字段后必须重新测。
- 徽章只在三项都通过时出现；接口返回依据，不只返回布尔。
- 不引入新依赖。

## Review Focus

1. 字体栈里已含中文家族时 —— 期望不重复追加。
2. serif 栈配了 sans 中文回退 —— 期望判不通过（风格不匹配）。
3. 缺 `font-sans` / `font-serif` —— 期望不通过，而不是静默放过。
4. 对比度出现 `unknown` —— 期望 `verified=false`。
5. 生成物（registry / preset-index）与快照 —— 期望重生成后一致，不是手改。

---

### Task 1: CJK 判定（`utils/cjk-check.ts`）

**Interfaces:**
- `analyzeCjk(styles: { light?: Record<string, unknown>; dark?: Record<string, unknown> }): { ok: boolean; checks: { name: string; ok: boolean; detail: string }[] }`

- [ ] 写 `tests/cjk-check.test.ts`：纯拉丁栈两项都不通过；带 CJK 回退通过；serif 栈用 sans 中文回退不通过；缺 font-sans 不通过。
- [ ] 跑 `node --import tsx --test tests/cjk-check.test.ts` 确认失败。
- [ ] 实现：从 `lib/cjk-fonts` 取家族清单（CJK_FONTS + SYSTEM_CJK_FONTS + `cjkFallbackFor` 解析），按 generic（`serif` / `sans-serif`）匹配对应类别。
- [ ] 跑测试确认通过，提交。

### Task 2: 预设字体栈补齐（`utils/preset-fonts.ts`）

**Interfaces:**
- `withCjkStack(value: string, kind: "sans" | "serif"): string`
- `applyCjkFallbacks<T extends Record<string, { styles: ... }>>(presets: T): T`（返回新对象，不改入参）

- [ ] 写 `tests/preset-fonts.test.ts`：`Inter, sans-serif` → 首家族不变、含 `PingFang SC`、只有一个 `sans-serif`；已含 `PingFang SC` 不重复；serif 链含 `Songti SC`；不改入参。
- [ ] 跑测试确认失败。
- [ ] 实现：去掉尾部 generic、去重、按需加引号、追加链。
- [ ] 在 `utils/theme-presets.ts` 末尾把 `defaultPresets` 包一层（源对象改名 `RAW_PRESETS`）。
- [ ] 写一条测试：42 套全部 `analyzeCjk().ok === true`。
- [ ] 跑测试确认通过，提交。

### Task 3: `verified` 合成（`utils/theme-verified.ts`）

**Interfaces:**
- `verifyTheme(slug: string, label: string, styles): { ok: boolean; contrast: {...}; rules: {...}; cjk: {...} }`

- [ ] 写 `tests/theme-verified.test.ts`：42 套全部 ok；造一个 `background: "color-mix(...)"` 的样本 → ok=false 且 `contrast.ok=false`。
- [ ] 跑测试确认失败。
- [ ] 实现：复用 `getPresetRules` / `assertionsFor` / `evaluateAssertions` / `summarizeThemeContrast` / `analyzeCjk`。
- [ ] 跑测试确认通过，提交。

### Task 4: 接口与徽章

- [ ] `/r/themes/[id]/rules` 响应增加 `cjk` 与 `verified`（预设分支与 DB 分支都要）。
- [ ] `buildThemeIndex` 每项增加 `verified: boolean`；跑 `tests/theme-index.test.ts` 确认仍 < 8KB。
- [ ] 主题页把 `verifyTheme` 结果传给 `ThemeView`，在标题旁渲染徽章（`title` 写三项依据）。
- [ ] 新增/更新测试；提交。

### Task 5: 生成物与文档

- [ ] `npm run generate-theme-registry`、`npm run gen:preset-index`（或 `check:catalog` 触发的生成）。
- [ ] `npm run check:catalog`、`npm run check:presets`、`npm run check:rules` 全绿。
- [ ] `tsc`、ESLint、EOL、全量 `npm test`。
- [ ] 报告台账加一行；spec 或报告写清「行高与 font-display 属于项目侧，不在主题层判」。
