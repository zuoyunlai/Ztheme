# ztheme-render（alpha，0.1.0）

Ztheme 的**渲染验收运行器**：在真实浏览器里打开你的页面，采集文本/颜色/字体/溢出等事实，交给站点 `POST /r/render-check` 判定。它属于独立 npm 包，主 `ztheme-cli` 不硬依赖 Playwright；主 CLI 的 `ztheme render` 只做薄转发。

> 状态：M1 alpha。规格见 [`docs/specs/ztheme-cjk-render.md`](../docs/specs/ztheme-cjk-render.md)。v1 不把字形覆盖当阻塞门（报告 `coverage.glyphs="unchecked"`）；行高/标点不在 v1 门禁内。

## 安装与准备

```bash
npm i -D ztheme-render
npx playwright install chromium
```

仓库内开发可直接运行：`node render/bin/ztheme-render.mjs --help`。

## 用

```bash
# 1. 生成配置（.ztheme/render.json），编辑 routes / baseUrl 为你的应用地址
ztheme-render init --dir . --base-url http://127.0.0.1:3000

# 2. 启动你的应用（要让 baseUrl 可访问；运行器不负责启动应用）

# 3. 跑 CJK 就绪度（light + dark 都要配；缺一会被判 unknown）
ztheme-render --config .ztheme/render.json --profile cjk --strict

# 4. 跑主题回归检查（theme profile；M2 起加基线对比）
ztheme-render --config .ztheme/render.json --profile theme --strict
```

或通过主 CLI 薄转发：`ztheme render --profile cjk`（主 CLI 自身不含 Playwright；找不到渲染包时会提示 `npx ztheme-render@0.1.0 …` 并 exit 2）。

常用参数：`--base-url` 覆盖配置、`--api-base` 覆盖判定站点（默认 `ZTHEME_BASE` 或 `https://www.ztheme.com.cn`）、`--routes /,/settings` 临时指定路由、`--scheme light|dark` 只跑一个配色、`--json` 只输出报告 JSON、`--markdown` 输出 PR 摘要、`--report FILE`、`--max-nodes 300`、`--no-screenshot`。

### 基线（M2）

```bash
# 人工确认当前结果可信后，建立/更新基线（写 .ztheme/render-baseline.json，exit 0）
ztheme-render --config .ztheme/render.json --profile theme --update-baseline

# 之后每次运行自动与基线对比：newRegressions / fixed / persisting / newUnknown / resolved
ztheme-render --config .ztheme/render.json --profile theme --strict
```

基线只存「发现签名 → 状态 + 定位元数据」，不存像素金图与度量数值；基线文件应入版本库。引擎 major.minor 不一致时拒绝自动对比（exit 2，提示重新 `--update-baseline`）。基线与 PR 摘要会自动写入 `GITHUB_STEP_SUMMARY`（如果该环境变量存在）。

### 源码审计（M2，可选）

- `--with-audit`：调用同仓/已配置的 `ztheme-cli audit . --json`（找不到可用 `ZTHEME_CLI_BIN` 指定 cli/ztheme.mjs），把结果合并进报告的 `sourceAudit`；
- `--audit-json FILE`：合并已有 audit JSON（离线性更好）；
- 退出码：`sourceAudit.errors > 0` → exit 1；`--audit-strict` 时 `warnings > 0` 也 exit 1。

接入指南（面向伙伴，含 GitHub Actions 示例与反馈清单）：[`docs/deploy/render-ci-alpha.md`](../docs/deploy/render-ci-alpha.md)；示例配置与工作流在 `examples/`。

## 退出码

`0` 通过（非 strict 下 unknown 只报告）；`1` 有 fail，或 `--strict` 下存在 unknown / `truncated` / 部分页面 error；`2` 配置、浏览器、网络或站点错误。

## 配置（`.ztheme/render.json`）

`init` 生成的模板含：`baseUrl`、`routes`（`{id, path, states?}`）、`viewports`、`colorSchemes`（`light`/`dark`）、`locale`/`timezone`、`includeSelectors`/`excludeSelectors`、`thresholds`（`textContrast` 4.5、`largeTextContrast` 3.0、可选 `overflowTolerancePx`）、`waitFor`、`maxNodesPerPage`（默认 300）、`baseline`、`artifactsDir`。

排除不想被检查的节点：在元素上加 `data-ztheme-ignore`，或配置 `excludeSelectors`。背景是渐变/图片/半透明/滤镜/混合模式时如实判 `unknown`（不猜色、不判通过）。

## 输出

默认写 `.ztheme/render-report.json`（`ztheme.render-report/1` 初稿）；截图写到 `.ztheme/artifacts/<runId>/`（若配置了 `artifactsDir`）。报告含 `ok`、`summary`、`coverage`（`glyphs:"unchecked"`、每页采集/截断情况）、`findings`（带规则 ID、三态、测量值、阈值、原因码、稳定签名、证据路径）与 `reproduce` 命令。

## 边界（v1）

- 不启动你的应用；不处理登录态（需要认证的页面请自行提供可访问的预览/测试会话，后续版本再扩展）。
- 不做像素级截图门禁、不做行高/标点/字形覆盖门禁、不做自动修复。
- 只上传事实（颜色、字号、字重、字体栈/加载状态、溢出测量、文本样本 ≤500 字符）到配置的判定站点；不上传页面 HTML/源码，截图留在本地/CI artifacts。
