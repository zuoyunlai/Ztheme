# ztheme audit --fix（批次 B 第二刀）实施计划

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** `ztheme audit --fix` 把现有建议落成可审阅的 patch；默认只打印 diff，`--write` 才写盘。

**Architecture:** 扫描时就在 finding 上算出 `fix: { start, end, text }`（绝对偏移 + 替换文本），扫描结束后按文件分组、从后往前应用（避免偏移漂移）。diff 用逐行比较生成——所有替换都不增删换行，两个版本行号一一对应，因此不需要 LCS。CLI 只负责读文件、打印/写盘、写后重扫。

**Spec:** `docs/specs/ztheme-audit-MVP.md` §14（本刀新增）

## Global Constraints

- 零依赖；不引入 AST。
- 默认 dry-run；`--write` 才落盘。
- 只修「有 suggestion」的 finding；`no-hardcoded-color` 永不自动修（TS 常量里塞 `var()` 是错的）。
- `style` 修复只处理**纯颜色值**，不碰 `boxShadow` 这类组合值。
- 近似色（ΔE ≥ 2）与就近取整必须在输出里标 `near`，单独列出。
- 现有 JSON 只加字段，`schemaVersion` 仍为 1。

## Review Focus

1. 同一行多个命中 —— 期望全部修对，偏移不串位。
2. 两个 fix 区间重叠 —— 期望跳过后者，不产生坏代码。
3. CRLF 文件 —— 期望只改命中片段，其余字节不动。
4. `--write` 不带 `--fix` —— 期望退出码 2，而不是静默写盘。
5. 修完仍有不可修命中 —— 期望写后重扫并如实报告剩余数量。

---

### Task 1: fix 引擎（`cli/fix.mjs`）

**Files:** Create `cli/fix.mjs`; Test `tests/fix.test.ts`

**Interfaces:**
- `applyFixes(text: string, fixes: { start: number, end: number, text: string }[]): string`
- `diffLines(file: string, before: string, after: string, context?: number): string`

- [ ] Step 1: 写失败测试——倒序应用、重叠跳过、无变化返回空串、diff 含 `--- a/` 与 `@@`。
- [ ] Step 2: 跑 `node --import tsx --test tests/fix.test.ts` 确认失败。
- [ ] Step 3: 实现两个函数（逐行比较；改动行按 `context*2+1` 合并成 hunk）。
- [ ] Step 4: 跑测试确认通过。
- [ ] Step 5: 提交 `feat(cli): fix 引擎与逐行 diff`。

### Task 2: 扫描产出 fix 区间

**Files:** Modify `cli/audit.mjs`; Test `tests/audit-fix.test.ts`

- [ ] Step 1: 写失败测试——`rounded-[20px]` 的 fix 是整段 `rounded-[20px]` → `rounded-lg`；`bg-[#3b82f6]` → `bg-primary`；`style={{ color: "#666" }}` 的 fix 只覆盖 `#666` 且替换为 `var(--muted-foreground)`；`boxShadow` 不可修；无 suggestion 时 `fix === null`。
- [ ] Step 2: 跑测试确认失败。
- [ ] Step 3: `suggestColorMatch` 返回 `{ suggestion, distance }`；`addFinding` 接受 `fix` 并写进 finding；两类尺寸与两类颜色都产出区间。
- [ ] Step 4: 跑 `tests/audit-*.test.ts` 全绿（旧例不得变）。
- [ ] Step 5: 提交 `feat(cli): finding 携带可应用区间`。

### Task 3: CLI `--fix` / `--write`

**Files:** Modify `cli/ztheme.mjs`; Test `tests/cli-fix.test.ts`

- [ ] Step 1: 写失败测试——dry-run 打印 diff 且文件未变；`--write` 后文件变成 `rounded-lg`；`--write` 不带 `--fix` 退出 2；`--fix --json` 的 `fixes` 数组带 `confidence`。
- [ ] Step 2: 跑测试确认失败。
- [ ] Step 3: 接线：按文件分组、读文本、`applyFixes`、`diffLines`；`--write` 后重扫并打印剩余；`near` 单独列。
- [ ] Step 4: 跑 `tests/cli-*.test.ts` 全绿。
- [ ] Step 5: 提交 `feat(cli): audit --fix 与 --write`。

### Task 4: 打包与文档

**Files:** `cli/package.json`（0.0.8、files 加 `fix.mjs`）、`cli/README.md`、spec §14、报告台账

- [ ] Step 1: `npm pack --dry-run` 确认包含 `fix.mjs`。
- [ ] Step 2: 文档写清「默认不写、near 标注、`no-hardcoded-color` 不修」。
- [ ] Step 3: `tsc` / ESLint / `check:eol` / 全量 `npm test`。
- [ ] Step 4: 提交；发布后同步 workflow 的版本号。
