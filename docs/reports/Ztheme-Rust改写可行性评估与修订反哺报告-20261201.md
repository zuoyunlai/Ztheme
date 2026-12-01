# Ztheme Rust 改写可行性评估与修订反哺报告（2026-12-01）

> 本文是下一轮改动的直接输入。**所有数字均为 2026-12-01 本机实测**，逐条标注来源与复现命令；
> 凡未在本机验证的推断，一律标注「估算」或「待核实」，不写成结论。
>
> 本轮**没有改动任何产品代码**（`git status --porcelain` 空），产出是「评估 + 修订计划」，不是「已完成的改写」。
>
> 参照物为本仓自身已有的工程纪律：`docs/reports/Ztheme-配色工程反哺报告-20261127.md` 的体例与口径。

---

## 0. 核实台账（本轮实测 vs 既有认知）

> 铁律：旧数字不搬。本表左列是「本轮之前流传的说法」，中列是本机实测，右列是判定。

| 流传说法 | 2026-12-01 实测 | 判定 |
|---|---|---|
| 「项目是 Next.js Web 应用」 | `package.json`：next `^16.4.6`、react `^19.0.0`、tailwindcss `^4`、drizzle-orm `^0.45.4`、better-auth `^1.7.28`、`ai` `^7.0.183`、culori `^4.0.1`、zod `^4.6.7`、`engines.node >= 24` | **确认**。且它是「Web 应用 + 服务端能力（账号/社区/AI/付费）+ 一套 CLI」的组合，不是纯前端 |
| 「代码规模适中，Rust 重写可控」 | TS/JS **719 文件 / 66,901 行**（剔除 node_modules、.next、.git），其中 components 26,394 行、utils 10,171 行、app 7,614 行、tests 7,900 行、scripts 2,942 行、cli 2,430 行 | **推翻**。规模远超「适中」，且重写对象是生态依赖而非业务代码 |
| 「Rust 会更快」 | 门禁实测 `check-parity` 141 ms、`check-aesthetics` 192 ms、`check-presets` 308 ms（均 exit 0）；最重的对比度求解是 0.01 步长的 **10 次循环**（`utils/contrast-solve.ts:59`） | **推翻**。无批量计算、无长驻进程、无算力瓶颈；Rust 的吞吐优势无处落地 |
| 「Tailwind 相关的 CSS 编译已经是 Rust」 | `package.json` `allowScripts` 含 `@tailwindcss/oxide@4.3.5`，依赖含 `tailwindcss@^4` + `@tailwindcss/postcss@^4` | **确认**（依赖存在）。CSS 编译这一段**本来就不需要改写** |
| 「CLI 很小，重写便宜」 | `cli/` 共 **13 个 .mjs / 2,430 行**；`cli/package.json:22` 要求 `node >= 18`；版本 0.0.14（commit `855f8c99`） | **确认**。这是全仓唯一「Rust 化收益 > 成本」的位置 |
| 「CLI 缺回归网，重写风险高」 | `tests/` 下 CLI 相关用例 **8 个**（`cli.test.ts`、`cli-argv`、`cli-audit`、`cli-css`、`cli-fix`、`cli-package`、`cli-rules`、`cli-upgrade`），全仓 `*.test.ts` 共 106 个 | **推翻**。回归网存在，可直接当重写基线 |
| 「CLI 的 CSS 处理是脆弱的正则」 | `cli/runtime.mjs:122-137` `parseCssVars` 用 `indexOf("{")`/`indexOf("}")` 切块 + 逐声明正则；`cli/audit.mjs:98` `globToRegExp` 逐文件匹配 | **确认**（且比预期更弱，见 §3.2） |
| 「CLI 会自己维护一份对比度阈值」 | `cli/runtime.mjs:95-113` `getChecks()` 从站点 `/r/themes/<slug>/rules` 拉 `checks`；`cli/runtime.mjs:157-163` 把判定 `POST /r/check` 委托服务端实现 | **推翻，且方向相反**。CLI 已经是「JSON/HTTP 契约驱动、不复刻规则」，这正是 Rust 化必须继承的纪律 |
| 「仓库有 Rust 先例可参照」 | 全仓无 `Cargo.toml`、无 `*.rs`（除 node_modules） | **确认**。Rust 化等于从零引入一条工具链 |
| 「门禁有 15 条」 | `package.json` 定义 **14 个** `check:*` 脚本；`verify` 链实际串 **13 个**（`check:preset-index` 未进 `verify`） | **修正**（上一轮口述为 15，按实测改为 14/13） |
| 「预设 42 套」 | `data/preset-index.json` `count: 42`、`verifiedAt: 2026-11-28`；`public/r/themes/` 43 个 json（含 registry.json） | **确认** |
| 「`cli-verify/` 是 CLI 的验证目录」 | 目录存在但**文件数 0** | **待核实**（见附录 C） |
| 环境基线 | Node **v26.13.1**；git 工作区干净 | 记录，供复现 |

**本轮结论（一句话）**：**全量 Rust 改写对本仓是净亏；Rust 的唯一合理落点是 CLI，而 CLI 的收益来自分发方式与 CSS 解析健壮性，不是性能。**

---

## 1. 评分（四方案横向评估）

> 维度 0–5 分，5 为最优。「风险」项 5 分 = 风险最低。

| 方案 | 可行性 | 用户可感知收益 | 成本（5=最省） | 风险（5=最低） | 对已有沉淀的影响（5=无损） | 综合 | 判定 |
|---|---|---|---|---|---|---|---|
| A. 全量改写为 Rust（Web + 服务端 + CLI） | 1 | 1 | 0 | 0 | 0 | 2 | **不做** |
| B. 只把 CLI 改成 Rust | 4 | 3 | 3 | 3 | 4 | 17 | **推荐（条件触发）** |
| C. 颜色/对比度内核换 WASM | 3 | 1 | 2 | 2 | 3 | 11 | **不做** |
| D. 先抽 `packages/core` 共享 TS 实现 | 5 | 2 | 4 | 5 | 5 | 21 | **先做这个** |

**读法**：D 得分最高不是因为它收益大（收益就是「消除重复实现」），而是因为它**成本低、风险为零**，并且它是 B 的前置条件——做完 D 再决定要不要把 CLI 换成 Rust，届时规则只有一份，漂移风险消失。

**A 为什么是 0 分成本**：要重做的不是业务逻辑，是生态。逐项清单见 §2.2。

---

## 2. 关键论证

### 2.1 性能不是瓶颈（全部实测，无估算）

| 测量项 | 实测值 | 出口码 | 说明 |
|---|---|---|---|
| `node scripts/check-parity.mjs` | 141 ms | 0 | APCA 参考实现对齐 |
| `node scripts/check-aesthetics.mjs` | 192 ms | 0 | 美学退化检测 |
| `node --import tsx scripts/check-presets.ts` | 308 ms | 0 | 42 套预设全量校验 |

服务端侧耗时由 Postgres、LLM provider、Upstash Redis、CDN 字体决定，与语言无关；浏览器侧实时预览是写 CSS 变量，属浏览器原生工作。

**推论**：任何以「更快」为动机的改写，在本仓找不到可兑现的落点。

### 2.2 全量改写要重做的是生态，不是业务

需要在新栈里重新实现或重新对接的依赖族（取自 `package.json` 实际依赖，非推测）：

- **交互基座**：radix-ui、base-ui、cmdk、vaul、embla-carousel、react-resizable-panels、react-dropzone、input-otp、react-day-picker、tippy.js
- **编辑器/数据**：tiptap（+ 5 个扩展 + pm）、@tanstack/react-table、@tanstack/react-query、recharts、dnd-kit（core/modifiers/sortable/utilities）
- **AI 流式**：Vercel AI SDK v7（`ai` + `@ai-sdk/react` + `@ai-sdk/openai-compatible` + `@ai-sdk/google`）
- **账号/商业化**：better-auth、@upstash/redis、@upstash/ratelimit、bcryptjs、@neondatabase/serverless
- **数据层**：drizzle-orm + drizzle-kit、pg、@electric-sql/pglite、embedded-postgres
- **样式管线**：tailwindcss v4 + @tailwindcss/postcss + @tailwindcss/oxide（已是 Rust）
- **工具链**：eslint v10 + typescript-eslint v8 + typescript v6、vitest 替代方案、Playwright（替代 webapp-testing 习惯）

每一个都要处理**上游版本适配**（本仓当前 Next 16 / React 19 / ESLint 10 / TS 6 都是新版本）。换栈后每次上游升级都要重做一遍适配——这是持续成本，不是一次性成本。

### 2.3 真正的沉淀资产是数据与门禁，不是语言

| 资产 | 规模 | 丢不起的原因 |
|---|---|---|
| 42 套预设（`utils/theme-presets.ts` 113 KB + `data/preset-index.json` 40 KB + `public/r/themes/` 43 个 json） | 最大单块 | 每套都带约束（色相族/半径档/字体三档/明暗表面 L 值），且被 13 道门禁交叉校验 |
| 门禁与契约数据 | `data/scene-blocks.generated.json` 44.6 KB、`preset-rules.json` 4.4 KB、`scenes.json` 3.2 KB、`apca-parity.json` 1.2 KB、`preset-checks.json` 1.7 KB、`catalog-summary.json` 1.9 KB、`ai-eval-baseline.json` 0.6 KB | 这些是**跨语言契约**：换栈时它们要原样存活且语义不变 |
| 门禁脚本 | `scripts/` 34 文件 / 2,942 行，14 个 `check:*` 脚本 | 已形成的「假绿防御体系」（见 §2.5） |
| 测试 | 106 个 `*.test.ts` / 7,900 行 | 语义回归网 |
| 中文/CJK 支持 | `check:fonts`、`cjk-check.ts`、`check:text` | 与本仓「中文化」主线绑定 |

**判词**：换语言不会让这些资产升值，只会要求它们**被重写一遍**。重写等于把「已经踩过的坑」重新踩一遍——而这恰是本仓自 2026-10 起一直在用反哺报告对抗的问题。

### 2.4 没有用户可感知的收益

首屏瓶颈是 hydration + CDN 字体 + AI 生成延迟；编辑器交互瓶颈是 React 渲染与 DOM 写入。Rust 改不掉其中任何一项。**收益不可感知 = 收益不存在。**

### 2.5 静默回归是本仓已付过账单的风险

本仓对「两份实现悄悄漂移」有血案记录，且已建成防线：

- `cli/runtime.mjs:157-163` 记载：CLI 0.0.2 自带对比度实现时，四种颜色写法被**静默跳过**然后打印「对比度全部达标」——**假绿比不检查更危险**；修法是 CLI 不再自带实现，改为 `POST /r/check` 委托服务端唯一实现。
- APCA 参考实现曾与站点实现漂移，代价是补上 `scripts/gen-apca-parity.mjs` + `data/apca-parity.json` 一道 parity 门（`check:parity`）。

**推论（这是本报告最硬的一条约束）**：任何 Rust 化实现，**必须**以同一份 JSON/HTTP 契约为输入，**禁止**在 Rust 里复刻阈值、规则或色学公式。否则等于新造一个 0.0.2 事故，只是换了个语言。

---

## 3. Rust 唯一合理落点：CLI（B 方案）

### 3.1 收益一：分发方式（这是真的）

现状：`cli/package.json:22` `engines.node >= 18`，靠 npm 包 `ztheme-cli` 分发，用户要先有 Node。

Rust 化后：

| 维度 | 现状 | Rust 化后 | 性质 |
|---|---|---|---|
| 用户前置依赖 | Node ≥ 18 | 无（静态二进制） | 真实改善 |
| 安装方式 | `npm i -g` / `npx` | 可加 brew / scoop / `curl \| sh` | 真实改善 |
| 冷启动 | Node 引导 + 模块加载（百毫秒量级） | 毫秒量级 | 真实改善（CLI 一次一进程，体感明显） |
| 产物体积 | npm 包 + Node 运行时 | 单二进制，数 MB 量级 | **估算，未实测** |
| npm 用户 | 现有用户走 npm | 仍可走 npm：Rust 二进制作为平台包（`@ztheme/cli-win32-x64` 等）分发，原 JS 入口降级为 shim | 不丢用户 |

### 3.2 收益二：CSS 解析健壮性（比性能值钱）

现状实现是「切块 + 正则」，不是 CSS 解析器（`cli/runtime.mjs:122-137`）：

- 用 `text.indexOf(selector)` 找**第一个** `:root`、第一个 `.dark`；
- 用 `text.indexOf("{")` / `text.indexOf("}")` 找块边界；
- 逐声明用 `/^\s*--([a-zA-Z0-9-]+)\s*:\s*([\s\S]+?)\s*$/` 匹配。

已知脆弱面（未逐项实测，标为**推断**）：`.dark` 出现在 `@media (prefers-color-scheme: dark)` 内、`:root` 出现在 `@layer` 内、注释或字符串里含 `{`/`}`、同名选择器出现多次时，都会取错块或取空。

Rust 侧用 `cssparser` / `lightningcss` 可做真正的 CSS AST 遍历；JS 侧用 `postcss` 也能做（但那是给 Node 装一个依赖）。
**判词**：这条收益与「Rust」无关，与「换成真正的解析器」有关——若动机是解析健壮性，**先用 postcss 改 `parseCssVars` 就能拿到 80% 的收益，成本以天计**。这一点必须写清楚，否则会被误当成「必须重写」的理由。

### 3.3 必须继承的契约纪律

| 契约 | 现状位置 | Rust 化后必须保持 |
|---|---|---|
| 对比度阈值真源 | `cli/runtime.mjs:100` `getChecks()` → 站点 `/r/themes/<slug>/rules` 的 `checks` 字段（对应 `data/preset-checks.json`） | 继续从站点/JSON 拉取，**不得**内嵌常量 |
| 对比度判定 | `cli/runtime.mjs:166` `postCheck()` → `POST /r/check`（服务端 `utils/contrast-check.ts` 唯一实现） | 继续委托服务端，**不得**自建求解器 |
| 用户项目规则 | `cli/rules.mjs:9` `.ztheme/rules.json` + `RULES_SCHEMA_VERSION` | 保持同一份文件格式与 schema 版本号 |
| 主题锁文件 | `cli/runtime.mjs:199` `.ztheme/theme-lock.json` | 保持格式兼容，旧锁文件可继续读 |
| 站点基址 | `cli/runtime.mjs:12` `ZTHEME_BASE` 环境变量，默认 `http://localhost:3001` | 保持同名环境变量与默认值 |

### 3.4 重写基线（先转 fixture，再动代码）

重写前必须先把 8 个 CLI 用例（`tests/cli*.test.ts`）固化成**黄金样本**：输入 CSS 文件树 → 期望 JSON 输出快照。这样 Rust 实现可以对拍，而不是靠人肉比对。

### 3.5 明确不做的

- **WASM 内核**（方案 C）：对比度求解只有 10 次循环、APCA 是常数级算式、42 套预设规模下 JS 亚毫秒完成；换 WASM 只增加构建边界与浮点漂移面。**不做。**
- **服务端 Rust 化**：瓶颈是 IO 与 LLM 延迟，且 better-auth / drizzle / AI SDK 的服务端实现成熟度远高于任何 Rust 替代品。**不做。**
- **CLI 自带对比度/色学实现**：见 §2.5，这会直接重演 0.0.2 假绿事故。**不做。**

---

## 4. 修订批次计划

> 每批的验收都要求「零行为变化」证据（既有门禁 exit 0 + 快照 diff 为空），不接受「我觉得没变」。
> 批次可独立执行；B 批次是**条件触发**，触发条件写在 §4.5。

### 批次 R-01（先做）— 抽 `packages/core`，消除重复实现

**目标**：把纯逻辑抽成一份 TS 实现，供 Web 端、CLI 端、门禁脚本共用；为「要不要 Rust 化 CLI」把决策推迟到有真实动机时。

**候选搬入范围**（已实测依赖，均为纯函数 + 第三方库 + 类型，无 `node:fs`/`node:path`）：

| 模块 | 实测依赖 | 备注 |
|---|---|---|
| `utils/contrast-apca.ts` | 无 | APCA/WCAG 纯函数，零依赖 |
| `utils/contrast-solve.ts` | 仅 `./contrast-apca` | 10 次循环求解器 |
| `utils/contrast-composite.ts` | 仅 `./contrast-apca` | 叠加合成 |
| `utils/contrast-check.ts` | `culori`、`./preset-rules` | 唯一对外判定入口 |
| `utils/color-converter.ts` | `culori`、`./color-gamut`、`../types` | 输出格式化 |
| `utils/color-gamut.ts` | 无 | 色域钳制 |
| `utils/hsl-adjust.ts` | `culori`、`@/types/theme`、`./token-kinds` | HSL 微调 |
| `utils/theme-sanitize.ts` | `@/types/theme`、`./color-input`、`./token-kinds` | 入库清洗 |
| `utils/theme-value-guard.ts` | `@/types/errors`、`@/types/theme` | 取值守卫 |
| `utils/token-kinds.ts` | 无 | token 分类 |
| `utils/preset-match.ts` | 无 | 纯打分，读取 `data/preset-index.json` |
| `utils/preset-rules.ts` | `@/data/preset-checks.json`、`@/data/preset-rules.json` | **JSON 契约入口，是 R-02 的锚点** |
| `utils/registry/schema.ts` | `zod` | registry schema |

**留在原处的**：`utils/theme-presets.ts`（113 KB，生成物性质，先拆为 `data/` 契约再谈）、`components/**`（纯 UI）、`lib/**`（服务端）、`scripts/**`（构建期）。

**改动文件**：新增 `packages/core/`（package.json + tsconfig + src/）、根 `package.json` 增 `workspaces` 字段（当前仓库用 npm，有 `package-lock.json`，**无** `pnpm-workspace.yaml`、**无** `workspaces` 字段——需新增）、`tsconfig.json` 路径别名。

**验收方式**：
1. `npm run verify` 全绿且 exit 0（13 道门禁串联）；
2. 行为快照：搬动前后对同一批预设产物（42 套 `public/r/themes/*.json`）与同一批输入 CSS 跑一遍，diff 必须为空；
3. `npm run test` 106 个用例全绿。

### 批次 R-02 — 把 JSON 契约提升为跨端一等公民

**目标**：让「规则真源」在包边界上显式化，为后续任何语言的实现留出唯一入口。

**做法**：在 `packages/core` 下建 `contracts/` 目录，放 `preset-checks.json` / `preset-rules.json` 的**类型化读取器**（如 `loadPresetChecks()`），把当前散落的 `@/data/*.json` 直接 import 收敛到一处；`data/` 保留为生成物真源，`contracts/` 只做读取与类型。

**验收**：全仓 grep `@/data/preset-*.json` 的直接 import 应收敛到 1 处；`npm run verify` exit 0。

### 批次 R-03 — CLI 黄金样本基线（Rust 化的前置）

**目标**：把 8 个 CLI 用例固化成可对拍的快照，为「要不要换成 Rust」提供客观验收面。

**做法**：为 `tests/cli*.test.ts` 增加 fixture 目录（输入 CSS/JSON 树）与期望输出快照；新增一条门禁 `check:cli-golden`，比对 CLI 在固定输入上的 JSON 输出与快照一致。

**验收**：故意改坏一处 CLI 行为 → `check:cli-golden` 必须变红（**负向验证**，证明门真的会红）；改回 → exit 0。

### 批次 R-04 — `parseCssVars` 换真正的 CSS 解析器（**优先于任何 Rust 化**）

**目标**：拿到 §3.2 的健壮性收益，成本以天计。

**做法**：用 `postcss` 解析 AST，遍历 `:root` / `.dark` 规则块（含 `@media`/`@layer` 嵌套），替换 `cli/runtime.mjs:122` 的 `indexOf` 切块法。

**验收**：新增 fixture 覆盖「`.dark` 在 `@media` 内」「`:root` 在 `@layer` 内」「注释含 `{}`」「同名选择器多次出现」四类输入；与旧实现在**普通输入**上输出完全一致（零行为变化），在**异常输入**上不再取空。

### 批次 R-05 — CLI Rust 化（**条件触发，暂不排期**）

**触发条件（满足其一才启动）**：
1. 出现「用户装不上 Node / 不愿装 Node」的真实反馈；
2. 明确要做桌面端（此时应评估 Tauri 壳而非 CLI 重写）；
3. CLI 成为 CI/流水线的常驻高频调用方，且启动耗时进入关键路径。

**前置条件**：R-01/R-02/R-03 必须已完成（规则只有一份、黄金样本就位）。
**做法**：按附录 B 的模块映射移植；契约一律走 §3.3 的 JSON/HTTP，**禁止内嵌阈值**。
**验收**：Rust 实现与现有 CLI 在黄金样本上输出逐字节一致；`npm run test` 全绿；产物体积与冷启动实测值写入本报告追加节（**补上本报告未实测的两个数字**）。

### 批次 R-06 — 门禁清单口径统一

**现状**：`package.json` 定义 14 个 `check:*` 脚本，`verify` 链只串了 13 个——`check:preset-index` 未进 `verify`。
**建议**：要么纳入 `verify`，要么在 `check:preset-index` 脚本注释里写明「刻意不进 verify」的原因（防止下一轮又当成漏配）。
**验收**：`verify` 链与定义清单差异为 0，或差异项均有书面理由。

### 批次 R-07 — 性能基线台账（防止下轮重复争论）

**目标**：把 §2.1 的实测写进仓库，作为「要不要优化/换语言」的依据基线，避免同一个问题每隔几个月重开一次。

**做法**：新增 `docs/specs/ztheme-perf-baseline.md`，记录门禁计时、对比度求解量级、关键路径构成（IO 主导），并写明「语言不是本仓的瓶颈」这一结论及其证据日期。
**验收**：文档存在且数字可复现（附录 A 命令）。

### 批次 R-08 — 明确写下「不改写」的决定

**目标**：把本轮结论固化为决策记录，避免下一轮（或三个月后的自己）重开「要不要上 Rust」。

**做法**：在 `docs/adr/` 新增 ADR-0002（格式对齐既有 `ADR-0001-付费墙分层与支付通道解耦.md`），记录：决策、不做的理由、触发重新评估的条件（即 R-05 的三条触发条件）。
**验收**：ADR 文件存在且被 `docs/adr/` 索引引用。

---

## 5. 执行台账（随做随记）

> 本节只记录**本轮真实发生的事**。本轮是评估与计划，未产生代码改动。

- **2026-12-01 00:19**　探查仓库结构：`Get-ChildItem -Recurse` 统计 TS/JS 分布 → 719 文件 / 66,901 行；确认 `components/` 250 文件 26,394 行、`utils/` 79 文件 10,171 行为两大块。
- **2026-12-01 00:21**　读 `package.json` 确认技术栈与 14 个 `check:*` 脚本；读 `utils/contrast-apca.ts`、`utils/color-converter.ts`、`utils/preset-match.ts` 头部，确认颜色/预设模块为纯函数形态。
- **2026-12-01 00:23**　读 `utils/contrast-solve.ts`：确认 `solveForeground` 为 0.01 步长 × 最多 10 次的循环（`utils/contrast-solve.ts:59`），**否定「颜色计算是热点」假设**。
- **2026-12-01 00:24**　实跑三条门禁计时：`check-parity` 141 ms / `check-aesthetics` 192 ms / `check-presets` 308 ms，exit 0，**否定「JS 算得慢」假设**。
- **2026-12-01 00:25**　读 `cli/` 全部 13 个 .mjs：确认 fs 密集、网络走站点契约（`getChecks` / `postCheck`）、CSS 切块为 `indexOf` + 正则。
- **2026-12-01 00:26**　读 `cli/runtime.mjs:95-163`：**发现并记录 0.0.2 假绿事故的自述**，据此把「禁止 Rust 侧复刻规则」升为本报告最高约束。
- **2026-12-01 00:27**　核 `tests/`：106 个 `*.test.ts`，其中 CLI 相关 8 个 → **推翻「CLI 无回归网」**。
- **2026-12-01 00:28**　核 `data/preset-index.json`：`count: 42`、`verifiedAt: 2026-11-28`；`public/r/themes/` 43 个 json → 确认预设规模。
- **2026-12-01 00:29**　核 `check:*` 数量：定义 14 个、`verify` 串 13 个 → **修正上一轮口述的「15 条」**。
- **2026-12-01 00:30**　核候选 core 模块的 import：13 个模块均无 `node:fs`/`node:path` 依赖 → 支撑 R-01 的可搬性判断。
- **2026-12-01 00:31**　确认仓库无 `Cargo.toml`/`*.rs`；`cli-verify/` 存在但 0 文件（转附录 C 待核实）；git 工作区干净；Node v26.13.1。
- **2026-12-01 00:35**　落盘本报告（`docs/reports/Ztheme-Rust改写可行性评估与修订反哺报告-20261201.md`）。**本轮零产品代码改动**。

---

## 6. 收口汇总

### 6.1 结论

1. **全量 Rust 改写：不做。** 依据：性能无落点（§2.1 实测）、生态重做成本持续（§2.2）、沉淀资产在数据与门禁而非语言（§2.3）、用户无可感知收益（§2.4）、静默回归风险已被本仓付过账单（§2.5）。
2. **Rust 的唯一合理落点是 CLI，且是条件触发**（§3、批次 R-05），收益是分发方式与 CSS 解析健壮性。
3. **优先级最高的动作不是换语言，是 R-01（抽 `packages/core`）**：成本低、风险为零、且同时为 B 方案铺路；R-04（`parseCssVars` 换真解析器）能以天级成本拿到「Rust 化」里最值钱的那条收益。
4. **本轮不产生代码改动**，`git status` 干净；所有结论可按附录 A 复现。

### 6.2 开工顺序建议

```
R-01（抽 core）→ R-02（契约收口）→ R-03（CLI 黄金样本）
     → R-04（真 CSS 解析器）→ R-06（门禁口径）→ R-07（性能基线）→ R-08（ADR）
     → （仅当触发条件成立）R-05（CLI Rust 化）
```

### 6.3 本报告未覆盖

- 未做「如果真要全量改写」的详细架构设计（因为结论是不做）；若 R-05 触发，需要另起一份。
- 未评估 Rust 化 CLI 的 CI 分发（GitHub Releases / npm 平台包矩阵）在本仓 CI 约束下的可行性。
- 未评估 Tauri 桌面壳方案（仅在 R-05 触发条件 2 中提及）。

---

## 附录 A：复现命令（本轮实测原始口径）

> 环境：Windows / PowerShell，工作目录 `G:\tweakcn`，Node v26.13.1。

```powershell
# 规模（剔除 node_modules / .next / .git）
$files = Get-ChildItem -Recurse -Include *.ts,*.tsx,*.js,*.mjs -File |
  Where-Object { $_.FullName -notmatch 'node_modules|\.next|\.git\\' }
"files={0} lines={1}" -f $files.Count, (($files | Get-Content | Measure-Object -Line).Lines)

# 分区规模
$files | Group-Object { $_.DirectoryName.Replace('G:\tweakcn\','').Split('\')[0] } | ForEach-Object {
  [PSCustomObject]@{ area=$_.Name; files=$_.Count; lines=($_.Group | Get-Content | Measure-Object -Line).Lines }
} | Sort-Object lines -Descending

# 门禁计时（三个，均 exit 0）
Measure-Command { node scripts/check-parity.mjs }
Measure-Command { node scripts/check-aesthetics.mjs }
Measure-Command { node --import tsx scripts/check-presets.ts }

# 门禁数量口径
(Get-Content package.json -Raw | Select-String -Pattern '"check:[a-z-]+"' -AllMatches).Matches.Value | Sort-Object -Unique   # 14
$verify = (Get-Content package.json -Raw | Select-String -Pattern '"verify":\s*"([^"]+)"').Matches[0].Groups[1].Value
($verify | Select-String -Pattern 'check:[a-z-]+' -AllMatches).Matches.Value                                          # 13

# 预设规模
(Get-Content data\preset-index.json -Raw | ConvertFrom-Json).count          # 42
(Get-ChildItem public\r\themes -Filter *.json -File).Count                   # 43

# CLI 规模与约束
(Get-ChildItem cli -Recurse -Include *.mjs -File).Count                     # 13
(Get-ChildItem cli -Recurse -Include *.mjs -File | Get-Content | Measure-Object -Line).Lines   # 2430
Get-ChildItem tests -File -Filter 'cli*.test.ts' | ForEach-Object Name        # 8 个

# 仓库无 Rust 先例
Get-ChildItem -Recurse -Include Cargo.toml,*.rs -File | Where-Object { $_.FullName -notmatch 'node_modules' }   # 空

# 工作区状态
git status --porcelain    # 空
```

---

## 附录 B：CLI Rust 化的模块映射（仅在 R-05 触发时使用）

| 现有 .mjs | 职责 | Rust 建议 | 契约约束 |
|---|---|---|---|
| `cli/ztheme.mjs` | 入口、argv 解析、子命令分发 | `clap` | 保持命令名与参数名不变 |
| `cli/runtime.mjs:122` `parseCssVars` | CSS 变量提取 | `cssparser` AST 遍历（**不要用正则**） | 输出格式与旧实现逐字节一致 |
| `cli/runtime.mjs:100` `getChecks` | 拉取对比度契约 | `reqwest` + serde_json | **拉取，不内嵌** |
| `cli/runtime.mjs:166` `postCheck` | 委托服务端判定 | `reqwest` POST | **委托，不自建求解器** |
| `cli/runtime.mjs:196` `digestOf` | 主题指纹：`sha256(JSON.stringify(value ?? null)).hex.slice(0,16)` | `sha2` | **陷阱**：JS 的 `JSON.stringify` 保留插入序、不带空白、无转义差异；Rust 侧用 `serde_json` 默认输出会差（键序、浮点格式、`/` 转义），须手写与 JS 逐字节一致的序列化，或改为对**规范化 JSON** 取摘要并同步升级锁文件版本 |
| `cli/audit.mjs:98` `globToRegExp` | 文件匹配 | `globset` crate | 匹配语义与旧正则一致 |
| `cli/audit.mjs:494` `auditProject` | 审计主流程 | Rust 主体 | 输出 JSON schema 不变（`SCHEMA_VERSION = 1`） |
| `cli/rules.mjs` | 规则校验与归类 | Rust 主体 | `.ztheme/rules.json` schema 版本不变 |
| `cli/commands/{init,themes,upgrade,check}.mjs` | 子命令 | Rust 主体 | 文件格式与锁文件格式兼容 |

**映射原则**：Rust 侧**只**承接「读文件、解析、匹配、格式化输出」；**一切判定语义继续由服务端/JSON 契约提供**。这与 `cli/runtime.mjs:157-163` 已确立的纪律一致。

---

## 附录 C：待核实清单

| 编号 | 事项 | 现状 | 核实方式 |
|---|---|---|---|
| C-1 | `cli-verify/` 目录存在但 0 文件 | 用途不明 | 问作者：是为「CLI 对站点做验证」的预留，还是历史遗留；若为遗留则删除或补内容 |
| C-2 | Rust 二进制产物体积、冷启动实测 | **本报告只有估算，未实测** | R-05 触发后实测并回填 |
| C-3 | `parseCssVars` 的四类异常输入是否真会取错块 | **推断，未构造 fixture 实测** | R-04 批次里构造 fixture 实测 |
| C-4 | `check:preset-index` 未进 `verify` 是否刻意 | 未见书面说明 | R-06 批次里确认并落文档 |
| C-5 | `data/preset-index.json` `verifiedAt: 2026-11-28` 之后预设是否有变更 | 未核 | 跑 `npm run check:preset-index` 看是否为最新 |
| C-6 | 全量改写的替代方案（把 Web 换成更轻的框架）是否比 Rust 更值得评估 | 本轮未评估 | 若 §2.4 的首屏结论被质疑，另起评估 |

---

*报告完 · 2026-12-01 · 零产品代码改动 · 全部数字可按附录 A 复现*
