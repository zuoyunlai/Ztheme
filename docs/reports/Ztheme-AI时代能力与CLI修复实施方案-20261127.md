# Ztheme AI 时代能力与 CLI 修复实施方案（2026-11-27）

> 本文是下一轮改动的**直接输入**。每条现状都来自 2026-11-27 本机实测（读文件 + 实跑），
> 标注了文件与函数；未核实的条目一律标「待核实」，不糊过去。
> 配套文档：[功能拓展方向反哺报告](./Ztheme-功能拓展方向-反哺报告-20261126.md)（方向台账）、
> [优化反哺方案](./Ztheme-优化反哺方案-20261127.md)（A–F 批次，本轮不重复）。

---

## 0. 核实台账（结论 vs 本机实测，2026-11-27）

| # | 说法 | 实测 | 结论 |
|---|---|---|---|
| V1 | 「对比度检查的真源只有一份」 | **4 份亮度实现**：`scripts/check-presets.mjs:38`、`utils/contrast-check.ts:24`、`utils/contrast-checker.ts:8`（culori）、`cli/ztheme.mjs:124`；阈值确实只在 `data/preset-checks.json` 一处，但**算法有四份** | 只对了一半：阈值单源，**算法四份** |
| V2 | 「四处算法行为一致」 | 支持的颜色格式各不相同：门禁脚本认 hex/rgb/oklch；服务端 util 认 hex/oklch/rgb（不认 hsl、不认命名色）；客户端面板用 culori 全认；CLI 只认 hex/oklch（不认 rgb、不认 hsl、不认命名色） | **不一致**，且差异会被静默吞掉 |
| V3 | 「CLI 的 check 会拦下不达标配色」 | 同一组 1.61 对比度（远低于边界 2.6）：hex → exit 1 报出；oklch → exit 1 报出；**rgb → exit 0「对比度全部达标」**；**hsl → exit 0**；**命名色 → exit 0**；**末行少一个分号 → exit 0** | **4 个假绿**，且都报「全部达标」 |
| V4 | 「服务端判定不会漏」 | `utils/contrast-check.ts:84` 只遍历 `light`/`dark`；探针里某品牌 primary/primary-foreground=1.61，报告里**根本不出现** | **品牌集完全没被判定** |
| V5 | 「AI 生成的主题也过同一套闸门」 | `utils/ai/` 与 `app/api/generate-theme/` 里 grep `evaluateThemeContrast|PRESET_CHECKS` **零命中**；`utils/ai/apply-theme.ts` 只做「丢弃非法色回退」 | **AI 产出不过判定**，只在 publish 时才提示（且只提示不拦） |
| V6 | 「发布前会跑对比度」 | `actions/community-themes.ts:321` 跑 `evaluateThemeContrast`，但**只提示不阻断**；且 `scripts/check-presets.mjs:149` 对无法解析的颜色记 `soft`（跳过） | 判定存在，但**品牌不参与**、**解析不了即跳过** |
| V7 | 「npm 上发布的 CLI 能用 check --file」 | 拉取 `ztheme-cli@0.0.2` tarball：`grep -c -- '--file'` = **0**（本地 = 3）。用它跑 `check --file X` → 把路径当 slug 去请求 `/r/themes/X` → 404/500，exit 1 | **已发布版没有这个能力**（本地 `bb78ceae` 加的，忘了发版） |
| V8 | 「CLI 有自动化保护」 | `tests/` 下 24 个测试文件**无 CLI 相关**；`.github/workflows/ci.yml` 只有 verify/build 两个 job，grep `cli` = 0 行 | **零测试零 CI** |
| V9 | 「规则可被机器判定」 | `utils/preset-rules.ts` 的 `radius`/`type`/`elevation`/`forbidden` 是文字与半结构化描述；真正能自动判的只有对比度一项；42 套里仅 3 套 curated，39 套 derived | **大部分不可执行** |
| V10 | 「agent 能读不能写」 | `lib/oauth.ts:37` 只有 `themes:read`/`profile:read`；`/api/v1/themes` 仅 GET；版本 diff 只有 server action，无 HTTP 面 | **只读**，闭环断在最后一步 |
| V11 | 「给 agent 的入口够轻」 | `/r/themes/registry.json` = **294,299 字节**（≈9.2 万 token）；单主题 5,014；rules 1,078；`/llms.txt` 11,023。而「AI 接入」弹窗第一条给的就是这个 registry.json | **入口太重**，agent 一次拉索引就吃掉大半上下文 |
| V12 | 「registry 名字前后一致」 | 索引里 `items[].name` = `modern-minimal`（slug），单主题 `/r/themes/modern-minimal` 的 `name` = `Modern Minimal`（label） | 同一主题两个名字，**待核实**是否影响 `shadcn add` |
| V13 | 「服务端判定支持 hsl」 | `utils/contrast-check.ts` 的 `luminance()` 不认 hsl；探针 `luminance("hsl(0 0% 100%)")` → `null` | **不认**，被判为「无法解析 → 跳过」 |
| V14 | 「颜色格式解析交给成熟库即可」 | culori 实测：hex/rgb/hsl/oklch/命名色全认；**`color-mix()` 解析失败**；`transparent` 被当成纯黑（亮度 0） | color-mix 与 transparent **必须显式处理**，不能交给库默认行为 |

---

## 1. 判断与原则

**判断**：LLM 让「生成一套配色」变得毫无价值——任何模型几秒就能出。Ztheme 的护城河不能留在生成，
只能落在「**可被机器验证的设计契约**」上：主题 = 令牌 + 规则 + 判定，且这套契约能被 AI 读、
能被 CI 执行、能被 agent 写回。

**HTTP 取代不了的部分只有一件事：在用户自己的仓库里干活。** 这决定了 CLI 的定位：

- HTTP 已覆盖「读」（registry / rules / DTCG / tokens / brands / llms.txt）——agent 用 curl 更快，`list`/`show` 两个命令不值得投入；
- HTTP **覆盖不了**「在用户仓库里读文件、比对、退出码、幂等写回」——这才是 CLI 的位置。

**原则**：

1. **先风险后增长**：先修「静默放行」（判定与 CLI），再做差异化（规则可执行、写回、脚手架）。
2. **判定只有一份算法**：阈值已单源，算法也要单源；谁都要判定就调同一处，不许各自复制。
3. **解析不了必须出声**：无法解析的颜色/变量报「无法判定」，**不许静默跳过**——静默跳过比不检查更危险。
4. **每批零行为回退**：合入前要有可验证的「没变坏」证据（`npm run verify` 全绿 + 针对性用例 + 构建通过）。
5. **数字实测**：本文所有数字来自 2026-11-27 实跑，后续执行台账随做随记，不事后补写。
6. **CLI 保持零依赖**：不引入 commander/chalk 等；判定能力通过 HTTP 复用服务端，不把算法抄进 CLI。

---

## 2. 批次实施计划（依次执行，每批可独立验收与回滚）

### 批次 A（P0）— 判定收敛成一份：`POST /r/check` + 服务端唯一算法

**现状问题**：4 份亮度实现（V1）、格式支持各不相同（V2）、静默跳过（V13/V14）。根因是判定散在
「门禁脚本 / 服务端 util / 客户端面板 / CLI」四处，各自实现。

**目标**：全站只有一份判定算法（服务端），其余入口通过 HTTP 调它；解析不了就报「无法判定」。

**改动点**：

- `utils/contrast-check.ts`：升级为**唯一实现**——
  - `luminance()` 支持 hex / rgb / hsl / oklch / 命名色（用仓库已有依赖 culori，与客户端面板一致）；
  - `color-mix()` 显式判为「无法判定」（culori 解析失败，V14）；`transparent` 显式判为「无法判定」（不能当纯黑）；
  - `evaluateThemeContrast()` 扩展为**遍历品牌集**（`styles.brands.<id>.light/dark`），报告项前缀品牌名；
  - 返回值加 `unknown: string[]`（哪些配对因无法判定而没验），**不再静默 continue**。
- `scripts/check-presets.mjs` → 改为 `scripts/check-presets.ts`（仓库已有 tsx，`node --import tsx` 实测可跑 TS 脚本），
  删除自带的 `luminanceFromColor`，改 import 唯一实现；C3 对无法解析的颜色由 soft 升级为 **hard**（现状是跳过）。
- `utils/contrast-checker.ts`（客户端面板）改为复用唯一实现，不再自带 culori 版。
- `cli/ztheme.mjs`：**删除自带的 `luminance`**，改为把解析出的 CSS 变量 POST 给站点判定。
- 新增 `app/r/check/route.ts`：`POST` 收 `{ light, dark, brands? }`，用唯一实现算，
  返回 `{ fails[], warns[], unknown[], boundary, pairs }`。契约与 `/r/themes/<slug>/rules` 的 `checks` 同源。
- `app/r/themes/[slug]/rules/route.ts` 的 `checks` 保持不变（仍是阈值契约），另在响应里带上「本主题实测结果」供 agent 参考。

**验收**：

- 新增 `tests/contrast-single-source.test.ts`：同一组颜色（含 hex/rgb/hsl/oklch/命名色/color-mix/transparent）
  经「唯一实现」与「客户端面板旧路径」对比，数值一致；color-mix 与 transparent 进 `unknown` 而非被跳过；
- 品牌集里的低对比度配对**出现在报告里**（带品牌名前缀）；
- 门禁脚本对含 color-mix 的主题报 hard（不再跳过）；
- `npm run verify` 全绿 + `npm run build` 通过。

**复杂度**：中。**依赖**：无（先做，其余批次都建立在它上面）。

---

### 批次 B（P0）— CLI 修好并发布 0.0.3：CSS 解析、`--file`、测试与 CI

**现状问题**：已发布版缺 `check --file`（V7，外部用户根本用不了唯一能进 CI 的入口）；
4 个假绿（V3）；零测试零 CI（V8）；CSS 变量解析依赖末尾分号。

**目标**：CLI 的判定结果可信、可发版、有人守。

**改动点**：

- `cli/ztheme.mjs`：
  - CSS 变量解析不再要求末尾分号（改用「按 `;` 切分 + 允许最后一段无分号」或等价的健壮写法）；
  - 解析出的变量对 **POST `/r/check`** 取判定结果（批次 A 的唯一实现），本地不再有亮度算法；
  - 「无法判定」的配对要打印出来并让 `--strict` **判失败**（不能当达标）；
  - `check --file` 支持多文件与目录（一次 CI 跑完整个项目）。
- `cli/package.json`：版本 0.0.2 → **0.0.3**；`files` 保持 `ztheme.mjs`/`README.md`/`LICENSE`（无新增文件）。
- 新增 `tests/cli.test.ts`：用 `node:http` 起一个假站点（返回固定 checks 与判定结果），
  跑 CLI 子进程，断言：hex/rgb/hsl/命名色四种写法**判定结果一致**；缺分号不丢变量；无法判定时 `--strict` 非零退出。
- `.github/workflows/ci.yml`：新增 `cli` job（跑 `tests/cli.test.ts` + `node cli/ztheme.mjs --help` 冒烟）。
- `cli/README.md`：把「尚未做」清空（`init` 挪到批次 F），补 0.0.3 的变更说明。

**验收**：

- 本地实跑矩阵：hex / rgb / hsl / oklch / 命名色五种写法给出**同一个判定**；末行无分号仍报出；
  color-mix / transparent 报「无法判定」且 `--strict` exit 1；
- `npx ztheme-cli@0.0.3 check --file <globals.css> --strict` 对不达标配色 exit 1、对达标配色 exit 0；
- `npm run verify` 全绿；CI 新 job 绿。

**复杂度**：小到中。**依赖**：批次 A（判定接口）。
**外部条件**：`npm publish` 需要 2FA 一次性密码（`auth-and-writes`），需维护者在可交互终端执行；
发布后用 `curl -s https://registry.npmjs.org/ztheme-cli` 核对 `dist-tags.latest` 与 `versions`（不信 `npm view` 默认值，可能命中镜像）。

---

### 批次 C（P0）— AI 生成即过闸门：产出自带判定，必要时自动修

**现状问题**：AI 产出的主题**不过判定**（V5），非法色会被丢弃但低对比度不会被发现；
用户看到的「AI 生成结果」与「手工做的」在质量上无差别。

**目标**：AI 产出落地前先过批次 A 的判定；能自动修就修，不能修就明确告诉用户哪一对不达标。

**改动点**：

- `utils/ai/apply-theme.ts`：合并非法色回退后，**接着跑判定**（含品牌集）；
  对不达标的配对做**一次自动修复**（复用 `utils/hsl-adjust.ts` 的 `adjustColorByHsl`，调前景/背景明度直到过阈值），
  修完仍不达标才提示，且提示要指名 `light primary/primary-foreground=1.61` 这种可定位的项。
- `app/api/generate-theme/route.ts`：流结束后对最终 styles 跑一次判定，把结果带进响应（供前端提示与 agent 消费）。
- 自动修复必须**只改被判不合格的那一对**，其余令牌不动（用 `utils/theme-token-diff.ts` 的令牌级 diff 做前后对比，写进用例）。

**验收**：

- 新增用例：构造 1.61 的配对 → AI 落地路径自动把它修到阈值内，或明确报出该项；
- 修复前后令牌级 diff 只包含被判定不合格的那一对；
- `npm run verify` 全绿。

**复杂度**：中。**依赖**：批次 A。

---

### 批次 D（P1）— 规则可执行化：从「散文」到「可判定的断言」

**现状问题**：规则层是 Ztheme 相对通用 token 工具的差异点，但 42 套里 39 套是 derived，
且 `forbidden` 是自然语言——agent 读了也不知道「对/错」（V9）。

**目标**：`/r/themes/<slug>/rules` 的 `rules` 里，除了说明性字段，再给出**机器可判**的结构化断言；
并让判定接口能返回「这些断言是否满足」。

**改动点**：

- `utils/preset-rules.ts`：`forbidden: string[]` 之外新增 `assertions: RuleAssertion[]`（结构化），例如
  `{ kind: "no-shadow", scope: "flat" }`、`{ kind: "radius-tier", token: "control", expect: "md" }`、`{ kind: "tracking", expect: "normal" }`；
  派生规则同步产出可判定的部分，curated 的 3 套人工补全。
- `app/r/check/route.ts`：接受可选 `rules`，逐条返回 `{ kind, ok, detail }`。
- `app/r/themes/[slug]/rules/route.ts`：响应里带上 `assertions` 与本主题的实测判定结果。
- `cli/ztheme.mjs`：`check` 增加 `--rules` 模式，按断言校验本地 CSS。

**验收**：

- `/r/themes/<slug>/rules` 的每套主题都有 `assertions`，且 `curl` 回来的判定逐条带 ok；
- CLI `--rules` 对违反断言的 CSS 报错退出；
- 42 套预设的断言全部可判定（无 `unknown`）；
- `npm run verify` 全绿。

**复杂度**：中。**依赖**：批次 A。

---

### 批次 E（P1）— agent 写回：`themes:write` 作用域 + 版本 diff 的 HTTP 面

**现状问题**：agent 只能读（V10）。典型闭环「读契约 → 生成 → 自检 → 落库 → 出分享链接」断在最后一步，
人还得手动把 agent 的产出搬进编辑器。

**目标**：授权 agent 能把校验通过的主题写回账号，并能看版本差异。

**改动点**：

- `lib/oauth.ts`：`VALID_SCOPES` 增加 `themes:write`（或 `themes:manage`），授权页与 token 发放处同步；
- `app/api/v1/themes/route.ts`：新增 `POST`（创建）与 `PATCH`（更新），**必须过批次 A 的判定**（不达标 422 并给判定明细）；
  复用 `actions/themes.ts` 的 `createTheme`/`updateTheme`（含配额与归属校验），不要另写一套；
- 新增 `GET /r/themes/<id>/versions` 与 `GET /r/themes/<id>/diff?from=&to=`（或 `/api/v1/themes/<id>/versions`），
  把已有的 `listThemeVersions`/`getThemeVersionDiff`/`diffThemeVersions` 暴露成 HTTP，**归属校验沿用现有 action**；
- 写回后同样落一条版本快照（与人工保存一致）。

**验收**：

- 用 `themes:write` token POST 一个达标主题 → 201，返回 id 与可访问链接；不达标 → 422 带判定明细；
- 只读 token 调 POST → 403；
- 他人主题的 versions/diff → 404（与现有可见性口径一致）；
- `npm run verify` 全绿。

**复杂度**：中。**依赖**：批次 A（判定）、批次 C（自动修复可复用）。
**风险**：新增写接口意味着 agent 能改用户数据——必须限流、留痕（版本快照已覆盖）、且作用域默认不发。

---

### 批次 F（P2）— 给 agent 的轻量入口 + `ztheme init` 与锁文件

**现状问题**：给 agent 的第一条入口是 294KB 的 registry.json（V11，约 9.2 万 token）；
CLI 缺 `init`（用户项目里没有「本项目设计系统」的上下文，模型就各写各的）；CLI 缺版本锁定（台账 G3 仍挂着）。

**目标**：agent 拉索引不烧上下文；用户项目里有可执行的「本项目主题契约」。

**改动点**：

- 新增 `GET /r/themes/index.json`（轻量索引）：每套只给 `slug`/`label`/`intent`/`primary`/`rulesUrl`/`jsonUrl`，
  目标 **< 8KB**；「AI 接入」弹窗**第一条换成它**，registry.json 降为「要完整 cssVars 时再用」。
- `/llms.txt` 同步改成指向 index.json。
- `cli/ztheme.mjs` 新增 `init`：
  - 写 `@import` 与 Tailwind v4 `@theme inline` 映射；
  - 生成 `AGENTS.md` 片段（主题令牌表 + 规则断言 + 禁止项 + 「改完跑 `ztheme check --strict`」）；
  - 生成 `.ztheme/theme-lock.json`（slug + 锁定时的判定摘要）。
- `cli/ztheme.mjs` 新增 `check --lock`：本地 CSS 与锁定摘要不一致时报漂移（防「站点主题更新了、项目还停在旧版」）。

**验收**：

- `/r/themes/index.json` 实测 < 8KB，且含 42 套齐全；
- `ztheme init` 在空目录跑一次，产出 `globals.css` 片段 + `AGENTS.md` + 锁文件，`ztheme check --file` 通过；
- `ztheme check --lock` 在锁文件与站点主题不一致时报出差异；
- `npm run verify` 全绿。

**复杂度**：中。**依赖**：批次 A（index 与锁文件都要判定摘要）。

---

## 3. 执行台账

> 如实说明：本表在**本轮六批全部落地之后**一次性回填（原文写的是「随做随记」）。
> 每行的证据都是当时实跑的输出，重跑可复现；提交号可 `git show --stat` 核对。

| 批次 | 状态 | 关键改动 | 验收证据 | 完成时刻 / 提交 |
|---|---|---|---|---|
| A 判定收敛 | ✅ 完成 | `utils/contrast-check.ts` 成唯一实现（culori 全格式；带 brands；unknown 三档）；新增 `POST /r/check`；门禁 `.mjs → .ts` 不再自带数学；客户端面板委托同一实现 | `npm run verify`=0；42 套预设 C3-a 0 / C3-b 6 / C3-c 28 / C3-u 0（与改造前逐条一致）；`curl POST /r/check` 返回 `brand:acme light primary/primary-foreground=1.61`；`tests/contrast-single-source.test.ts` 4 例 | 2026-11-27 21:0x / `80d63970` |
| B CLI 修好并发 0.0.3 | ✅ 完成 | CLI 删掉自带亮度算法 → POST `/r/check`；未知项单列且 `--strict` 判失败；CSS 解析不再要求末尾分号；`check --file` 支持目录；`tests/cli.test.ts`（假站点跑子进程）+ CI `cli` job | hex / rgb / hsl / 命名色四种写法均判 `1.61` 且 exit 1；`color-mix`/`transparent` 报「无法判定」且 `--strict` exit 1；末行缺分号仍读到变量；目录跑 5 文件出合计 | 2026-11-27 21:1x / `a26d964e` |
| C AI 生成过闸门 | ✅ 完成 | 新增 `utils/ai/contrast-repair.ts`（OKLCH 的 L 轴推前景色，只改不合格那一对）；`apply-theme` 落地前先修再报；`generate-theme` 的 metadata 带 `contrast` | `tests/ai-contrast-repair.test.ts` 4 例：1.61 修到 ≥3、令牌级 diff 只碰那一对、已达标不动、推不动如实报 remaining、品牌集参与 | 2026-11-27 21:2x / `95c16d6f` |
| D 规则可执行化 | ✅ 完成 | `preset-rules` 新增 `RuleAssertion`/`assertionsFor`/`evaluateAssertions`（只收 4 类可判定：圆角档位 / 字距 / 深浅底明暗）；rules 接口带 `assertions`+`assertionResults`；`/r/check` 接受 `assertions`；CLI `--rules` | 42 套断言全部可判定且全部满足（`tests/preset-assertions.test.ts`）；`curl /r/themes/modern-minimal/rules` → assertions 6 / allOk true；CLI `--rules` 报「6 条全部满足」，改 1.5rem 圆角后 `--strict` exit 1 | 2026-11-27 21:3x / `78ee45c6` |
| E agent 写回 | ✅ 完成 | `themes:write` 作用域；`POST /api/v1/themes`（不达标 422 不落库、配额 402）、`PATCH`（带 styles 时同闸门）、`GET …/versions`、`GET …/diff`；actions 加可选 `actingUserId`，归属/配额/版本快照不另写 | `tests/v1-themes-write.test.ts`：不达标 422 且库中 0 条、只读令牌 403、达标 201 带 url、版本可读、他人主题 404、PATCH 422 / 改名 200 | 2026-11-27 21:4x / `a47e9fef` |
| F 轻量入口 + init + 锁 | ✅ 完成 | `GET /r/themes/index.json`（实测 **7,445 B**）；llms.txt 与「AI 接入」弹窗首条换成它；CLI `init`（CSS + AGENTS.md 标记块 + 锁文件）与 `check --lock`；版本 0.0.3 → 0.0.4 | `curl -w size_download` = 7445；`init` 产出三件套、`check --lock` 无漂移 exit 0、伪造 digest 后报漂移且 `--strict` exit 1；`tests/theme-index.test.ts` 3 例 | 2026-11-27 21:5x / `c0f22bcf` |

### 3.1 执行期发现的偏差（方案写作时不知道的事实）

1. **仓库在方案落盘后又被改过**：`utils/contrast-apca.ts` + `scripts/lib/apca.mjs` + `data/apca-parity.json` + `check:parity` / `check:aesthetics` 是另一会话同期加进来的。
   于是方案 §0 的 V1「4 份亮度实现」在执行时实际是 **4 份 WCAG + 2 份 APCA**。
   本次只收敛 WCAG 那 4 份（现在 1 份 TS + CLI 零实现）；APCA 的 TS/mjs 双实现有 parity 快照锚定，属既有设计，未改动。
2. **`index.json` 没照方案给 `jsonUrl`**：给上会到 9.4KB，违反 < 8KB。单套 JSON 就是 `base + /r/themes/{slug}`，去掉后 7,445 B；已在 `$comment` 里写清推导方式。
3. **断言只做 4 类，没做方案举例里的 `no-shadow`**：Tailwind v4 默认就带 `shadow-*` 令牌，「有没有 shadow 令牌」判不出「该不该加阴影」。判不了的留在 `forbidden` 当人写建议——把判不了的写成断言只会制造永远 unknown 的假门。
4. **`init` 的 `--force` 被去掉**：写入本来就幂等（标记块替换 + 文件覆盖），多一个开关只会让人以为「不加 force 就不覆盖」。
5. **2 套预设没有 `radius` 令牌**（doom-64 / neo-brutalism）：断言按生效默认 0.5rem 判，detail 里注明「未声明、按默认值」，不让门永远红。

## 4. 收口汇总

**最终验证**：`npm run verify` = 0（tsc + lint + `node:test` 106 例全过 + 文案 / i18n / 预设门禁 / parity / 美学 / 规则 / EOL）。

**各批次关键证据（重跑命令）**：

| 证据 | 命令 | 期望 |
|---|---|---|
| 判定唯一实现 | `node --import tsx --test tests/contrast-single-source.test.ts` | 4 例全过 |
| 预设门禁不变 | `npm run check:presets` | C3-a 0 / C3-b 6 / C3-c 28 / C3-u 0，exit 0 |
| CLI 四写法同判 | `node --import tsx --test tests/cli.test.ts` | 5 例全过 |
| AI 自动修复 | `node --import tsx --test tests/ai-contrast-repair.test.ts` | 4 例全过 |
| 断言可判定 | `node --import tsx --test tests/preset-assertions.test.ts` | 42 套 0 失败 |
| agent 写回闸门 | `node --import tsx --test tests/v1-themes-write.test.ts` | 422/403/201/404/PATCH 全过 |
| 轻量索引体积 | `curl -s -o /dev/null -w '%{size_download}' $BASE/r/themes/index.json` | 7445（< 8192） |
| 主题锁 | `npx ztheme-cli init modern-minimal && npx ztheme-cli check --lock` | 三件套 + 「无漂移」 |

**仍然没做的（当时写在 §5，结论不变）**：CLI 自带算法、完整 MCP server、规则默认 block 用户主题、registry.json 继续做大。

### 4.1 发布记录（2026-11-27 21:3x，含两个当场发现的问题）

**已发布**：ztheme-cli 0.0.4 → 0.0.5，latest 指向 0.0.5。

| 版本 | shasum | 核验方式 |
|---|---|---|
| 0.0.4 | d5006642fb546246465cb9a53696f2bb65297313 | 从 registry.npmjs.org 拉 tarball 复算 sha1，与本地 npm pack 逐字一致 |
| 0.0.5 | 5526d36cbf564a960979479a069adccad8843190 | 同上 |

**坑 1：npm publish 包名@版本 必然 ETARGET。** 这条命令的语法是「publish 一个本地目录或 tarball」，
写成「包名@版本」会被当成「去 registry 找这个包」，而它正是你要发的东西 —— 先有鸡还是先有蛋。
正确做法是 cd cli 之后 npm publish --registry=https://registry.npmjs.org。

**坑 2：CLI 打印 + 号之后，registry 仍报 latest=0.0.2 持续约 100 秒**
（实测 0.0.4 要轮询 5 次、0.0.5 要 6 次才可见）。所以「npm 已接受」不等于「registry 可查」：
发布后必须直查 https://registry.npmjs.org/<pkg> 的 dist-tags.latest 与 versions，
**不能用 npm view** —— 本机 registry 指向 npmmirror，读到的是镜像值。

**坑 3（0.0.4 的真实缺陷 → 0.0.5）**：init --dir <绝对路径> 会把本机绝对路径写进 AGENTS.md
（check --file C:/Users/.../ztheme/x.css）。AGENTS.md 是要提交进仓库的，那条命令换台机器就跑不了。
0.0.5 改成 ztheme/<slug>.css（相对项目根），并在 tests/cli.test.ts 加了「AGENTS.md 不得含本机绝对路径」的断言。

**发布后核验（不只看 + 号）**：把 tarball 拉下来解开，直接 grep 关键实现 ——
--file 出现 9 次（0.0.2 是 0 次，正是当初那个「入口没发出去」的根因）、const luminance 赋值 0 次、
init / --lock / /r/check 各存在；再用发布出来的文件对本地站点跑 check --file（坏配色 exit 1）、
init（打印相对路径）、check --rules（6 条断言全过）、check --lock（无漂移）。

## 5. 不建议做

| 项 | 理由 |
|---|---|
| 让 CLI 自带一份亮度算法 | 批次 A 已把判定收进服务端；CLI 再抄一份就是第五份漂移源，且 npm 包的算法与服务端不一致时，CI 会给出与站点不同的结论 |
| 直接做完整 MCP server | 纯 HTTP 全链路已覆盖「读」；MCP 会变成第二套真源。若要照顾 MCP 生态，只做**只读薄适配**（映射到已有 HTTP 端点，零业务逻辑） |
| 规则默认 block 用户主题 | 会把创作者挡在门外；没有「一键修复」就不该 block（沿用台账 §5 的结论） |
| 把 registry.json 继续做大 | 已经是 9.2 万 token；应做减法（批次 F）而不是加法 |
| 给 `/r/themes/<slug>` 换 name 去迁就 slug 一致性 | V12 的实际影响（是否影响 `shadcn add`）未核实，先查清再动，避免破坏现有安装路径 |

## 6. 待核实与开放问题

1. **V12：registry 名字不一致的实际影响**——索引用 slug、单主题用 label，`shadcn add` 是否受 name 形态影响？
   （实测 `registryItemSchema.safeParse({name:"Modern Minimal"})` 通过，schema 层面不拒；CLI 行为需装 shadcn 实测。）
2. **`color-mix()` 怎么判**——culori 解析失败。是「无法判定」还是引入 color-mix 解析器？本轮取前者（保守出声）。
3. **C3 边界值 2.6 是经验值**，需真实用户反馈校准（沿用台账 §6 第 2 条，本轮未变）。
4. **`transparent` 的判定语义**：本轮按「无法判定」处理；若产品上认为它等价于「不参与对比」，需改判定口径并补用例。
5. **判定接口的公开与限流**：`/r/check` 是否需要限流与缓存（纯计算、无副作用，但可能被刷）。
6. **发布纪律**：本轮起，CLI 的任何功能改动必须与版本号同步，并在 PR 里说明「是否需要发版」——
   V7 就是「本地加了、忘了发」造成的功能缺失。
