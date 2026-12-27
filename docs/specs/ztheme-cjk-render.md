# Ztheme CJK Readiness 渲染层规格（M1，2026-12-27）

> 上游：`docs/plans/Ztheme-主题验收与发布层-产品实施方案-20261227.md` §5.2 / §5.3 / §14。
> 状态：M1 实施中。**声明层** CJK 判定沿用 `docs/specs/ztheme-cjk-verified.md` 与 `utils/cjk-check.ts`，本文只定义**渲染层**（真实页面采集与判定）。
> 已拍板约束（§14）：Q1 判定只走服务端 `POST /r/render-check`；Q2 运行器放独立 `ztheme-render` 包，主 CLI 只薄转发；Q3 v1 **不把字形覆盖当阻塞门**，报告写 `coverage.glyphs = "unchecked"`；Q4 每路由每页默认上限 300 个文本节点，超出记 `truncated: true`，`--strict` 下不算通过；Q5 行高/标点 v1 只做 advisory，不进本渲染判定（后续版本）。

## 1. 链路

```
ztheme-render（独立包，Playwright/Chromium）
  → 打开 route × viewport × colorScheme
  → 采集「事实」：可见文本节点、字号/字重、前景色与合成背景、字体加载、溢出、定位
  → POST <ZTHEME_BASE>/r/render-check  { schema:"ztheme.render-facts/1", profile, facts, colorSchemesRan }
服务端 app/r/render-check/route.ts
  → zod 校验（上限 5000 facts / 2MB / 120 次每分每 IP）
  → utils/render-check.ts evaluateRenderFacts（唯一判定，颜色数学来自 utils/contrast-check → color-core）
  → 返回 { schema:"ztheme.render-check/1", ok, summary, findings, engine, modeCoverage? }
ztheme-render
  → 组装 ztheme.render-report/1，落盘 .ztheme/render-report.json（可用 --report 改路径）
  → 人类摘要 / --json；退出码 0/1/2
```

**判定单一真源**：`ztheme-render` 内**没有任何**对比度/阈值公式；阈值默认值在 `utils/render-check.ts`（4.5 / 3.0），也可由配置经服务端校验后覆盖。

## 2. 事实协议 `ztheme.render-facts/1`（POST /r/render-check 请求体）

```jsonc
{
  "schema": "ztheme.render-facts/1",
  "profile": "cjk",                     // "cjk" | "theme"
  "colorSchemesRan": ["light", "dark"], // cjk profile 要求 light + dark，缺任一 → CJK-R4 unknown
  "thresholds": { "textContrast": 4.5, "largeTextContrast": 3.0 }, // 可选
  "facts": [
    {
      "routeId": "home", "path": "/", "state": "default",
      "viewport": "desktop", "colorScheme": "light",
      "locator": { "selector": "main > ... > p:nth-of-type(1)", "textSample": "设置", "bbox": { "x": 0, "y": 0, "width": 100, "height": 20 } },
      "fontSizePx": 16, "fontWeight": 400,
      "foreground": "rgb(50, 50, 50)",   // runner 完成前景 alpha 合成后的不透明 sRGB
      "background": "rgb(255, 255, 255)", // runner 完成祖先背景 alpha 合成后的不透明 sRGB；无法合成时 null
      "backgroundIssue": "background-unresolvable:background-image", // background=null 时给原因码
      "fontFamily": "\"Noto Sans CJK SC\", sans-serif",
      "fontLoaded": true,                 // document.fonts.ready 后 status === "loaded"
      "cjkFallback": true,                // 计算样式 fontFamily 中是否含已知中文字族（声明/运行时栈事实）
      "overflow": { "horizontal": false, "clipped": false, "scrollWidth": 100, "clientWidth": 100, "tolerancePx": 1 },
      "evidence": { "textLength": 2 }
    }
  ]
}
```

**采集边界（v1）**：
- 遍历范围：`includeSelectors`（显式）→ `rootSelector` → `<main>` → `<body>`；跳过脚本/样式/模板、`aria-hidden="true"`、`[data-ztheme-ignore]` 与用户排除选择器、零尺寸文本节点、`display:none/visibility:hidden`。
- 背景合成：从元素到 `documentElement` 收集 `backgroundColor` 并 alpha 合成到不透明 sRGB（初始基底白）。祖先链遇 `background-image≠none`、`backdrop-filter≠none`、`mix-blend-mode≠normal`、`filter≠none`、`opacity<1` → `background=null` + `backgroundIssue=background-unresolvable:<原因>`（服务端判 unknown，不用截图猜色）。
- 前景：`getComputedStyle(el).color`；若 alpha<1 且背景已合成，先把前景合成到该背景上。
- 字体：等待 `document.fonts.ready`；`fontLoaded = document.fonts.status === "loaded"`；`cjkFallback` 是运行时计算字体栈是否含已知中文字族的**事实**（不是字形覆盖结论）。
- 文本节点上限：`maxNodesPerPage ?? 300`；超出仍统计总数并标 `truncated`。
- 截图（若配置了 `artifactsDir`）：每页一张 `.ztheme/artifacts/<runId>/<routeId>-<viewport>-<scheme>.png`；只作为 fail 发现上的证据路径。

## 3. 规则与阈值（唯一实现：`utils/render-check.ts`）

| profile | 对比度 | 溢出 | 字体回退/加载 | run 级 |
|---|---|---|---|---|
| `theme` | `RR-1.contrast.composited`（所有可见文本节点） | `RR-2.cjk.overflow`（仅 CJK 节点） | `RR-3.font.fallback`（仅 CJK 节点） | — |
| `cjk` | `CJK-R2.contrast.cjk`（仅 CJK 节点） | `CJK-R3.overflow.clip`（CJK 节点） | `CJK-R1.font.resolved`（CJK 节点） | `CJK-R4.mode.both` |

- **CJK 判定**：`textSample` 命中 CJK 统一表意文字（`\u3400-\u4DBF`、`\u4E00-\u9FFF`、`\uF900-\uFAFF`，或扩展 B+）；`cjk: true/false` 事实可覆盖（缺省由判定侧判断，避免两处口径不一致）。
- **对比度阈值**：普通文本 4.5；large text（`fontSizePx ≥ 24` 或 `fontSizePx ≥ 18.66 且 fontWeight ≥ 700`）3.0。颜色数学走 `contrastRatio`（`utils/color-core.mjs`，与 `/r/check` 同源）。
- **unknown 不是通过**：`background=null/空` → unknown（带 `backgroundIssue`）；颜色解析不了 → unknown `color-unparseable`；字体状态未给 → unknown `font-fallback-unmeasured`；溢出未测 → unknown `overflow-unmeasured`；cjk profile 缺配色模式 → run 级 `CJK-R4.mode.both` unknown（`mode-missing:<...>`）。
- **fail 原因码**：`cjk-fallback-missing`、`font-not-loaded`、`overflow`（`horizontal`/`clipped`）、对比度低于阈值。
- **ok 汇总**：有 fail → `false`；无 fail 有 unknown → `null`；全 pass → `true`。`summary = { pass, fail, unknown, total }`。
- **签名**：`sha256(JSON[ruleId, routeId, path, state, viewport, colorScheme, selector, 规范化 textSample, min])`；与度量数值无关，同一定位跨运行稳定（供 M2 基线对比用）。
- **v1 明确不做**：字形覆盖（`coverage.glyphs="unchecked"`）、行高/标点（CJK-A1/A2 advisory 留后续）、像素级视觉 diff、focus-visible、非文本控件边界。

### 3.1 Spike（Q3：字形覆盖，仅评估 v1.1 增强）

> 状态：**已做初轮实测（2026-12-27，Chromium via Playwright，locale zh-CN）**。结论：**v1 保持不做阻塞门**；`document.fonts.check()` 与 Canvas 宽度测量都不能证明字形覆盖。

实测（`.tmp/spike-glyph.mjs`，三组字体栈渲染同一段「设置保存𠮷」）：

| 栈 | 计算后 `fontFamily` | `document.fonts.check(font, text)` | Canvas 宽度 | `document.fonts.size` |
|---|---|---|---|---|
| A：`Inter, Arial, sans-serif`（显式拉丁族，无中文回退） | `Inter, Arial, sans-serif` | **true** | 80 | 0 |
| B：`Microsoft YaHei, PingFang SC, sans-serif`（显式中文字族） | `"Microsoft YaHei", "PingFang SC", sans-serif` | **true** | 80 | 0 |
| C：`NoSuchFontXYZ, sans-serif`（不存在的字体名） | `NoSuchFontXYZ, sans-serif` | **true** | 80 | 0 |

结论与边界：
1. **`document.fonts.check()` 不能用来判字形覆盖**：三组都返回 true（它只说明指定字体可用/已加载，不证明覆盖了文本里的汉字；且页面未用 `@font-face` 时 `fonts.size=0`）。
2. **Canvas 宽度在三种栈下都相同**（浏览器用系统回退渲染出同样 80px），无法区分「有中文字形」与「回退到系统字体」，更不能检出缺字豆腐块。
3. **cmap 解析仍是唯一有希望的方法，但只对可读取的字体文件（webfont）可行**：系统字体不暴露文件，`unicode-range` 子集字体需要把码点映射到实际子集文件；Google CJK 子集、本地系统回退两类在本轮未验证，v1.1 是否可用**待定**。若将来做成，只能作为「可读取 webfont 的可选增强」，不能覆盖全部渲染，也不能升级为 v1 阻塞门。
4. 因此 v1 的 `CJK-R1` 只判**声明回退（运行时计算字体栈含已知中文字族）+ `document.fonts.ready` 后的加载状态**；报告固定 `coverage.glyphs="unchecked"`，徽章文案注明「字形覆盖项未校验」。

v1.1 可选增强的待办（不定日期）：仅在 readable webfont 场景验证 cmap 方案；在报告中作为独立 `glyphCoverage` 证据列出，与现有 `CJK-R1` 分栏呈现。

## 4. 报告契约 `ztheme.render-report/1`（M3 定稿，2026-12-27）

`ztheme-render` 写出的 JSON（`.ztheme/render-report.json`，`--report` 可改）：

> **契约门禁 / conformance suite**：`scripts/check-render-contract.mjs`（已挂 `npm run check:render-contract` 与 `npm run verify`）。它校验两份真实跑出的公开报告样例（`docs/samples/render-report-example.json`、`render-report-cjk-example.json`）的结构不变量，并用 7 个内建负例（改坏 schema / summary / ok / coverage.glyphs / status / signature / 删 ruleId）自证门会红。已实跑：2 份真实样例 OK + 7 个负例全部拦截，exit 0。

```jsonc
{
  "schema": "ztheme.render-report/1",
  "runId": "2026-12-27T...-ab12cd",
  "generatedAt": "2026-12-27T...Z",
  "engine": { "name": "ztheme-render", "version": "0.1.0", "contract": "ztheme.render-contract/1", "ruleset": "ztheme.render-rules.cjk/1", "thresholds": { "textContrast": 4.5, "largeTextContrast": 3 } },
  "target": { "baseUrl": "http://127.0.0.1:3000", "profile": "cjk", "locale": "zh-CN", "timezone": "Asia/Shanghai", "viewports": [...], "colorSchemes": ["light", "dark"] },
  "ok": null,
  "summary": { "pass": 2, "fail": 0, "unknown": 2, "total": 4, "truncatedPages": 0, "errorPages": 0 },
  "coverage": { "glyphs": "unchecked", "truncated": false, "pages": [ { "routeId": "home", "path": "/settings", "state": "default", "viewport": "desktop", "colorScheme": "light", "status": "ok", "totalTextNodes": 12, "collectedFacts": 12, "truncated": false } ] },
  "modeCoverage": { "required": ["light", "dark"], "ran": ["light", "dark"], "missing": [] },
  "findings": [ { "ruleId": "CJK-R2.contrast.cjk", "severity": "error", "status": "fail", "routeId": "home", "path": "/settings", "state": "default", "viewport": "mobile", "colorScheme": "dark", "locator": {...}, "measured": { "contrast": 3.42, "fontSizePx": 14, "fontWeight": 500, "large": false }, "threshold": { "type": "wcag-text", "min": 4.5, "large": false }, "signature": "sha256:...", "evidence": { "screenshot": "artifacts/<runId>/settings-mobile-dark.png" } } ],
  "reproduce": "npx ztheme-render@0.1.0 --config .ztheme/render.json --profile cjk"
}
```

- 事实被截断：`summary.truncatedPages > 0`、`coverage.truncated=true`；对应页 `collectedFacts < totalTextNodes`。
- `findings` 来自服务端 `/r/render-check`；runner 只追加 fail 项的截图证据路径。
- 页面加载失败：`coverage.pages[].status="error"` + `error`；全部页面失败或无可采集事实 → 运行错误 exit 2（不生成通过结论）。

## 5. 退出码（与方案 §5.3.3 / Q4 一致）

| 情况 | 退出码 |
|---|---|
| 无 fail，无 unknown/truncated/error | 0 |
| 存在 fail | 1 |
| `--strict` 且存在 unknown、`truncated` 或部分页面 error | 1 |
| 非 strict 且无 fail（即使有 unknown/truncated） | 0（报告照常标出） |
| 配置/浏览器/网络错误，站点非 2xx，全部页面失败 | 2 |

## 6. 落点清单（本轮新增/修改）

| 文件 | 内容 |
|---|---|
| `utils/render-check.ts` | 新增：渲染事实类型、`containsCjk`、`isLargeText`、`signatureOf`、`evaluateRenderFacts`（唯一判定） |
| `app/r/render-check/route.ts` | 新增：`POST /r/render-check`（zod 校验、限流、`jsonError` 合约、NO_STORE_HEADERS） |
| `tests/render-check.test.ts` | 新增：CJK 过滤、large text 阈值、unknown 不判 pass、溢出/字体原因码、CJK-R4、签名稳定等 11 例 |
| `render/`（新独立包 `ztheme-render@0.1.0`） | `package.json`、`bin/ztheme-render.mjs`、`src/cli.mjs`（init / run / cjk|theme profile / 截图 / 报告 / 退出码）、`README.md` |
| `cli/commands/render.mjs` + `cli/ztheme.mjs` | 主 CLI 新增 `render` 薄转发：找得到 `ztheme-render` 就委托，否则提示 `npx ztheme-render@0.1.0 …` 并 exit 2；主 CLI 不依赖 Playwright |

## 7. 验收用例（与方案附录 A 对应）

| # | 场景 | 期望 |
|---|---|---|
| R1 | 普通中文页面、对比度充足、字体声明中文字族、无裁切 | cjk profile 全 pass → `ok:true`（modeCoverage light+dark） |
| R2 | 中文文本前景/底色对比度 3.0（14px 常规） | `CJK-R2` fail，measured.fontSizePx=14、large=false、阈值 4.5 |
| R3 | 渐变/图片/半透明叠层背后的文本 | background=null + issue → `CJK-R2` unknown，不判 pass；`--strict` exit 1 |
| R4 | 窄屏中文按钮文字被裁切 | `CJK-R3` fail（horizontal 或 clipped） |
| R5 | 字体栈只写拉丁族（无中文回退）/字体加载失败 | `CJK-R1` fail，原因码可区分 |
| R6 | 只跑 light 未跑 dark | `CJK-R4.mode.both` unknown，整体 `ok:null` |
| R7 | 文本节点超过 300 | 页 `truncated:true`、`collectedFacts<totalTextNodes`；`--strict` exit 1 |
| R8 | 站点不可达或路由 500 | exit 2，报告不出现 `ok:true` |

> **本轮验证状态（2026-12-27 实测）**：
> - `node node_modules/typescript/bin/tsc --noEmit` → exit 0；`node scripts/check-error-contract.mjs`、`check:text --strict`、`check:cli-version --strict` → 通过。
> - `node --import tsx --test tests/render-check.test.ts tests/cli-version.test.ts` → 13 pass / 0 fail。
> - 真实浏览器端到端（静态夹具页 `http://127.0.0.1:3210` + 直接挂载 `app/r/render-check/route.ts` 的本地 stub `http://127.0.0.1:3101`；**未经过 Next 全量服务器**，因为本机 `next dev` 的 PGlite 初始化失败，与渲染路由无关）：
>   - `cjk` profile：1 路由 × 1 视口 × light+dark → 页面 2、文本节点 10、采集事实 10；pass 23 / fail 6 / unknown 2；exit 1；`coverage.glyphs="unchecked"`。
>   - `theme` profile 同夹具 → pass 22 / fail 6 / unknown 2；exit 1。
>   - `--max-nodes 2 --strict` → `coverage.truncated=true`（每页只采 2/5），exit 1（即使 fail 之外也因截断不通过）。
>   - 夹具里的坏对比度（1.23 / 1.07）、被裁切中文、缺中文回退字体、渐变背景 unknown 均按规则命中；证据见执行台账。
> - 环境改动的说明：本机 `node_modules` 原为 Linux 版 esbuild，已补装 `@esbuild/win32-x64@0.28.2`（`--no-save --no-package-lock`）并执行 `npx playwright install chromium`（当前 Playwright 1.66.1 需要 chromium-headless-shell 1260）；未写入 `package.json`/锁文件。
