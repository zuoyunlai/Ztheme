# ztheme CLI

> 许可边界：**本目录（CLI）独立采用 MIT**（见 `cli/LICENSE`）；仓库其余部分沿用根目录的 Apache-2.0。
> CLI 是本仓原创代码，与 upstream tweakcn 无关。

不依赖 shadcn 的主题 CLI。只走 HTTP，不需要 shadcn CLI、不需要 MCP、不需要登录。

## 用法

```bash
# 站点地址（默认 http://localhost:3001）
export ZTHEME_BASE=https://你的站点

node cli/ztheme.mjs list                        # 列出 42 套
node cli/ztheme.mjs show modern-minimal         # 打印单套 JSON
node cli/ztheme.mjs add modern-minimal          # 生成 ztheme/modern-minimal.css
node cli/ztheme.mjs add modern-minimal --print   # 直接输出到 stdout
node cli/ztheme.mjs add modern-minimal --patch globals.css           # 写进标记块（幂等）
node cli/ztheme.mjs add modern-minimal --patch globals.css --dry-run # 只报告会改什么
node cli/ztheme.mjs check bold-tech --strict     # 亮暗成对 + 对比度自查
node cli/ztheme.mjs check --file app/globals.css --strict  # 校验你自己的 CSS（可当 CI 门禁）
```

`check` 的阈值不写死在 CLI 里：它先读站点 `/r/themes/<slug>/rules` 的 `checks` 字段
（与仓库门禁 `check:presets` 共用 `data/preset-checks.json`），站点改阈值 CLI 自动跟随。
分两档报告：低于边界（默认 2.6）记「建议修」，边界到阈值之间记「边界」；
`--strict` 时两档都会 exit 1，不带时只打印。

`add` 默认写到 `./ztheme/<slug>.css`，内容是 `:root` 与 `.dark` 两段 CSS 变量。
把它 `@import` 到 `globals.css`（放在 Tailwind 之后）即可。

## 为什么这么小

- **零依赖**：只用 Node 内置 `fetch` 与 `node:fs`，不引入 commander / chalk 之类
- **改文件只改自己那块**：默认只生成新文件；`--patch` 用
  `/* ztheme:begin <slug> */ … /* ztheme:end <slug> */` 标记块定位，
  重复执行替换同名块、不会重复追加，也不碰标记外的内容
- **数据面与站点同一套**：`/r/themes/<slug>` 的 `cssVars` 就是站点门禁校验过的产物

## 0.0.3 变了什么

- **判定交给站点**：`check` 不再自带亮度算法，而是把解析出的变量
  `POST` 到站点的 `/r/check`（与门禁、规则接口、编辑器面板同一份实现）。
  0.0.2 各自算一份，实测 hex 判失败、rgb/hsl/命名色却打印「对比度全部达标」。
- **无法判定不再静默跳过**：`color-mix()`、`transparent`、半透明色有底色才算得出，
  CLI 会把它们列成「无法判定」；`--strict` 下这些也算失败（不达标 ≠ 达标）。
- **CSS 变量解析不再要求末尾分号**：原来靠正则 `--x: y;`，globals.css 最后一行的
  变量会被静默丢掉。
- **`check --file` 支持目录**：一次 CI 跑完整个项目，最后给一条合计。

## 0.0.5 修了什么

- `init` 打印的 `@import` 与写进 `AGENTS.md` 的验收命令**改成相对项目根的路径**。
  0.0.4 在 `--dir` 传绝对路径时会写出本机绝对路径，那条命令贴进别人的仓库就跑不了。

## 0.0.4 变了什么

- `init <slug>`：一条命令建立「本项目设计系统」——
  生成 `ztheme/<slug>.css`、往 `AGENTS.md` 写一个幂等标记块（令牌表 + 可判定断言 +
  禁止组合 + **改完必须跑的那条命令**）、生成 `.ztheme/theme-lock.json`
- `check --lock`：与锁文件比对。本地 CSS 比锁定版本变差、或站点上的主题已更新，
  都报漂移；`--strict` 判失败。防「站点主题更新了、项目还停在旧版」
- 锁文件记的是**判定结果**（fails/warns/unknown + 断言），不是「差不多能过」）

## 尚未做

- Tailwind v4 的 `@theme inline` 映射片段（当前给的是 `:root` / `.dark` 变量，
  v4 项目照 `docs/presets/README` 的 `@theme inline` 写法接一下即可）

## 发版（维护者）

本机 `~/.npmrc` 默认 `registry=https://registry.npmmirror.com`（国内镜像）。
**所有写操作必须显式指向官方 registry**，否则请求打到镜像并返回
`401 Unauthorized … Login first`——那不是没登录，是镜像不提供写接口：

```bash
cd cli
npm publish --registry=https://registry.npmjs.org
```

账号是 `auth-and-writes` 2FA 时，写操作会要求一次性密码：

```
npm error code EOTP
npm error Open this URL in your browser to authenticate:
```

在**能交互的终端**里跑，按提示打开 URL 或输入 6 位 OTP。CI / 非交互环境
要绕过这道门，得用 npmjs.com 生成的 **Automation** token（该类 token 不受
OTP 拦截），写进 `~/.npmrc` 的 `//registry.npmjs.org/:_authToken`。

发布后用官方 registry 核对，别信 `npm view` 的默认值（可能命中镜像或本地缓存）：

```bash
curl -s https://registry.npmjs.org/ztheme-cli | node -e "let s='';process.stdin.on('data',d=>s+=d).on('end',()=>{const j=JSON.parse(s);console.log(j['dist-tags'].latest,Object.keys(j.versions).join(','))})"
```

`versions` 里应只剩你发过的版本；`time` 字段会保留历史版本名，那不是没删干净。
删除版本同样要 `--registry` + OTP：

```bash
npm unpublish ztheme-cli@<version> --force --registry=https://registry.npmjs.org
```
