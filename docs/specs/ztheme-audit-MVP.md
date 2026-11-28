# Ztheme audit MVP 规格（2026-11-28）

> 本文把《Ztheme-AI 开发时代价值与基础设施反哺报告（2026-11-28）》的批次 A 细化到可直接实现。
> 目标不是「再做一个 checker」，而是让 Ztheme 第一次进入用户的仓库和 PR。
> 所有决定都写成可验收的契约；实现时如发现契约不可行，先改本文，再改代码。

---

## 1. 背景与目标

AI 生成的代码最容易破坏设计系统的地方，不在令牌文件，而在组件源码：`bg-[#3b82f6]`、`p-[13px]`、`rounded-[7px]`、`style={{ color: "#666" }}`。现有 `ztheme check --file` 只解析 CSS 令牌文件，看不到这些。

**目标（MVP）**

- 提供 `ztheme audit`：扫描真实仓库的 TSX/JSX/TS/JS 源码，报出高置信度的设计漂移。
- 结果同时服务三类消费者：人（摘要）、CI（退出码 + PR 评论）、agent（`--json`）。
- 零依赖、Node 18+、与现有 CLI 的「判定不复制算法」原则一致。
- 默认只告警，不阻断风格问题；只有显式配置为 error 的规则才失败。

**非目标（MVP 不做）**

- 不解析动态拼接的 className、CSS-in-JS 复杂表达式。
- 不扫描 `.css` 文件（v1.1 再做；避免与令牌定义混淆）。
- 不做自动改写（`--fix` 放到批次 B）。
- 不做暗色模式完整性、CJK 排版（批次 C）。
- 不引入 AST、不引入第三方依赖。

---

## 2. 命令契约

```bash
ztheme audit [path] [options]
```

### 2.1 参数

| 参数 | 含义 | 默认 |
|---|---|---|
| `path` | 扫描根目录；位置参数 | 当前目录 |
| `--json` | stdout 只输出 JSON；人类提示走 stderr | 关 |
| `--theme <slug>` | 对照主题；没有 lock 时使用 | 读 lock / 配置 |
| `--max-warnings <n>` | warn 超过 n 时退出 1；0 表示零容忍 | 不限制 |
| `--quiet` | 人类模式只打印摘要 | 关 |
| `--help` | 打印用法 | 关 |

CI 场景可用 `ZTHEME_THEME`、`ZTHEME_MAX_WARNINGS` 覆盖同名参数（与现有 `ZTHEME_BASE` 一致）。
规则断言仍由 `ztheme check --file … --rules <slug>` 负责；audit 不重复实现。

### 2.2 主题与令牌来源（按优先级）

1. `--theme <slug>`。
2. `.ztheme/audit.json` 的 `theme`。
3. `.ztheme/theme-lock.json` 的 `slug`。
4. 都找不到：仍然扫描，但**不做「最近 token」建议**，并在摘要里说明原因。

令牌值来源：

1. 有 lock 且 `ztheme/<slug>.css` 存在：直接解析本地 CSS（离线）。
2. 否则请求 `GET <BASE>/r/themes/<slug>`，取 `cssVars.light/dark`。
3. 请求失败：不阻断扫描，只关闭建议，stderr 提示一次。

> 不在 audit 里复制对比度算法。audit 的职责是静态漂移；对比度仍由 `check` / `POST /r/check` 负责。

### 2.3 退出码

| 码 | 含义 |
|---|---|
| `0` | 没有 error；warn 未超过 `--max-warnings` |
| `1` | 有 error，或 warn 超过阈值 |
| `2` | 参数/配置/文件系统/网络错误（不是「代码有问题」） |

---

## 3. 扫描范围

### 3.1 默认包含

只扫描存在的前缀：`app/`、`components/`、`src/`、`pages/`。若一个都不存在，退回当前目录。

扩展名：`.tsx`、`.jsx`、`.ts`、`.js`。

### 3.2 默认排除

`node_modules/`、`.next/`、`.git/`、`dist/`、`build/`、`coverage/`、`.ztheme/`、`ztheme/`、`components/ui/`（上游 shadcn 组件，避免误报；可由配置重新包含）、`**/icons/**`（品牌图标常有固定的品牌色），以及生成的图片路由 `**/opengraph-image.tsx`、`**/twitter-image.tsx`、`**/icon.tsx`、`**/apple-icon.tsx`（它们不参与主题换肤）。

单文件大于 1 MB 跳过，并在 JSON 的 `skipped` 里记录原因。

### 3.3 配置覆盖

`.ztheme/audit.json`：

```json
{
  "theme": "modern-minimal",
  "include": ["app", "components", "src"],
  "exclude": ["components/ui", "**/*.test.tsx"],
  "severity": {
    "no-arbitrary-size": "warn",
    "no-inline-color": "error"
  },
  "ignore": [
    { "rule": "no-arbitrary-size", "file": "app/experiments/**" },
    { "rule": "no-hardcoded-color", "value": "#123456" }
  ],
  "maxWarnings": 50
}
```

优先级：命令行 > `.ztheme/audit.json` > 默认。未知字段只警告，不报错（向前兼容）。

---

## 4. 检测规则（v1）

只上高置信度模式。所有规则默认 `warn`；`severity` 可覆盖为 `off` 或 `error`。

### R1 `no-arbitrary-color`

Tailwind 任意色值：

- `bg-[#…]`、`text-[#…]`、`border-[#…]`、`fill-[#…]`、`stroke-[#…]`、`from-[#…]`、`via-[#…]`、`to-[#…]`、`ring-[#…]`、`outline-[#…]`（含 `rgb()/hsl()/oklch()` 写法）。
- 只在字符串字面量里匹配；不要求它一定在 `className` 里（`cn()` 的参数同样命中）。

示例：

```tsx
<div className="bg-[#3b82f6] text-[rgb(17_24_39)]" />
```

值里包含 `var()` 的主题渐变不报——它已经由主题驱动，不是硬编码。

### R2 `no-arbitrary-size`

Tailwind 任意尺寸：

- `rounded-[…]`、`p-[…]`、`px-[…]`、`py-[…]`、`m-[…]`、`mx-[…]`、`my-[…]`、`gap-[…]`、`space-x-[…]`、`space-y-[…]`、`shadow-[…]`。

只在字符串字面量里匹配；`w-[…]`、`h-[…]`、`size-[…]` 这类布局尺寸 v1 先不报，避免把有意为之的 `h-[550px]` 当漂移；`text-[…px]` 也留到 v1.1（微型标签的一像素差异常是有意的）。`var()`、`calc()`、`inherit`、`auto`、`full` 等语义值，以及 `ch`、`em`、`lh` 这类相对单位也不报。

### R3 `no-inline-color`

行内样式里的颜色属性：

```tsx
<div style={{ color: "#666", backgroundColor: "rgb(0 0 0 / 50%)" }} />
```

匹配 `style={{ … }}` 内的 `color`、`background`、`backgroundColor`、`borderColor`、`fill`、`stroke`、`boxShadow`，值为颜色字面量或含颜色字面量的字符串。值里包含 `var()` 的行内样式不报。

### R4 `no-hardcoded-color`

非 style、非 class 的裸色值（例如 TS 常量、配置对象、图表数据）：

- 只匹配「看起来像 UI 颜色」的字符串：`#rgb/#rrggbb/#rrggbbaa`、`rgb(a)`、`hsl(a)`、`oklch()`。
- 排除：注释、URL、正则、测试文件、`data/`、`config/theme` 这类令牌定义目录；具体路径默认排除 `**/*.test.*`、`**/*.spec.*`、`**/fixtures/**`。
- 该规则默认 `off`，避免把业务数据里的颜色当漂移；需要时显式打开。

> R4 是「可选严格模式」，不是 MVP 的主路径。主路径是 R1–R3。

### 4.1 建议（suggestion）

只对颜色给建议；尺寸只报不猜。

- 把命中颜色与主题的 `background/foreground/primary/secondary/accent/muted/destructive/border/ring` 及 `chart-1..5` 做 OKLab 距离比较。
- 距离 `< 2` 视为同一颜色，建议对应 token；`< 10` 给「接近」建议；否则 `null`。
- 建议只作为字符串返回（如 `--primary`），不自动改代码。

### 4.2 抑制

支持三种写法，作用到下一行或同一行：

```tsx
// ztheme-ignore-next-line no-arbitrary-color
<div className="bg-[#3b82f6]" />

{/* ztheme-ignore-next-line no-arbitrary-size */}
<div className="p-[13px]" />

<div className="p-[13px]" /> {/* ztheme-ignore no-arbitrary-size */}
```

规则名可省略（忽略下一行全部规则）；省略时 JSON 里 `ignored` 计数。

---

## 5. 输出

### 5.1 人类模式

```
ztheme audit · 128 个文件 · 12 条告警 · 0 条错误
主题 modern-minimal（lock 0.0.5）

app/dashboard/page.tsx
  42:18  warn  no-arbitrary-color  bg-[#3b82f6]  →  --primary
  57:9   warn  no-arbitrary-size   p-[13px]

前 10 条已展示；完整结果用 --json。
```

`--quiet` 只打印第一行与退出原因。

### 5.2 JSON 模式

stdout 只输出一个 JSON 对象；进度/错误走 stderr。

```json
{
  "schemaVersion": 1,
  "tool": "ztheme-cli",
  "toolVersion": "0.0.6",
  "generatedAt": "2026-11-28T12:00:00.000Z",
  "theme": { "slug": "modern-minimal", "source": "lock", "suggestions": true },
  "config": { "path": ".ztheme/audit.json", "maxWarnings": 50 },
  "summary": { "files": 128, "errors": 0, "warnings": 12, "ignored": 2, "skipped": 0 },
  "findings": [
    {
      "file": "app/dashboard/page.tsx",
      "line": 42,
      "column": 18,
      "rule": "no-arbitrary-color",
      "severity": "warn",
      "value": "#3b82f6",
      "evidence": "bg-[#3b82f6]",
      "suggestion": "--primary"
    }
  ],
  "errors": []
}
```

字段约定：

- `file` 一律相对扫描根，使用 `/`。
- `line` / `column` 从 1 开始。
- `severity` 是规则生效后的最终级别。
- `suggestion` 可以为 `null`。
- `errors` 只放「无法扫描」的原因，不放代码问题。

---

## 6. GitHub workflow

不做 GitHub App，做一个可复用的 workflow，放在本仓库：

`.github/workflows/ztheme-audit.yml`

```yaml
name: Ztheme audit
on:
  workflow_call:
    inputs:
      path:
        type: string
        default: "."
      theme:
        type: string
        default: ""
      max-warnings:
        type: string
        default: ""
permissions:
  contents: read
  pull-requests: write
jobs:
  audit:
    runs-on: ubuntu-latest
    steps:
      - uses: actions/checkout@v4
      - uses: actions/setup-node@v4
        with: { node-version: 20 }

      - id: scan
        continue-on-error: true
        run: |
          set +e
          npx --yes ztheme-cli@0.0.6 audit "${{ inputs.path }}" --json > ztheme-audit.json
          echo "status=$?" >> "$GITHUB_OUTPUT"
        env:
          ZTHEME_THEME: ${{ inputs.theme }}
          ZTHEME_MAX_WARNINGS: ${{ inputs.max-warnings }}

      - if: always()
        uses: actions/upload-artifact@v4
        with:
          name: ztheme-audit
          path: ztheme-audit.json

      - if: always()
        uses: actions/github-script@v7
        with:
          script: |
            // 读 ztheme-audit.json；按 <!-- ztheme-audit --> 标记更新同一条评论。
            // 评论只贴摘要 + 前 10 条，完整结果在 artifact。
            // JSON 解析失败时贴一条「扫描未完成，请看日志」，不吞错。

      - if: always() && steps.scan.outputs.status != '0'
        run: exit 1
```

消费方：

```yaml
name: PR
on: pull_request
jobs:
  design:
    uses: zuoyunlai/Ztheme/.github/workflows/ztheme-audit.yml@main
    with:
      theme: modern-minimal
```

实现约束：

- 评论逻辑用 `actions/github-script` **内联**，不依赖调用方仓库里的脚本（reusable workflow 检出的是调用方代码）。
- 评论必须按 `<!-- ztheme-audit -->` 标记**更新已有评论**，不允许每次 push 新增一条。
- 扫描步骤 `continue-on-error`，保证评论与 artifact 在失败时仍产出；最后一步用真实退出码让 job 失败。
- 只有退出码 1 才让 job 失败；warn 不阻断。
- 私有仓库用默认 `GITHUB_TOKEN`，不要求额外 secret。

---

## 7. AGENTS.md 集成

`ztheme init` 写入的标记块里追加一行，让 agent 从第一天就知道收尾要跑：

```
提交前自查（必须跑，别只看截图）：

    npx ztheme-cli audit --json
```

规则：`init` 只追加，不覆盖用户已有内容；重复执行保持幂等。

---

## 8. 实现结构

| 文件 | 职责 |
|---|---|
| `cli/color.mjs` | 颜色解析（hex/rgb/hsl/oklch）→ sRGB → OKLab；零依赖 |
| `cli/audit.mjs` | 文件遍历、忽略、规则匹配、建议、JSON/人类输出；纯函数可单测 |
| `cli/ztheme.mjs` | 解析 `audit` 子命令与参数，调用 audit.mjs；更新 help |
| `cli/package.json` | 版本 0.0.6；`files` 增加 `audit.mjs`、`color.mjs` |
| `tests/audit.test.ts` | 规则、忽略、配置、退出码、JSON 形状；复用 `tests/cli.test.ts` 的假站点思路 |
| `.github/workflows/ztheme-audit.yml` | 可复用 workflow |
| `cli/README.md` | audit 用法、配置、CI 示例 |

**不新增运行时依赖。** `cli/color.mjs` 只做纯数学，不引 culori。

---

## 9. 测试计划

### 9.1 单元

- 颜色：hex/rgb/hsl/oklch 解析；同一颜色的不同写法 OKLab 距离 ≈ 0；非法值返回 null。
- R1/R2/R3：命中、不命中、同一行多次命中、`cn("…")` 内的命中。
- 抑制：上一行注释、同一行注释、省略规则名。
- 配置：`severity` 覆盖、`ignore`、`include/exclude`、未知字段警告。
- `--max-warnings`：等于/超过阈值时的退出码。
- JSON：字段齐全、路径分隔符统一、排序稳定（file → line → column → rule）。

### 9.2 集成

- 临时目录造 3–5 个文件，`spawn` CLI，断言 stdout/exit code。
- 假站点提供 `/r/themes/fake`，验证主题拉取与建议；站点 404 时扫描仍完成、建议关闭。
- 无 lock / 无 theme：扫描完成，退出 0，摘要说明建议关闭。

### 9.3 基准

- 生成 1000 个 200 行的文件，在 Node 18 上运行 < 10 秒；内存 < 200 MB。
- 仅作为手动基准，不进 CI 的常规测试（避免拖慢）。

---

## 10. 验收清单（合入前）

- [ ] `ztheme audit` 在本仓库跑通，人工抽查 100 条误报 < 5%。
- [ ] 故意写入 `bg-[#123456]`，PR 评论能定位文件与行号并给出 `--primary` 建议。
- [ ] `--json` 可被独立脚本解析；stdout 无人类日志污染。
- [ ] `--max-warnings 0` 在只有 warn 时退出 1；默认不失败。
- [ ] 无 lock/无主题时仍能扫描，建议关闭且说明原因。
- [ ] `npm run verify` 全绿；新增 CLI 测试通过。
- [ ] workflow 在测试仓库里成功更新同一条评论，不重复刷屏。
- [ ] `ztheme init` 的 AGENTS.md 出现 audit 命令，且重复执行不重复追加。

---

## 11. 风险与后续

- **误报**：只上 R1–R3；R4 默认 off；行内抑制；本仓库校准。误报率是验收门槛，不是事后指标。
- **正则的边界**：动态字符串看不到；在 help/README 明确写「静态扫描」，不承诺运行时。
- **主题拉取失败**：不阻断，关闭建议；不让网络问题变成 CI 红灯。
- **v1.1**：`.css` 扫描（跳过 `:root/.dark` 令牌块）、`--fix --dry-run` patch。
- **v1.2**：AST/编译器辅助（仅在误报压不住时引入，且不破坏零依赖发布）。
- **批次 B**：`.ztheme/rules.json` 源码级断言、严重级别、修复建议；与本文的 `severity/ignore` 配置兼容。

---

## 12. 本次拍板

1. **零依赖正则，不上 AST。** 先准后全；误报压不住再升级。
2. **默认只告警。** 只有项目显式设为 error 的规则才阻断。
3. **默认跳过 `components/ui/`。** 上游组件不是用户的设计决策。
4. **audit 放进 `ztheme-cli` 0.0.6。** 不单独发包，保持一个 `npx`。
5. **workflow 只做评论与 artifact，不做自动修复。** 自动修复留给批次 B 的 `--fix`。
6. **品牌图标与生成的图片路由默认跳过。** 它们通常不参与主题换肤；需要时可用 `include` 重新纳入。

---

## 13. 批次 B：项目规则（0.0.7）

MVP 只判「这是不是任意值」；批次 B 让项目能声明「任意到什么程度算越界」。

### 13.1 配置

`.ztheme/rules.json`：

```json
{
  "schemaVersion": 1,
  "radius": { "maxRem": 0.5 },
  "spacing": { "baseUnit": 4 }
}
```

- 规则文件只放**阈值**；严重级别仍只写在 `.ztheme/audit.json` 的 `severity`（一处配置）。
- 未知字段只警告；类型错误、不是 JSON → 退出码 2。**不能当成「没有规则」继续扫**。
- 阈值不自动从主题派生：「主题圆角 0.5rem」推不出「这个项目只准用这么大」。

### 13.2 规则

| id | 生效条件 | 判定 | 建议 |
|---|---|---|---|
| `no-excessive-radius` | 声明 `radius.maxRem` | `rounded-*` 的数值 > 上限（px 按 16 换算） | 允许范围内最大的档位，如 `rounded-lg` |
| `no-off-grid-spacing` | 声明 `spacing.baseUnit` | `p/m/gap/space-*` 的数值不是基准的整数倍 | 最近的刻度，如 `p-3` |

- 多值（`rounded-[7px_8px]`）取最大；任一值判不了则整体判不了。
- 判不了的值（`calc()`、`var()`、百分比、`em/ch`、负值）退回通用 `no-arbitrary-size`，不静默放行。
- 政策判定**合规**的值不再报通用规则——这是规则的主要价值（降噪）。
- `w-*` / `h-*` / `size-*` / `text-*` 不受间距政策约束。
- 同一个值不会同时出政策 finding 与通用 finding。

### 13.3 输出

findings 增加三个可空字段（输出 `schemaVersion` 仍为 1，纯加字段）：

- `policy`：`"radius"` | `"spacing"` | `null`
- `expected`：如 `"≤0.5rem"`、`"4 的倍数"`
- `actual`：归一化后的实际值，如 `"1.25rem"`、`"13px"`

人类模式追加「（期望 …）」，`suggestion` 复用为最近的合法类。

### 13.4 明确不做

- `--fix`（下一刀，先确认判据准）
- `type` / `elevation` / `forbidden` 段（正则在语义上判不准，硬做只会制造误报）
- 服务端 `/r/themes/[id]/rules` 的 `source` / `coverage`（没有跨端一致性测试前，加字段没有消费者）

### 13.5 验收

1. `.ztheme/rules.json` 声明 `radius.maxRem: 0.5` 后，`rounded-[20px]` 被报为 `no-excessive-radius`，
   `rounded-[8px]`、`rounded-[0.5rem]` 不报。
2. 声明 `spacing.baseUnit: 4` 后，`p-[13px]` 报 `no-off-grid-spacing` 并建议 `p-3`；`p-[12px]` 不报。
3. 没有规则文件时，行为与 0.0.6 完全一致。
4. 规则文件类型错误 → 退出码 2；未知字段只警告。
5. `npm run verify` 全绿。

---

## 14. 批次 B 第二刀：`--fix`（0.0.8）

```bash
ztheme audit [path] --fix            # dry-run：打印 patch，不写文件
ztheme audit [path] --fix --write    # 落盘，写后重扫
ztheme audit [path] --fix --json     # fixes / diff / written
```

### 14.1 可修矩阵

| 规则 | 替换 | confidence |
|---|---|---|
| `no-excessive-radius` | 整个 `rounded-[…]` → 允许范围内最大档 | `policy` |
| `no-off-grid-spacing` | 整个 `p/m/gap/space-[…]` → 最近刻度 | `policy` |
| `no-arbitrary-color` | `bg-[#…]` → `bg-primary`（保留前缀） | ΔE < 2 为 `exact`，否则 `near` |
| `no-inline-color` | 只替换引号内的颜色 → `var(--token)` | 同上 |
| `no-hardcoded-color` | **不修**（TS 常量里塞 `var()` 是错的） | — |

`suggestion` 为 `null` 的命中不可修；`style` 中存在 `boxShadow` 等组合值时不可修。

### 14.2 应用与输出

- fix 在扫描时就算成 `{ start, end, text, confidence }`（文件内绝对偏移）。
- 同一文件内按位置排序，先筛重叠（靠前的优先），再从后往前替换，避免偏移漂移。
- diff 逐行生成：替换不增删换行，两个版本行号一一对应；`context` 默认 3，相邻 hunk 合并。
- `--write` 后重扫，报告的是「现在还剩什么」，不是「刚才改了什么」。

### 14.3 边界

- `--write` 不配 `--fix` → 退出码 2。
- 只改命中片段，文件其余字节（含 CRLF）不动。
- 行内颜色的 span 修正了 `{{` 之后 8 个字符的定位偏移（0.0.7 及之前列号偏早）。

### 14.4 验收

1. dry-run 打印 diff 且文件不变；`--write` 后文件变化且重扫为 0。
2. `--write` 单独使用退出 2。
3. 近似色在 dry-run 里被单独列出。
4. 同一行多个命中全部修对；重叠区间不产生坏代码。
5. `npm run verify` 全绿。
