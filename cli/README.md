# ztheme CLI

> 许可边界：**本目录（CLI）独立采用 MIT**（见 `cli/LICENSE`）；仓库其余部分沿用根目录的 Apache-2.0。
> CLI 是本仓原创代码，与 upstream tweakcn 无关。

不依赖 shadcn 的主题 CLI。只走 HTTP，不需要 shadcn CLI、不需要 MCP、不需要登录。
当前版本 **0.0.18**（`npm i -g ztheme-cli` 或 `npx ztheme-cli@0.0.18` 都行，下文统一写 `ztheme`）。

## 前提：告诉它站点在哪

```bash
# 默认连线上站点 https://www.ztheme.com.cn，开箱即用；
# 自托管部署或本地开发才需要覆盖：
export ZTHEME_BASE=http://localhost:3001
```

CLI **自己不算**对比度：它把解析出的变量 `POST` 给站点的 `/r/check`，和仓库门禁
`check:presets`、规则接口 `/r/themes/<slug>/rules`、编辑器面板是**同一份实现**。
所以站点版本要够新，否则会明确报「站点没有 /r/check 接口（版本过旧？）」——不会退回本地估算。

## 1. 挑主题

```bash
ztheme list                      # 列出全部主题（对本地站点实测输出「共 42 套」）
ztheme show modern-minimal       # 单套完整 JSON（light / dark 全部令牌）
```

## 2. 落进项目

```bash
ztheme add modern-minimal                                   # 生成 ./ztheme/modern-minimal.css
ztheme add modern-minimal --print                           # 直接打到 stdout，不落盘
ztheme add modern-minimal --patch globals.css --dry-run      # 只报告会改什么
ztheme add modern-minimal --patch globals.css               # 真正写入
```

`--patch` 用 `/* ztheme:begin <slug> */` … `/* ztheme:end <slug> */` 标记块定位，**幂等**：
重复执行只替换同名块，不重复追加，也不碰标记外的任何一行。
输出目录可以用 `--out <dir>` 改，默认 `./ztheme/`。

## 3. 校验你自己的 CSS（进 CI 的就是这条）

```bash
ztheme check --file app/globals.css             # 只报告
ztheme check --file app/globals.css --strict     # 不达标 / 无法判定 -> exit 1
ztheme check --file src/                        # 接受目录，一次跑完，末尾给合计
ztheme check bold-tech --strict                 # 直接校验站点上的某套预设
```

实测输出长这样：

```
modern-minimal：dark 缺 1 个键
modern-minimal：检查 15 组配对（站点契约）
对比度全部达标
```

**两档结果 + 无法判定，别混着看**：

| 档 | 含义 | `--strict` |
|---|---|---|
| 建议修 | 低于阈值（正文/控件一律 4.5），真读不清 | exit 1 |
| 无法判定 | `color-mix()`、`transparent`、半透明色——没有底色算不出真实对比度 | **exit 1** |

无法判定在 `--strict` 下也算失败是刻意的：0.0.2 时代这些配色被静默跳过，然后打印
「对比度全部达标」。**假绿比不检查更危险**。

> 契约里的 `boundary` 字段是为非关键配对预留的兼容字段；当前 15 组配对全部按
> 4.5 硬判，不会再产生 2.6–4.5 的“边界”档。

如果 `globals.css` 里声明了 `--font-sans` / `--font-serif`，`check` 会顺带判一次 CJK 回退
（判定仍在站点 `/r/check` 里算，CLI 不复制家族清单）：声明了字族却没有同类中文回退，
会列在输出里，`--strict` 判失败。完全没声明字体令牌时跳过——字体可能由 Tailwind 配置
决定，那种情况判红只会制造噪音。

## 4. 连规则断言一起校验

```bash
ztheme check --file app/globals.css --rules modern-minimal --strict
```

除了对比度，还会判这套主题的**可判定断言**：圆角档位（control / card / modal）、字距、
深浅底明暗。实测输出「规则断言 6 条全部满足」；把 `--radius` 改成 `1.5rem` 会逐条报错并 exit 1。
判不了的规则（比如「衬线标题旁不要用同字重」）不以断言形式出现，它们留在规则的
`advisory` 里当人写建议（接口会标注 level: advisory）——判不了的东西写成断言，只会造一批永远 unknown 的假门。

## 5. 建立「本项目设计系统」：`init`

```bash
ztheme init modern-minimal          # 写到当前目录
ztheme init modern-minimal --dir .  # 显式指定项目根
```

产物三件套：

| 文件 | 内容 |
|---|---|
| `ztheme/<slug>.css` | `:root` + `.dark` 两段 CSS 变量 |
| `AGENTS.md` | 一个幂等标记块：令牌表 + 可判定断言 + 禁用组合 + **改完必须跑的那条命令** |
| `.ztheme/theme-lock.json` | slug + 主题 digest + 令牌快照 + 阈值 + 断言 + 锁定时刻的判定结果（与验证结论） |

`AGENTS.md` 里写的是**相对项目根**的路径（`ztheme/<slug>.css`），可以直接提交进仓库。
（0.0.4 曾把本机绝对路径写进去，换台机器就跑不了；0.0.5 修了，并有测试守着。）

## 6. 防「站点主题更新了、项目还停在旧版」：`check --lock`

```bash
ztheme check --lock --file ztheme/modern-minimal.css
ztheme check --lock --file ztheme/modern-minimal.css --strict
```

报三类漂移：① 本地 CSS 比锁定版本变差；② 站点上那套主题的 digest 变了；
③ 本地 CSS 声明了字体令牌，却没有同类中文回退（CJK 退化）。
正常时输出「无漂移：主题与锁定版本一致」；`--strict` 下有漂移即 exit 1。

只想知道「上游改了什么、会不会把对比度弄坏」时，用 `upgrade --check`：

```bash
ztheme upgrade --check            # 读 .ztheme/theme-lock.json
ztheme upgrade --check --strict   # 有漂移即 exit 1（CI 用）
```

它逐项列出 light / dark 的令牌增删改，并按**锁定时的断言**重判站点当前版本，
报告新增问题、已修复、新增无法判定的数量。旧锁文件没有令牌快照时只报 digest 漂移，
提示重跑 `init` 升级锁格式；不会拿 digest 反推内容，也不自动改写任何文件。

确认要跟之后，用 `upgrade --pr` 生成本地分支：

```bash
ztheme upgrade --pr            # 默认 dry-run：只打印计划
ztheme upgrade --pr --write    # 建分支 ztheme/upgrade-<slug>、重写 ztheme/<slug>.css、更新锁并提交
```

要求工作区干净（脏了会让「这次升级改了什么」混进无关改动），不会 push、不会合入；
下一步由你 `git push -u origin <branch>` 后开 PR 人审。生成文件头写着「勿手改」，
所以升级会整份重写；如果本地 CSS 与锁定令牌不一致（可能手改过），默认拒绝，
确认要覆盖时加 `--force`。

## 7. CI 里最小接入

```yaml
- run: npx ztheme-cli@0.0.18 check --file app/globals.css --rules 你的主题 --strict
  # 默认连线上站点；自托管部署加 env: ZTHEME_BASE=你的实例地址
```

## 8. 仓库级自查：`audit`

`check` 看的是 CSS 令牌文件；`audit` 看的是组件源码——AI 最容易写坏的地方。

```bash
ztheme audit .                     # 人类摘要，前 10 条
ztheme audit . --json              # stdout 只输出 JSON，适合 agent / CI
ztheme audit . --max-warnings 0    # 有告警就 exit 1
ztheme audit . --theme modern-minimal
```

扫四类：`bg-[#…]` / `text-[#…]` 这类任意色值、`p-[13px]` / `rounded-[7px]` 这类任意尺寸、
`style={{ color: "#666" }}` 这类行内颜色，以及可选的裸色值（默认关闭）。
命中颜色时会给最近的 token 建议（OKLab 距离，< 10 才给），只报告不改代码。

主题来源：`--theme` > `.ztheme/audit.json` 的 `theme` > lock。本地有
`ztheme/<slug>.css` 时离线读；没有才回站点拉。拉不到只关闭建议，不阻断扫描。
本地想看到 token 建议：先 `npm run dev`，并用 `ZTHEME_BASE=http://localhost:3001`
指回本地站点，再用 `--theme <slug>`；或先 `ztheme init <slug>` 生成 lock 与本地 CSS。

> Windows PowerShell 5.1 的 `>` 会把输出写成 UTF-16，后续 JSON 解析会失败。写文件请用
> `ztheme audit . --json | Out-File -Encoding utf8 audit.json`；bash、macOS 与 PowerShell 7 的 `>` 没这个问题。

配置（`.ztheme/audit.json`）：

```json
{
  "theme": "modern-minimal",
  "exclude": ["components/ui", "**/*.test.tsx"],
  "severity": { "no-arbitrary-size": "warn", "no-inline-color": "error" },
  "ignore": [{ "rule": "no-arbitrary-color", "file": "app/experiments/**" }],
  "maxWarnings": 50
}
```

行内抑制：

```tsx
// ztheme-ignore-next-line no-arbitrary-color
<div className="bg-[#3b82f6]" />
```

### 项目规则：`.ztheme/rules.json`

audit 默认只把 `rounded-[20px]`、`p-[13px]` 当成「任意值」。要让它按你的设计系统判断，
在 `.ztheme/rules.json` 声明阈值：

```json
{
  "schemaVersion": 1,
  "radius": { "maxRem": 0.5 },
  "spacing": { "baseUnit": 4 }
}
```

| 规则 | 触发 | 例子 |
|---|---|---|
| `no-excessive-radius` | 声明 `radius.maxRem` 后，圆角超过上限 | `rounded-[20px]`（1.25rem > 0.5rem）→ 建议 `rounded-lg` |
| `no-off-grid-spacing` | 声明 `spacing.baseUnit` 后，间距不是基准的整数倍 | `p-[13px]` → 建议 `p-3` |

判定落在 `rounded-*` 与 `p/m/gap/space-*` 上。**合规的值不再报**（规则的价值就是降噪）；
判不了的值（`calc()`、`var()`、百分比、`em`、负值）退回通用规则，不静默放行。
`w-*` / `h-*` / `size-*` / `text-*` 不受间距政策约束——布局尺寸常常是有意的。

严重级别仍然只写在 `.ztheme/audit.json` 的 `severity` 里。`rules.json` 写坏（类型错、不是
JSON）会让 audit 以退出码 2 结束，而不是当作「没有规则」继续扫。

> 阈值不自动从主题派生：「主题圆角 0.5rem」推不出「这个项目只准用这么大」，后者是团队的决定。

### 自动修：`--fix`

```bash
ztheme audit . --fix             # 只打印 patch，不改任何文件
ztheme audit . --fix --write     # 真正落盘，写完自动重扫并报告剩余
ztheme audit . --fix --json      # fixes 数组 + diff，仍然不写盘
```

能自动修的三类：圆角/间距政策命中（换成规则允许的档位）、颜色命中（换成对应的 token 类，
如 `bg-[#3b82f6]` → `bg-primary`）、行内纯颜色（换成 `var(--token)`）。`style` 里的
`boxShadow` 这类组合值不修——换掉整段会丢语义。`no-hardcoded-color` 永不自动修：
在 TS 常量里塞 `var()` 是错的。

每条修复带 `confidence`：

| 值 | 含义 | 处理建议 |
|---|---|---|
| `policy` | 违反了 `.ztheme/rules.json` 声明的上限 | 直接接受 |
| `exact` | 与某个 token 肉眼同色（ΔE < 2） | 直接接受 |
| `near` | 近似色或就近取整 | **先看**：dry-run 会把它们单独列出来 |

diff 是逐行的（`--- a/` / `+++ b/`），所有替换都不增删换行，所以行号与原文一一对应。
`--write` 只改命中的那几个字符，文件其余字节（包括 CRLF）不动。

### AI 解释：`--explain`

```bash
export ZTHEME_TOKEN=zpat_...       # 或个人设置里创建的访问令牌
ztheme audit . --explain           # 先打印审计结果，再附上每条发现的解释与修改建议
ztheme audit . --explain --token zpat_...
```

`--explain` 只把规则、消息、文件与行号发给 `/api/audit/explain`，不上传源码；
输出是建议，不替代判定，也不会写盘。没有令牌会直接以退出码 2 结束；401 / 402 / 429
分别提示令牌无效、额度不足与请求过频。`--explain` 不能与 `--json` 同时使用。

在 PR 里自动评论（复用 workflow，不单独装 App）：



```yaml
name: PR
on: pull_request
jobs:
  design:
    permissions:
      contents: read
      pull-requests: write
    uses: zuoyunlai/Ztheme/.github/workflows/ztheme-audit.yml@main
    with:
      theme: modern-minimal
```

workflow 按 `<!-- ztheme-audit -->` 更新同一条评论，不刷屏；完整 JSON 在 artifact。
静态扫描的边界：不解析动态拼接的 className，不做 AST；`components/ui/`、品牌图标目录、
生成的图片路由默认跳过；字号任意值与 `ch`/`em` 相对单位 v1 不报。

## 命令速查

| 命令 | 作用 |
|---|---|
| `list` | 列出全部主题 |
| `show <slug>` | 打印单套主题 JSON |
| `add <slug> [--out dir] [--print]` | 生成 `<dir>/<slug>.css` |
| `add <slug> --patch <css> [--dry-run]` | 写进标记块（幂等） |
| `check <slug> [--strict]` | 校验站点上的预设 |
| `check --file <path> [--strict]` | 校验本地 CSS（也接受目录），可当 CI 门禁 |
| `check --file <path> --rules <slug>` | 同时校验该主题的规则断言 |
| `init <slug> [--dir .]` | 生成 CSS + `AGENTS.md` 片段 + 主题锁 |
| `check --lock [--file <css>]` | 与锁文件比对，报漂移 |
| `upgrade --check [--lock <json>] [--strict]` | 与锁文件比对站点当前主题：令牌 diff + 对比度影响 |
| `upgrade --pr [--write]` | 生成本地升级分支：重写主题 CSS、更新锁并提交（默认 dry-run） |
| `audit [path] [--json] [--theme <slug>] [--max-warnings n]` | 扫组件源码里的硬编码颜色与任意值 |
| `audit [path] --fix [--write]` | 打印可审阅的 patch；`--write` 才落盘 |
| `audit [path] --explain [--token <PAT>]` | 让站点 AI 解释发现（只读，不写盘） |
| `--help` | 打印用法 |

退出码：`0` 通过；`1` `--strict` 下出现「建议修」或「无法判定」，或有漂移，或 audit 有
error / 超过 `--max-warnings`；`2` audit 的参数、配置或扫描错误，或 upgrade 的参数 / 锁文件错误。

## 为什么这么小

- **只多一个依赖**：CSS 变量用 `postcss` 走 AST 解析（旧版是 `indexOf` 切块，遇注释花括号、
  `@layer` / `@media` 嵌套、同名选择器会取错块），其余只用 Node 内置 `fetch`、`node:fs`、`node:crypto`
- **算法只有一份，在服务端**：CLI 不自带亮度计算。多一份实现就多一个漂移源——
  实测 0.0.2 的 CLI 认 hex / oklch 但不认 rgb / hsl / 命名色，于是把不达标配色判成「全部达标」
- **改文件只改自己那块**：默认只生成新文件；`--patch` 只动标记块内
- **数据面与站点同一套**：`/r/themes/<slug>` 的 `cssVars` 就是站点门禁校验过的产物

## 变更记录

### 0.0.18

- 新增 `ztheme render …`：渲染验收的薄转发入口。真实页面采集与 Playwright 依赖在独立包
  `ztheme-render`（`npm i -D ztheme-render`，另需 `npx playwright install chromium`），主 CLI 不背包体；
  找不到渲染包时打印准确的 `npx ztheme-render@0.1.0 …` 命令并以 exit 2 退出。判定走站点
  `POST /r/render-check`，支持 `--profile cjk|theme`、`--strict`、`--update-baseline`、
  `--markdown`、`--audit-json` / `--with-audit`，报告为 `ztheme.render-report/1`。
- 新增 `ztheme passport [slug]`：从 `.ztheme/theme-lock.json` 生成 `ztheme.passport/1`
  可复算档案（来源/许可、provenance、锁定时点验证快照、`digest` + `reproduce`；**不做密码学签名**）。
- 参数白名单补充 render / passport 的 flag；站点对应能力与前端报告查看页见
  `/render-check` 与 [`docs/specs/ztheme-cjk-render.md`](../docs/specs/ztheme-cjk-render.md)。

### 0.0.17

- 默认端点切到线上站点 `https://www.ztheme.com.cn`：`npx ztheme-cli` 不再需要
  `ZTHEME_BASE` 就能开箱即用（此前默认 `http://localhost:3001`，站点未上线时 npm
  用户第一次跑必然连不上）。自托管部署与本地开发照旧用 `ZTHEME_BASE` 覆盖。
- 「连不上站点」的提示同步改写：默认端点失败时提示确认网络，并给出本地开发
  （`npm run dev` + `ZTHEME_BASE=http://localhost:3001`）与自托管两条出路。

### 0.0.16

- 新增 `ztheme verify`：先拉 `/r/themes/<slug>/verified` 的发布结论，再把该主题令牌
  POST `/r/check` 本地复算，一致才算 PASS——只拉不复算等于信任声明，只复算不拉
  等于没验证契约。`--allow-missing` / `--allow-unknown` 必须显式声明，拼错参数不静默忽略。
- `ztheme check --a11y <slug>`：接入站点真机无障碍基线（亮/暗节点数与规则 id）；
  `--strict` 下「未审计」与「有失败节点」都算失败。
- `/r/check` 新增 `byTier`（文本/控件分桶）与 `advisory` 字段透传，旧站点缺字段时按未提供处理。
- 修正：支持 `--name=value` 形式；`--rules` 请求而站点缺 `assertionResults` 时 fail closed；
  `audit --theme` 离线只关闭建议；所有 `fetch` 加 10s 超时；补路径包含、slug 白名单
  与 lock 目录逐文件比对保护。

### 0.0.15

- CSS 变量提取改用 `postcss` 解析 AST，不再用 `indexOf` 切块：注释里的花括号、
  `@layer` / `@media` 嵌套、值里的 `}` 或 `;`（如 data URI）、同名选择器重复出现，
  都不会再取错块或取空；同名选择器按源码顺序合并，后者覆盖前者。
- 语法错误按「没有变量」处理，不再让 `check` / `audit` 整次崩溃。
- 新增运行时依赖 `postcss`（此前零依赖）。判定仍全部交给站点 `/r/check` 与
  `/r/themes/<slug>/rules`，CLI 不自带任何色学实现。

### 0.0.14

- 连不上站点时的报错可操作了：默认端点会提示「站点尚未上线公网，先本地跑起或用
  `ZTHEME_BASE` 指向自托管实例」，自定义端点会提示核对地址——此前只有一句裸的
  `fetch failed`，第一次用的人无从下手。
- `init` 不再把网络失败静默吞掉：可选端点区分「网络不可达」（报错退出）
  与「端点不存在」（跳过对应小节），此前两者都返回 null，
  会让 `init` 在站点连不上时安静地生成一份缺小节的 AGENTS.md。
- 默认端点抽成 `DEFAULT_BASE` 常量，默认值未变（仍是 `http://localhost:3001`）。

### 0.0.13

- CSS 导出改为全量令牌：`chart-*` / `sidebar-*` / `shadow-*` / `tracking` / `spacing`
  等不再被漏掉，init / add 生成的 CSS 与锁文件一致，upgrade 不再把缺失误判为本地手改。
- audit 扫描边界收紧：include 不得越出扫描根目录；单段 exclude（node_modules、.git）
  在任意层级生效；符号链接成环只走一遍；显式 include 全部无效时报错，不回退整仓。
- upgrade 的对比度差分按「配对身份」比较：只有比值变化不再被误报成新增 + 修复。
- init 生成的 AGENTS.md 增加场景契约清单与 `/r/scenes` 入口。
- CLI 入口按命令拆分到 `commands/`（行为、输出与退出码不变）。
- 与站点同步对比度、CJK 与徽章状态口径。

### 0.0.12

- 站点请求加有限重试（5 次、约 2.5 秒）：并行 CI 或本机端口刚就绪时的单次连接失败，
  不再直接把整次 check 判失败。
- `check --lock` 的漂移判定改为按集合比较：修好 A、同时弄坏 B 时条数不变也会报漂移；
  `unknown` 增加同样算漂移。
- 锁文件比对补上规则断言回归；站点未返回 CJK 判定时按漂移处理，不再提示后跳过。
- `check` 每个模式（light / dark）至少要有一组契约配对，一组都没验不再显示「全部达标」。
- `--strict` 现在把被跳过的文件、站点不支持 CJK 也判为失败；合计行显示跳过数量。
- README 补齐「尚未做」清单。

### 0.0.11

- 旧站点没有 `cjk` 字段时，`check` 明确提示「本次跳过，不能当成通过」，
  不再静默略过。
- `check --lock` 把 CJK 回退退化算作漂移：声明了字体令牌却没有同类中文回退，
  与对比度变差同级处理（`--strict` 判失败）。

### 0.0.10

- `check --file` 增加项目侧 CJK 回退检查：只判声明了的 `--font-sans` / `--font-serif`，
  没声明就跳过；`--strict` 时声明了却没有同类中文回退算失败。
- 判定仍由站点 `/r/check` 计算（响应新增 `cjk: { declared, ok, checks }`），
  CLI 不复制中文家族清单，避免与主题层判定漂移。
- `ztheme check` 的目录汇总在存在 CJK 问题时追加「CJK 未就绪 N」。

### 0.0.9

- 新增 `upgrade --check`：与锁文件比对站点当前主题，逐项列出 light / dark 令牌增删改，
  并按锁定时的断言重判对比度影响（新增问题 / 修复 / 新增无法判定分开报）；`--strict` 判失败。
- 新增 `upgrade --pr`：默认 dry-run；`--write` 时要求工作区干净，建分支
  `ztheme/upgrade-<slug>`、重写生成的 CSS、更新锁并提交，不 push、不自动合入。
  本地 CSS 与锁定令牌不一致时拒绝覆盖，`--force` 才继续。
- 锁文件增加 `tokens` 令牌快照；站点返回验证结论时记录 `verifiedOk` 与 `verifiedAt`。
  旧锁文件仍可读，只是没有令牌快照时无法逐项 diff。
- 新增 `cli/upgrade.mjs`（纯函数：`diffTokens` / `summarizeChanges` / `contrastImpact` / `localDrift`）。

### 0.0.8

- 新增 `audit --fix`：把建议落成可审阅的逐行 patch，**默认不写盘**，`--write` 才落盘。
- 每条修复带 `confidence`（`policy` / `exact` / `near`）；近似色与就近取整单列提示。
- 行内颜色只修纯颜色值（`color: "#666"` → `var(--muted-foreground)`），组合值不碰；
  `no-hardcoded-color` 永不自动修。
- 修复顺带修正了行内颜色定位偏移：此前 `style` 的 `{{` 之后 8 个字符没算进列号。
- `--fix --json` 输出 `fixes` / `diff` / `written`，`schemaVersion` 仍为 1。

### 0.0.7

- 新增项目规则 `.ztheme/rules.json`：`radius.maxRem` 与 `spacing.baseUnit` 两条可声明阈值，
  对应 audit 规则 `no-excessive-radius` / `no-off-grid-spacing`。
- findings 增加 `policy` / `expected` / `actual`；人类输出直接显示期望值（如「期望 4 的倍数」
  并建议 `p-3`）。
- 规则判定合规的任意值不再报（降噪）；判不了的值仍交给通用规则，不静默放行。
- `rules.json` 类型错误或不是 JSON 时退出码为 2，不会当作「没有规则」继续扫。

### 0.0.6

- 新增 `audit`：扫描 TSX/JSX/TS/JS 里的任意色值、任意尺寸、行内颜色；命中颜色时给最近的
  token 建议；`--json` 供 agent / CI 消费；默认只告警。零依赖、纯静态扫描。
- `init` 的 `AGENTS.md` 增加 `npx ztheme-cli audit --json` 自查命令。
- 新增可复用 workflow `.github/workflows/ztheme-audit.yml`：PR 评论 + artifact + 真实退出码。

### 0.0.5

- `init` 打印的 `@import` 与写进 `AGENTS.md` 的验收命令**改成相对项目根的路径**。
  0.0.4 在 `--dir` 传绝对路径时会写出本机绝对路径，那条命令贴进别人的仓库就跑不了。

### 0.0.4

- `init <slug>`：一条命令建立「本项目设计系统」——生成 `ztheme/<slug>.css`、
  往 `AGENTS.md` 写幂等标记块、生成 `.ztheme/theme-lock.json`
- `check --lock`：本地 CSS 变差、或站点主题已更新都报漂移；`--strict` 判失败
- 锁文件记的是**判定结果**（fails / warns / unknown + 断言），不是「差不多能过」

### 0.0.3

- **判定交给站点**：`check` 不再自带亮度算法，改为 `POST /r/check`。0.0.2 各自算一份，
  实测 hex 判失败、rgb / hsl / 命名色却打印「对比度全部达标」
- **无法判定不再静默跳过**：单独列出，`--strict` 下算失败
- **CSS 变量解析不再要求末尾分号**：原来靠带分号的正则，globals.css 最后一行的变量会被静默丢掉
- **`check --file` 支持目录**：一次 CI 跑完整个项目，末尾给一条合计

## 尚未做

- 锁文件 `schemaVersion`：目前靠字段存在与否兼容旧格式。
- 令牌 diff 的语义分组（颜色 / 字体 / 圆角）：`upgrade` 现在按令牌名字典序输出。
- `upgrade --pr` 的自动 push / 开 PR：涉及凭据与远端策略，刻意留给用户。
- 行高与 `font-display` 检查：主题层没有这两个令牌，项目侧的规则还没设计，
  硬判只会制造假信号。
- Tailwind v4 的 `@theme inline` 映射片段（当前给的是 `:root` / `.dark` 变量，
  v4 项目照 `docs/presets/README` 的 `@theme inline` 写法接一下即可）

## 发版（维护者）

本机 `~/.npmrc` 默认指向 `registry.npmmirror.com`（国内镜像）。
镜像不提供写接口，打过去会返回 `401 Unauthorized` / `ENEEDAUTH`——那不是没登录。
`cli/package.json` 已用 `publishConfig.registry` 钉住官方 registry，所以直接发即可：

```bash
cd cli
npm publish
```

如果换到别的包或本字段被删掉，才需要显式指定：

```bash
npm publish --registry=https://registry.npmjs.org
```

注意语法：`npm publish` 后面跟的是**本地目录或 tarball**。写成 `npm publish ztheme-cli@0.0.5`
会被当成「去 registry 找一个还不存在的包」，报 `ETARGET`——先有鸡还是先有蛋。

账号是 `auth-and-writes` 2FA 时，写操作会要求一次性密码：

```
npm error code EOTP
npm error Open this URL in your browser to authenticate:
```

在**能交互的终端**里跑，按提示打开 URL 或输入 6 位 OTP。CI / 非交互环境要绕过这道门，
得用 npmjs.com 生成的 **Automation** token（该类 token 不受 OTP 拦截），
写进 `~/.npmrc` 的 `//registry.npmjs.org/:_authToken`。

**「CLI 打印了 + 包名@版本」不等于「registry 能查到」**：实测 0.0.4 要轮询 5 次、
0.0.5 要轮询 6 次（约 100 秒）才出现。发布后用官方 registry 核对，
别信 `npm view` 的默认值（本机 registry 指向镜像时读到的是镜像值）：

```bash
curl -s https://registry.npmjs.org/ztheme-cli | node -e "let s='';process.stdin.on('data',d=>s+=d).on('end',()=>{const j=JSON.parse(s);console.log(j['dist-tags'].latest,Object.keys(j.versions).join(','))})"
```

`versions` 里应只剩你发过的版本；`time` 字段会保留历史版本名，那不是没删干净。
删除版本同样要 `--registry` + OTP：

```bash
npm unpublish ztheme-cli@<version> --force --registry=https://registry.npmjs.org
```

## 渲染验收与主题护照（0.0.18 起）

> 下面两个命令随 `ztheme-cli@0.0.18` 发布；渲染采集与 Playwright 依赖仍在独立包 `ztheme-render@0.1.0` 里。

### `ztheme render …` —— 渲染验收的薄转发（M1）

渲染采集与 Playwright 依赖在独立包 `ztheme-render`（本仓 `render/`，alpha 0.1.0），主 CLI 不依赖 Playwright：

- 同仓有 `render/`、或已安装/可解析 `ztheme-render` 时，主 CLI 把参数原样转交给它（退出码 0/1/2 沿用）；
- 找不到时打印准确的 `npx ztheme-render@0.1.0 …` 命令并以 exit 2 退出（不假装成功）；
- 例：`node cli/ztheme.mjs render --config .ztheme/render.json --profile cjk --api-base http://127.0.0.1:3101 --strict`。

判定走站点 `POST /r/render-check`；接入指南见 [`docs/deploy/render-ci-alpha.md`](../docs/deploy/render-ci-alpha.md)，规格见 [`docs/specs/ztheme-cjk-render.md`](../docs/specs/ztheme-cjk-render.md)。

### `ztheme passport [slug]` —— Theme Passport（M3）

从 `.ztheme/theme-lock.json` 生成 `ztheme.passport/1` 可复算档案（无签名，Q6 已拍板）；默认写 `.ztheme/passport.json`，`--json` 打印 JSON。参数：`--lock FILE`、`--out FILE`、`--origin …`、`--license …`、`--attribution …`、`--ai-model NAME`、`--prompt-digest SHA`。规格见 [`docs/specs/ztheme-passport-v1.md`](../docs/specs/ztheme-passport-v1.md)。
