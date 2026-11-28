# Ztheme 项目规则层（批次 B 第一刀）实施计划

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** 让 `ztheme audit` 读 `.ztheme/rules.json`，把 `rounded-[20px]`、`p-[13px]` 从「任意值」升级为「违反项目声明的规则」，并给出期望值与近期替代。

**Architecture:** 新增 `cli/rules.mjs` 承担两件事：校验项目规则文件（纯函数，返回 policy/warnings/errors），以及把 Tailwind 任意尺寸映射成政策判定（纯函数）。`cli/audit.mjs` 在扫描 `*-[…]` 时先问政策：命中且合规就静默、命中且越界就出带 `policy/expected/actual` 的新规则；没声明政策才退回原有的 `no-arbitrary-size`。CLI 只负责读文件、把 errors 变成退出码 2。

**Tech Stack:** Node 18+、零依赖 ESM、`node:test` + tsx。

**Spec:** `docs/specs/ztheme-audit-MVP.md`（批次 B 小节）+ `docs/reports/Ztheme-AI开发时代价值与基础设施反哺报告-20261128.md` 批次 B

## Global Constraints

- 零运行时依赖；不引入 AST。
- 默认 `warn`；只有显式配置为 `error` 才阻断。
- 解析不了的值不静默放行：政策解析失败时退回通用规则的报告，而不是当作合规。
- 退出码：`0` 无 error；`1` 有 error 或超告警阈值；`2` 配置/文件系统错误。
- JSON 的 `file` 一律相对路径 + `/`；findings 排序稳定（file → line → column → rule → value）。
- 不复制对比度算法。

## Review Focus

1. `rounded-[7px_8px]`、`p-[calc(...)]`、`var()` —— 期望不误报、也不静默漏报。
2. 负值 `m-[-13px]` / `rounded-[-4px]` —— 期望跳过，而不是丢掉负号给出错误建议。
3. 规则声明但 severity 为 `off` —— 期望静默（用户明确关掉了）。
4. `.ztheme/rules.json` 损坏或类型错误 —— 期望退出码 2，而不是当成「没有规则」继续扫。
5. 规则让原本会被报的任意值变合规 —— 期望不再出通用 finding（规则的价值就是降噪）。

---

## 文件结构

| 文件 | 职责 |
|---|---|
| `cli/rules.mjs`（新建） | 规则文件校验 + 尺寸政策判定；纯函数，无 IO |
| `cli/audit.mjs`（改） | 扫描时先问政策；findings 增 `policy/expected/actual` |
| `cli/ztheme.mjs`（改） | 读 `.ztheme/rules.json`、错误转退出码 2、传给 audit |
| `cli/package.json`（改） | 版本 0.0.7；`files` 加 `rules.mjs` |
| `tests/rules.test.ts`（新建） | 校验与判定的单元测试 |
| `tests/audit-rules.test.ts`（新建） | auditProject 集成测试 |
| `tests/cli-rules.test.ts`（新建） | spawn CLI 的端到端测试 |
| `cli/README.md`、spec、报告 | 文档 |

---

### Task 1: 规则文件校验

**Files:**
- Create: `cli/rules.mjs`
- Test: `tests/rules.test.ts`

**Interfaces:**
- Produces: `validateRules(parsed: unknown) -> { policy: { radius: { maxRem: number } | null, spacing: { baseUnit: number } | null }, warnings: string[], errors: string[] }`
- Produces: `RULES_FILE = ".ztheme/rules.json"`

- [ ] **Step 1: 写失败测试**

```ts
import { validateRules } from "../cli/rules.mjs";

test("合法规则被归一化", () => {
  const out = validateRules({ schemaVersion: 1, radius: { maxRem: 0.5 }, spacing: { baseUnit: 4 } });
  assert.deepEqual(out.policy, { radius: { maxRem: 0.5 }, spacing: { baseUnit: 4 } });
  assert.deepEqual(out.errors, []);
  assert.deepEqual(out.warnings, []);
});

test("未知字段只警告，不报错", () => {
  const out = validateRules({ radius: { maxRem: 0.5 }, forbidden: [] });
  assert.equal(out.errors.length, 0);
  assert.ok(out.warnings.some((w) => w.includes("forbidden")));
});

test("类型错误必须报出来", () => {
  assert.ok(validateRules({ radius: { maxRem: "半" } }).errors.length);
  assert.ok(validateRules({ spacing: { baseUnit: -4 } }).errors.length);
  assert.ok(validateRules({ radius: { maxRem: 0 } }).errors.length);
  assert.ok(validateRules([]).errors.length);
});

test("没声明的规则为 null", () => {
  assert.deepEqual(validateRules({}).policy, { radius: null, spacing: null });
});
```

- [ ] **Step 2: 跑测试确认失败**

Run: `node --import tsx --test tests/rules.test.ts`
Expected: FAIL（`validateRules` 未导出）

- [ ] **Step 3: 实现 `validateRules`**

`maxRem` 必须是 `> 0` 的有限数，`baseUnit` 必须是 `> 0` 的整数；`schemaVersion` 不等于 1 时给 warning 但不报错。中文错误文案要带字段名。

- [ ] **Step 4: 跑测试确认通过**

Run: `node --import tsx --test tests/rules.test.ts`
Expected: PASS

- [ ] **Step 5: 提交**

```bash
git add cli/rules.mjs tests/rules.test.ts
git commit -m "feat(cli): rules.json 校验与归一化"
```

---

### Task 2: 尺寸政策判定

**Files:**
- Modify: `cli/rules.mjs`
- Test: `tests/rules.test.ts`

**Interfaces:**
- Produces: `radiusRemOf(value: string) -> number | null`
- Produces: `spacingPxOf(value: string) -> number | null`
- Produces: `classifySize(prefix: string, value: string, policy) -> { applies: false } | { applies: true, ok: true } | { applies: true, ok: false, rule: string, expected: string, actual: string, suggestion: string | null }`
- Produces: `RULE_RADIUS = "no-excessive-radius"`、`RULE_SPACING = "no-off-grid-spacing"`

- [ ] **Step 1: 写失败测试**

```ts
test("px 与 rem 都能换算，多值取最大，其他单位跳过", () => {
  assert.equal(radiusRemOf("20px"), 1.25);
  assert.equal(radiusRemOf("0.5rem"), 0.5);
  assert.equal(radiusRemOf("7px_8px"), 0.5);
  assert.equal(radiusRemOf("calc(1rem)"), null);
  assert.equal(radiusRemOf("50%"), null);
  assert.equal(spacingPxOf("13px"), 13);
  assert.equal(spacingPxOf("0.8125rem"), 13);
  assert.equal(spacingPxOf("-13px"), null);
});

test("越界报、合规静默、无关属性不接管", () => {
  const policy = { radius: { maxRem: 0.5 }, spacing: { baseUnit: 4 } };
  const over = classifySize("rounded", "20px", policy);
  assert.equal(over.applies, true);
  assert.equal(over.ok, false);
  assert.equal(over.rule, RULE_RADIUS);
  assert.equal(over.suggestion, "rounded-lg");
  assert.ok(over.expected.includes("0.5"));

  assert.deepEqual(classifySize("rounded", "8px", policy), { applies: true, ok: true });
  assert.deepEqual(classifySize("shadow", "0_2px_4px_#000", policy), { applies: false });

  const off = classifySize("px", "13px", policy);
  assert.equal(off.rule, RULE_SPACING);
  assert.equal(off.suggestion, "px-3");
  assert.deepEqual(classifySize("px", "12px", policy), { applies: true, ok: true });
  assert.equal(classifySize("rounded-t", "20px", policy).suggestion, "rounded-t-lg");
});
```

- [ ] **Step 2: 跑测试确认失败**

Run: `node --import tsx --test tests/rules.test.ts`
Expected: FAIL（函数不存在）

- [ ] **Step 3: 实现四个函数**

圆角档位表（rem）：sm 0.125、md 0.375、lg 0.5、xl 0.75、2xl 1、3xl 1.5；取 `≤ maxRem` 的最大档，没有则 `none`。间距建议按 `Math.round(px / baseUnit)`，拼回原前缀（`px` → `px-3`）。负值、百分比、`calc/var/em/ch` 一律返回 `null`（判定不了就不接管）。浮点比较用 `1e-9` 容差。

- [ ] **Step 4: 跑测试确认通过**

Run: `node --import tsx --test tests/rules.test.ts`
Expected: PASS

- [ ] **Step 5: 提交**

```bash
git add cli/rules.mjs tests/rules.test.ts
git commit -m "feat(cli): 圆角与间距的政策判定"
```

---

### Task 3: audit 接入政策

**Files:**
- Modify: `cli/audit.mjs`（`DEFAULT_SEVERITY`、`addFinding`、`R_ARBITRARY_SIZE` 循环、`formatHuman`、返回对象的 `config`）
- Test: `tests/audit-rules.test.ts`

**Interfaces:**
- Consumes: `classifySize`、`RULE_RADIUS`、`RULE_SPACING` from Task 2
- Produces: `auditProject({ ..., rules })`；findings 每项新增 `policy`、`expected`、`actual`（可为 `null`）

- [ ] **Step 1: 写失败测试**

```ts
const POLICY = { radius: { maxRem: 0.5 }, spacing: { baseUnit: 4 } };

test("越界圆角报新规则，且不重复报通用规则", async () => {
  const { root, cleanup } = project({ "app/page.tsx": '<div className="rounded-[20px]" />\n' });
  try {
    const result = await auditProject({ root, rules: POLICY });
    assert.deepEqual(result.findings.map((f) => f.rule), ["no-excessive-radius"]);
    assert.equal(result.findings[0].suggestion, "rounded-lg");
    assert.equal(result.findings[0].policy, "radius");
    assert.ok(result.findings[0].expected.includes("0.5"));
    assert.equal(result.config.rules, POLICY);
  } finally { cleanup(); }
});

test("政策判定合规后，原本的任意值不再报", async () => {
  const { root, cleanup } = project({
    "app/page.tsx": '<div className="rounded-[8px] p-[12px]" />\n',
  });
  try {
    const result = await auditProject({ root, rules: POLICY });
    assert.equal(result.findings.length, 0);
  } finally { cleanup(); }
});

test("没声明政策时行为不变", async () => {
  const { root, cleanup } = project({ "app/page.tsx": '<div className="p-[13px]" />\n' });
  try {
    const result = await auditProject({ root });
    assert.equal(result.findings[0].rule, "no-arbitrary-size");
  } finally { cleanup(); }
});

test("间距越界报新规则并给出最近档位", async () => {
  const { root, cleanup } = project({ "app/page.tsx": '<div className="gap-x-[13px]" />\n' });
  try {
    const result = await auditProject({ root, rules: POLICY });
    assert.equal(result.findings[0].rule, "no-off-grid-spacing");
    assert.equal(result.findings[0].suggestion, "gap-x-3");
  } finally { cleanup(); }
});

test("政策规则也吃 severity：off 静默、error 阻断", async () => {
  const { root, cleanup } = project({ "app/page.tsx": '<div className="rounded-[20px]" />\n' });
  try {
    const off = await auditProject({ root, rules: POLICY, severity: { "no-excessive-radius": "off" } });
    assert.equal(off.findings.length, 0);
    const err = await auditProject({ root, rules: POLICY, severity: { "no-excessive-radius": "error" } });
    assert.equal(err.summary.errors, 1);
  } finally { cleanup(); }
});
```

- [ ] **Step 2: 跑测试确认失败**

Run: `node --import tsx --test tests/audit-rules.test.ts`
Expected: FAIL（新规则 id 不出现）

- [ ] **Step 3: 改 `audit.mjs`**

`DEFAULT_SEVERITY` 增加两条（默认 `warn`）。`addFinding` 增加可选 `extra` 参数写入三个新字段。`R_ARBITRARY_SIZE` 循环开头：`classifySize(prefix, value, options.rules)`，`applies` 时只按判定结果处理并 `continue`；否则走原有 `isPureColorValue` / `isNonScaleValue` 路径。`formatHuman` 在有 `expected` 时追加 `（期望 …）`。返回对象 `config.rules` 回显 policy。

- [ ] **Step 4: 跑测试确认通过**

Run: `node --import tsx --test tests/audit-rules.test.ts tests/audit-scan.test.ts`
Expected: 全 PASS（旧的 14 例必须一条不变）

- [ ] **Step 5: 提交**

```bash
git add cli/audit.mjs tests/audit-rules.test.ts
git commit -m "feat(cli): audit 接入项目规则"
```

---

### Task 4: CLI 读取 rules.json

**Files:**
- Modify: `cli/ztheme.mjs`（`loadAuditRules`、audit 分支）
- Test: `tests/cli-rules.test.ts`

**Interfaces:**
- Consumes: `validateRules` from Task 1

- [ ] **Step 1: 写失败测试**

沿用 `tests/cli-audit.test.ts` 的 `runCli` / `project` 写法（复制这两个帮助函数）。

```ts
test("项目规则生效：JSON 带 policy / expected / suggestion", async () => {
  const { root, cleanup } = project({
    "app/page.tsx": '<div className="rounded-[20px]" />\n',
    ".ztheme/rules.json": JSON.stringify({ schemaVersion: 1, radius: { maxRem: 0.5 } }),
  });
  try {
    const run = await runCli(base, ["audit", root, "--json"]);
    assert.equal(run.code, 0, run.stderr);
    const json = JSON.parse(run.stdout);
    assert.equal(json.findings[0].rule, "no-excessive-radius");
    assert.equal(json.findings[0].suggestion, "rounded-lg");
  } finally { cleanup(); }
});

test("规则文件非法 → 退出码 2", async () => {
  const { root, cleanup } = project({
    "app/page.tsx": "<div />\n",
    ".ztheme/rules.json": JSON.stringify({ radius: { maxRem: "半" } }),
  });
  try {
    const run = await runCli(base, ["audit", root, "--json"]);
    assert.equal(run.code, 2);
    assert.ok(run.stderr.includes("rules.json"), run.stderr);
  } finally { cleanup(); }
});

test("未知字段只警告，不影响退出码", async () => {
  const { root, cleanup } = project({
    "app/page.tsx": "<div />\n",
    ".ztheme/rules.json": JSON.stringify({ forbidden: [] }),
  });
  try {
    const run = await runCli(base, ["audit", root, "--json"]);
    assert.equal(run.code, 0);
    assert.ok(run.stderr.includes("forbidden"), run.stderr);
  } finally { cleanup(); }
});
```

- [ ] **Step 2: 跑测试确认失败**

Run: `node --import tsx --test tests/cli-rules.test.ts`
Expected: FAIL

- [ ] **Step 3: 在 `ztheme.mjs` 加 `loadAuditRules(root)`**

读 `join(root, LOCK_DIR, "rules.json")`；不存在返回 `null`；JSON 解析失败或 `errors` 非空 → `failWith(..., 2)`；warnings 打 stderr。audit 分支把结果作为 `rules` 传给 `auditProject`。

- [ ] **Step 4: 跑测试确认通过**

Run: `node --import tsx --test tests/cli-rules.test.ts tests/cli-audit.test.ts`
Expected: 全 PASS

- [ ] **Step 5: 提交**

```bash
git add cli/ztheme.mjs tests/cli-rules.test.ts
git commit -m "feat(cli): audit 读取 .ztheme/rules.json"
```

---

### Task 5: 打包与文档

**Files:**
- Modify: `cli/package.json`（`version` → `0.0.7`；`files` 加 `"rules.mjs"`）
- Modify: `cli/README.md`（新增「项目规则」一节：schema、两条规则 id、边界说明）
- Modify: `docs/specs/ztheme-audit-MVP.md`（追加批次 B 小节）
- Modify: `docs/reports/Ztheme-AI开发时代价值与基础设施反哺报告-20261128.md`（执行台账加一行）

- [ ] **Step 1: 改 `package.json` 并验证包内容**

Run: `cd cli && npm pack --dry-run`
Expected: 列表里出现 `rules.mjs`，版本 `0.0.7`

- [ ] **Step 2: 写文档**

README 必须写清：只认静态数值；`p-3` 这类刻度不报；`calc/var/%/em` 不报；severity 只在 `.ztheme/audit.json` 配；规则合规的任意值不再报（这是降噪的目的）。

- [ ] **Step 3: 全量验证**

Run: `npm run verify`
Expected: 全绿

- [ ] **Step 4: 提交**

```bash
git add cli/package.json cli/README.md docs
git commit -m "docs+chore(cli): 0.0.7 与规则文档"
```

> 发布后（`npm publish` 要人工跑）再把 `.github/workflows/ztheme-audit.yml` 里钉死的 `ztheme-cli@0.0.6` 改成 `0.0.7`，否则外部用户拿不到规则功能。

---

## 自检

- 规格覆盖：规则文件、两条规则、severity 复用、退出码、文档、版本，均有任务。
- 明确不做：`--fix`、type/elevation/forbidden、服务端 `source/coverage`——已在本计划外，留给下一刀。
- 类型一致：`validateRules` 的 `policy` 形状与 `classifySize` 第三参数一致；`auditProject({ rules })` 与 CLI 传参一致。
