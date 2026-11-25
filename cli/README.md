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
node cli/ztheme.mjs check bold-tech --strict     # 亮暗成对 + 对比度自查
```

`add` 默认写到 `./ztheme/<slug>.css`，内容是 `:root` 与 `.dark` 两段 CSS 变量。
把它 `@import` 到 `globals.css`（放在 Tailwind 之后）即可。

## 为什么这么小

- **零依赖**：只用 Node 内置 `fetch` 与 `node:fs`，不引入 commander / chalk 之类
- **不改你的文件**：只生成新文件并打印 import 行，不猜你的 `globals.css` 结构
  （自动 patch 会因 Tailwind v3/v4 布局差异而错，后续可加 `--patch` 但需 dry-run）
- **数据面与站点同一套**：`/r/themes/<slug>` 的 `cssVars` 就是站点门禁校验过的产物

## 尚未做

- 发布到 npm（需要定包名、跑 tarball 安装验证）
- `--patch` 直接改 globals.css（要做 `:root`/`.dark` 定位与幂等标记）
- `init` 脚手架（写 import、提示 Tailwind v4 的 `@theme inline` 映射）
