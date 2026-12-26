# Ztheme 借鉴 Style Atlas：边框宽度与风格表达反哺修订报告（2026-12-26）

> 本文是 2026-12-26 对 [Style Atlas](https://weepwood.github.io/style-atlas/) 关于「边框宽度如何参与风格识别」的核实与反哺，作为下一轮改动的直接输入。
> **标注约定**：`实测` ＝ 本轮在本机跑命令 / 读文件 / 真实抓取页面得到；`推演` ＝ 按代码路径推导、未起服务验证；`判断` ＝ 需要决策的意见。三者不在同一行混写。
> **可修订**：新增结论请追加到 §7 修订记录；已核实的条目不要重写，只追加反证。
> **本轮边界**：只读核实 + 成文落盘，**未改动任何产品代码**。同日早前已有未提交的「圆角 / 阴影 / 字体 / 间距跟随主题」改动留在工作区，本文在需要时把它当现状基线引用，不重复叙述。
> **与本仓既有报告的关系**：体例沿用《[Ztheme 借鉴 font-kit 字体栈反哺报告](Ztheme-借鉴-font-kit-字体栈反哺报告-20261207.md)》。本文只回答一件事——**边框宽度值不值得做成 ztheme 的 token、用什么语义、Tailwind v4 下怎么落地、代价是多少**。

---

## 0. 结论摘要

**判断一：边框宽度是风格身份的一部分，但 Style Atlas 的用法是「每风格一个基础值、默认 1px」，不是全局加粗。** 实测其样式表：基础 `--atlas-border-width: 1px`；30 套里只有 4 套覆盖——新粗野主义 3px、包豪斯几何 2px、像素复古 4px、孟菲斯 2px；其余 26 套继承 1px。黏土拟态、新拟物、玻璃拟态、极光界面这些靠阴影 / 透明 / 高光表达柔和感，强行统一加粗会毁观感。

**判断二：ztheme 当前完全没有边框宽度这个维度（实测）。** 全仓 `*.ts / *.tsx / *.mjs / *.css / *.json` grep `border-width|borderWidth` → **0 命中**；主题令牌只有边框**颜色**（`--border`、`--input`、`--ring`），`COMMON_STYLES`、保存 schema、导出、编辑面板、42 套预设都没有边框宽度。组件里写死了 1px / 2px / 1.5px。

**判断三：接入不是「加一个变量」。** Tailwind **4.3.5** 编译实测：`.border { border-width: 1px }`、`.border-2 { border-width: 2px }` 是固定 px，即使 `@theme inline` 里声明了 `--border-width: 3px` 也不读；Tailwind v4 没有 `--border-width-*` 命名空间。要让设置生效必须写 `border-[length:var(--border-width)]` 或 v4 简写 `border-(length:--border-width)`（方向边框同理）；写成 `border-[var(--border-width)]` 会被当成 **border-color**。另外 ztheme 的写入校验、非颜色分类器、导出生成器等至少 8 处白名单不更新就会把新键当颜色或直接丢掉。

**判断四（判断，建议）：采用单值主令牌 `--border-width`（默认 `1px`，建议 0–4px）+ 派生强调档 `--border-width-strong: max(2px, var(--border-width))`。** 前者对齐 Style Atlas 的「一个基础值」；后者只服务 ztheme 现有的 3 处定价强调卡（原来写死 `border-2`），避免粗野主题下变成 6px。预设侧先在现有 42 套里挑 4 套写值：粗野宣言 3px、焰芯像素 3px（可调至 4px）、泡泡糖 2px、街机复古 2px（候选，需验收）；其余保持缺省 1px，老主题 / 老数据 / 第三方 registry 天然兼容。

**判断五（顺带核实出的不一致，待收口）：** 站点 `app/globals.css` 的圆角刻度已经扩到 `xs` 和 `2xl–4xl`（`:50-57`），但导出侧的 `generateTailwindV4ThemeInline` 仍只生成 `radius-sm..xl`（`utils/theme-style-generator.ts:121-124`）；做 border-width 导出时建议顺手对齐，避免「站点能用、导出缺档」。

**建议**：分 4 批。P0 令牌全链路（零外观变化，约 0.5–1 人日）→ P1 组件迁移（约 1–1.5 人日）→ P2 预设标定 + AI 提示（约 0.5–1 人日）→ P3 导出对齐与文档（约 0.25 人日）。**收益最高的是 P0 + P2**：先把合同补齐、给 4 套硬边预设标定，再迁移组件，中间任何一步都可以单独停。

---

## 1. 核实台账（讨论中的说法 vs 本轮实测）

| # | 说法（来源） | 本轮实测 | 结论 |
|---|---|---|---|
| V1 | 边框粗细在主题里不可设置（上一轮讨论） | `config/theme.ts:5-17` 的 `COMMON_STYLES` 共 11 个键，无 border-width；`types/theme.ts:26-28` 只有 `border` / `input` / `ring` 三个颜色键，`:55-65` 是 radius / shadow / letter-spacing / spacing；全仓 grep `border-width\|borderWidth` **0 命中** | **成立** |
| V2 | 「app + components 约 102 处 `border`（1px）、78 处方向边框」（上一轮口头估算） | 按「259 个 `.tsx`（app + components，排除 `components/examples`）里的字符串字面量按空白切 token」全量重数：**`border` 148、方向边框 76、`border-2` 9、`border-0` 5、`border-[1.5px]` 1**，分布在 120 个文件 | **更正**：上一轮 102/78 是只看单行 `className="..."` 的窄口径，漏了多行 / 条件类；以本轮 148/76 为准 |
| V3 | Tailwind v4 有 `--border-width-*` 主题命名空间（讨论中的疑问） | 用仓库安装的 **tailwindcss 4.3.5** + `@tailwindcss/postcss` 实际编译探针：`--border-width: 3px` 写进 `@theme inline` 后 `.border` 仍输出 `border-width: 1px`；`border-width-3` **不生成任何规则** | **不成立**：没有该命名空间，必须用任意值 / 自定义 utility |
| V4 | 「`border-[var(--border-width)]` 可以设宽度」 | 实测编译输出：`.border-\[var\(--border-width\)\] { border-color: var(--border-width) }`——被当成颜色；`border-[length:var(--border-width)]` 与 `border-(length:--border-width)` 才输出 `border-width: var(--border-width)` | **更正**：必须带 `length:` 类型提示 |
| V5 | 自定义 utility `@utility border-theme` 可以和 `border` 一起被 `cn()` 正确合并（隐含前提） | 实测 `tailwind-merge`：`twMerge('border border-border', 'border-theme')` → 两类都在（不识别自定义类）；`twMerge('border border-border', 'border-[length:var(--border-width)]')` → `border-border border-[length:var(--border-width)]`（`border` 被正确合并掉）；`border-2` 同样被合并掉 | **不成立**：组件里用任意值写法（`border-[length:var(--border-width)]` / `border-(length:--border-width)`）更稳，交给 `tailwind-merge` 处理 |
| V6 | Style Atlas 30 套风格都靠粗边框表达 | 实测其样式表：`:root` 基础 `--atlas-border-width: 1px`；只有 4 个 `html[data-atlas-theme=…]` 覆盖：`brutal 3px`、`bauhaus 2px`、`pixel 4px`、`memphis 2px`；其余 26 套继承 1px（clay / glass / neumorphism / aurora 等靠阴影、透明、高光） | **不成立**：是「每风格一个基础值」，默认 1px |
| V7 | Style Atlas 详情里的 Token 就是站内实际应用的值（隐含前提） | 详情抽屉里新粗野主义写的是 `--brutal-border: 4px solid #101010`，而其站内 chrome 用的 `.topbar / .control-panel / .style-card { border-width: var(--atlas-border-width) }` 是 **3px**（HTML 属性 `data-atlas-theme="brutal"`）；像素复古两边都是 4px。详情块与站内实际值**存在漂移** | **部分成立**：只借语义，不照抄详情里的绝对数值；这也是 ztheme 必须「单一真源」的反面教材 |
| V8 | ztheme 的 42 套预设都是柔和风，不需要粗边框（隐含前提） | 实测 `data/theme-presets.json`：`neo-brutalism` radius `0px`、shadow `4px 4px 0px` opacity `1`、border `#000000`；`pixel-hellfire` radius `0px`、shadow `0px 2px 4px 0.4`；`bubblegum` radius `0.4rem`、shadow `3px 3px 0px` opacity `1.0`；`mono` radius `0rem`、shadow `0px 1px 0px 0` | **不成立**：至少 3–4 套会明显受益 |
| V9 | 42 套预设缺省 1px 即可，不用改 schema（隐含前提） | `types/theme.ts:55-65` 的 Zod schema 没有 border-width；`lib/theme-service.ts:27` 用该 schema 解析保存；`lib/ai/generate-theme/index.ts:1-3` 的输出 schema 来自 `themeStylesSchemaWithoutSpacing`（`types/theme.ts:93-95`）。Zod 默认 strip 未声明键 → 不改 schema 会静默丢值 | **不成立**：schema 必须加（建议 optional + 默认合并兜底） |
| V10 | 「加一个变量就完事」（隐含前提） | 实测下游至少 8 处白名单 / 分类器不更新会出错或忽略：`utils/token-kinds.mjs:10` 的 `NON_COLOR_TOKEN` 不匹配 `border-width` → 被当颜色；`utils/theme-value-guard.ts:21-29` 的 `LENGTH_KEYS` 没有它；`utils/export/token-view.ts:20-33` 的 `SCALAR_TOKEN_KEYS`；`utils/dtcg-export.ts:126` 只处理 radius；`utils/registry/themes.ts:86-103`；`utils/registry/v0.ts:126-132`；`utils/theme-style-generator.ts:84,113-124`；`components/editor/theme-control-panel.tsx:247-288` 无控件 | **成立**：接入面清单见 §2.4 |

> 台账纪律：V2、V4、V5 是讨论中被我先前说法带偏 / 假设不成立的三条，保留原文并给出更正，不改写成「我一开始就是这么说的」。

---

## 2. 现状盘点（实测）

### 2.1 ztheme 主题令牌链路（全链路都缺 border-width）

| 环节 | 位置 | 现状（实测） |
|---|---|---|
| 公共令牌清单 | `config/theme.ts:5-17` | 11 个键：3 个字体 + `radius` + 5 个 `shadow-*` 参数 + `letter-spacing` + `spacing`；**无 border-width** |
| 默认值 | `config/theme.ts:55-77`、`:108-123` | radius `0.625rem`；shadow 参数默认 `0.1 / 3px / 0px / 0 / 1px`；无 border-width |
| 类型 / 保存 schema | `types/theme.ts:26-28`、`:55-66`、`:93-95`；`lib/theme-service.ts:27` | `border` / `input` / `ring` 是颜色；`themeStylePropsSchema` 决定保存时保留哪些键；AI 生成 schema 还是去掉 spacing 的版本 |
| 值安全守卫 | `utils/theme-value-guard.ts:21-29`、`:35-36`、`:80-84` | `LENGTH_KEYS` 白名单只含 radius / spacing / letter-spacing / shadow 参数；新键不加进去会走「颜色 / 未知值」通道，只做 CSS 逃逸检查 |
| 非颜色分类 | `utils/token-kinds.mjs:10` | `NON_COLOR_TOKEN = /(radius\|font-\|tracking\|spacing\|letter-\|shadow\|leading)/i`；不匹配 `border-width` → `isColorToken('border-width') === true` → 品牌派生 / HSL 调整 / 颜色校验会把它当颜色 |
| 应用 / 注入 | `utils/theme-apply-core.mjs:224-245`；`components/theme-script.tsx:151-164`；`utils/apply-theme.ts:43` | `collectThemeCssVars` 遍历 `commonKeys`（取 light）→ 当前 mode 的颜色键 → `buildShadowMap`；只要进 `COMMON_STYLES` + 默认值，注入链路自动覆盖（待加键） |
| 导出 CSS / Tailwind v4 | `utils/theme-style-generator.ts:84`、`:89-95`、`:113-124` | 显式拼 `--radius`、`--shadow-*`、tracking、spacing；`generateTailwindV4ThemeInline` 只生成 `--radius-sm..xl`（`:121-124`） |
| registry 导出 | `utils/registry/themes.ts:86-103`、`:105-131`；`utils/registry/v0.ts:126-132` | `cssVars.theme` 只放 fonts / radius / tracking 公共项（light/dark 里再补 shadow / spacing）；v0 同样只有 radius 系列 |
| 扁平导出视图 | `utils/export/token-view.ts:20-33`；`utils/dtcg-export.ts:126` | `SCALAR_TOKEN_KEYS` 列出非颜色令牌（无 border-width）；DTCG 分组只认 `font-*` / `radius` / 颜色，其余进 `unsupported` |
| 编辑面板 | `components/editor/theme-control-panel.tsx:247-257`、`:259-269`、`:271-288` | 「其他」Tab 只有 圆角（0–5rem）、间距、阴影控件；没有边框粗细 |
| 预设数据 | `data/theme-presets.json` | **42 套**；去重后的样式键列表里没有 border-width；无任何预设带该字段 |
| 站点 Tailwind 主题 | `app/globals.css:48-57`、`:89-103` | 同日已扩展 `--radius-xs` + `--radius-2xl..4xl`（全部由 `--radius` 派生）；`:root` 另有站点专用的 `--radius-cta`（圆角档主题 → 胶囊）。**没有** border-width |

### 2.2 Style Atlas 实测（2026-12-26，Playwright 真实抓取）

- 首页共 **30 个** `button.detail-button`（`aria-label` 形如「查看××详情」），逐一点开抽屉，提取说明与 CSS Token 块；另直接读取页面样式表中所有 `html[data-atlas-theme=…]` 规则。
- 全局样式表：`html[data-atlas-theme] .topbar, html[data-atlas-theme] .control-panel, html[data-atlas-theme] .style-card { border-width: var(--atlas-border-width); border-radius: var(--atlas-panel-radius); }`；基础 `:root` 中 `--atlas-border-width: 1px; --atlas-panel-radius: 24px; --atlas-control-radius: 999px;`。
- 显式覆盖边框宽度的只有 4 套：

| 主题 id（Atlas） | 中文名 | `--atlas-border-width` | `--atlas-panel-radius` | `--atlas-control-radius` | `--line` |
|---|---|---|---|---|---|
| `brutal` | 新粗野主义 | **3px** | 0 | 0 | `#101010` |
| `bauhaus` | 包豪斯几何 | **2px** | 0 | 0 | `#161616` |
| `pixel` | 像素复古 | **4px** | 0 | 0 | `#101329` |
| `memphis` | 孟菲斯 | **2px** | `18px 4px 18px 4px` | `18px 4px 18px 4px` | `#2e2a33` |
| 其余 26 套（glass / bento / aurora / clay / editorial / swiss / cyber / terminal / luxury / neumorphism / material / vaporwave / y2k / organic / zen / academia / fluent-mica / notion-workspace / liquid / halftone / command / oled / soft-gradient / papercut / ink-wash / isometric） | — | 继承 1px | 各自覆盖 | 各自覆盖 | 各自覆盖 |

- 详情抽屉里的风格 Token 组合（实测原文节选）：
  - 新粗野主义：`--brutal-border: 4px solid #101010; --brutal-hard-shadow: 10px 10px 0 #101010; --brutal-radius: 0px; --brutal-accent: #FFDD00; --brutal-heading-weight: 900;`；说明是「硬边框、高饱和颜色、错位和夸张文字」；风险提示：「**边框、阴影和颜色必须建立统一规则**」。
  - 像素复古：`--pixel-border: 4px solid #101329;`
  - 暗黑学院：`--academia-border: 1px solid rgba(217,200,169,.28);`
  - 液态光学玻璃：`--liquid-outline: 1px solid rgba(255,255,255,.8);`
  - 玻璃拟态：`--glass-border: rgba(255,255,255,.72);`（只有颜色，宽度未在详情块出现）
  - 极光界面：`--aurora-border: rgba(255,255,255,.18);`；说明写「轻透明面板与精细边框」
  - 瑞士国际主义 / 开发者终端 / OLED / 指挥仪表盘 / Fluent 云台 等：详情块只给 `--swiss-border` / `--terminal-border` / `--oled-line` / `--command-line` / `--fluent-mica-stroke` 颜色值，没有宽度 → 宽度走全局 1px。
- 其它维度线索（本轮不抄，只登记）：`--atlas-panel-radius` 与 `--atlas-control-radius` 是两个独立槽位（如 clay 34/22、material 28/999、terminal 8/4、oled 14/12）；还有 `--atlas-heading-transform`、`--atlas-heading-spacing`、`--atlas-heading-weight` 等标题变量。
- 漂移记录（V7）：新粗野主义详情块写 **4px**，站内 chrome 实际是 **3px**；像素复古两边一致（4px）。→ 借语义（粗野 = 3–4px 实线 + 硬阴影 + 0 圆角）而不照抄某一个数字。

![Style Atlas 首页](assets/style-atlas-home-20261226.png)

![新粗野主义详情抽屉滚到底部的 CSS Token 块（--brutal-border: 4px solid #101010）](assets/style-atlas-neo-tokens-20261226.png)

### 2.3 Tailwind v4.3.5 编译实测（决定落地手法）

环境：仓库 `node_modules/tailwindcss` 版本 **4.3.5**，`package.json` 的 devDependencies 是 `tailwindcss: ^4`、`@tailwindcss/postcss: ^4`（`@tailwindcss/cli` 未安装，探针用 postcss API 跑）。探针 `.tmp/twtest/in.css` 核心内容：

```css
@import "tailwindcss" source(none);
@source inline("border");
@source inline("border-2");
@source inline("border-(length:--border-width)");
@source inline("border-[length:var(--border-width)]");
@source inline("border-[var(--border-width)]");
@source inline("border-t-(length:--border-width)");
@source inline("border-width-3");
@source inline("border-width");
@utility border-theme { border-width: var(--border-width); }
@theme inline { --border-width: 3px; --border-width-base: 3px; --border-width-3: 3px; }
```

编译输出（实测）：

| 写的类名 | 生成的 CSS | 结论 |
|---|---|---|
| `border` | `.border { border-width: 1px; }` | 固定 1px，不读 `--border-width` |
| `border-2` | `.border-2 { border-width: 2px; }` | 固定 2px |
| `border-width-3` | （无输出） | 没有 `--border-width-*` 命名空间 |
| `border-(length:--border-width)` | `.border-\(length\:--border-width\) { border-width: var(--border-width); }` | ✅ v4 简写可用 |
| `border-[length:var(--border-width)]` | `.border-\[length\:var\(--border-width\)\] { border-width: var(--border-width); }` | ✅ 任意值 + 类型提示可用 |
| `border-[var(--border-width)]` | `.border-\[var\(--border-width\)\] { border-color: var(--border-width); }` | ❌ 被当成颜色 |
| `border-t-(length:--border-width)` | `.border-t-\(length\:--border-width\) { border-top-width: var(--border-width); }` | ✅ 方向边框同理 |
| `border-theme`（`@utility`） | `.border-theme { border-width: var(--border-width); }` | ✅ 可用，但下方 `twMerge` 不认 |

`tailwind-merge`（仓库 `cn()` 使用）实测：

| 输入 | 输出 | 判定 |
|---|---|---|
| `twMerge('border border-border', 'border-[length:var(--border-width)]')` | `border-border border-[length:var(--border-width)]` | `border` 被正确合并掉 ✅ |
| `twMerge('border-2', 'border-[length:var(--border-width)]')` | `border-[length:var(--border-width)]` | `border-2` 被合并掉 ✅ |
| `twMerge('border border-border', 'border-(length:--border-width)')` | `border-border border-(length:--border-width)` | v4 简写同样被识别 ✅ |
| `twMerge('border-t', 'border-t-[length:var(--border-width)]')` | `border-t-[length:var(--border-width)]` | 方向边框被识别 ✅ |
| `twMerge('border border-border', 'border-theme')` | `border border-border border-theme` | 自定义类不被识别 ❌（CSS 层叠决定胜负，不可控） |

**对本站的意义**：主题切换是运行时改根元素 `--border-width`，而 `border-[length:var(--border-width)]` 编译成 `border-width: var(--border-width)`，所以切主题实时生效、无需重建；类名必须是源码里的静态字符串（Tailwind 才能扫到）。
**对导出的意义**：导出的主题 CSS 会带 `--border-width`，但外部项目的原生 `border` 仍是 1px；要让外部组件跟随，需要它们也用同样的任意值类名（随 registry 组件一起分发），或在文档里给出 `@utility` / 写法示例。

### 2.4 组件层现状（实测）

统计口径：`app/` 与 `components/` 下全部 `.tsx`（**259 个文件**，排除 `components/examples`），抽取字符串字面量按空白切 token，count `border` / `border-{t,b,l,r,x,y}` / `border-2` / `border-0` / `border-[…]`。

| 目录 | `border`（1px） | 方向边框 | `border-2` | `border-0` | `border-[…]` | 文件数 |
|---|---|---|---|---|---|---|
| `app/(zh)` | 24 | 17 | 3 | 3 | 0 | 16 |
| `app/(en)` | 11 | 1 | 1 | 0 | 0 | 8 |
| `app/other` | 0 | 2 | 0 | 0 | 0 | 1 |
| `components/editor` | 34 | 12 | 2 | 2 | 0 | 29 |
| `components/home` | 11 | 6 | 0 | 0 | 0 | 11 |
| `components/ui` | 34 | 13 | 0 | 0 | 1 | 32 |
| `components/other` | 34 | 25 | 3 | 0 | 0 | 23 |
| **合计** | **148** | **76** | **9** | **5** | **1** | **120** |

`border-2` 的 9 处逐一分类：

| # | 位置 | 当前用途 | 建议归类 |
|---|---|---|---|
| 1 | `app/(zh)/figma/page.tsx:149` | `Avatar` 的 `border-2 border-background` 白边 | **保持固定**（头像隔离边） |
| 2 | `app/(zh)/pricing/page.tsx:99` | 免费版定价卡 `border-2` | 走 `strong` |
| 3 | `app/(zh)/pricing/page.tsx:137` | AI 积分包主推卡 `border-2` | 走 `strong` |
| 4 | `app/(en)/en/pricing/page.tsx:70` | 英文主推卡 `border-2 border-primary/40` | 走 `strong` |
| 5 | `components/editor/action-bar/components/theme-toggle.tsx:18` | 开关 `border-2 border-transparent`（占位） | **保持固定**（透明占位，改宽度会挪滑块） |
| 6 | `components/editor/ai/drag-and-drop-image-uploader.tsx:31` | 拖放上传区 `border-2 border-dashed` | 候选 `border-[length:var(--border-width)]`（可验收） |
| 7 | `components/loader.tsx:40` | 加载器圆环 `border-2` | **保持固定**（动画线宽） |
| 8 | `components/loader.tsx:98` | 加载器脉冲环 `border-2` | **保持固定**（动画线宽） |
| 9 | `components/user-profile-dropdown.tsx:145` | 下拉菜单里的开关 `border-2 border-transparent` | **保持固定**（透明占位） |

> 汇总：上表 9 个 `border-2` 位置中，5 个固定（#1、#5、#7、#8、#9），3 个走 `strong`（#2、#3、#4），1 个候选跟随基础档（#6）。

其余特殊值：
- `components/ui/chart.tsx:229`：`border-[1.5px] border-dashed` 图表网格虚线 → **保持固定**（1.5px 是图表刻度线，不参与皮肤）；
- `border-0` 5 处（`app/(zh)/community/components/community-theme-card.tsx:81,87,95`、`components/editor/code-panel.tsx:314`、`components/editor/theme-preset-select.tsx:337`）→ 明确去掉边框，保持 `border-0`；
- `border-transparent` / `border-background` 这类「用边框占位或做隔离」的用法在普通 `border` 里还有若干，迁移时必须和实线描边分开处理（按上下文人工复核，不能无脑替换）。

### 2.5 同日已落地基线（未提交，非本轮改动）

在写本文之前，同一工作区已完成一轮「圆角 / 阴影 / 字体跟随主题」：

- `app/globals.css:50-57`：`--radius-xs` 与 `--radius-2xl..4xl` 全部由 `--radius` 派生；`:89-103` 新增站点语义变量 `--radius-cta`（`--radius > 0.5rem` 的圆角档主题 → CTA 胶囊，其余取 `--radius`）；
- `components/ui/badge.tsx:8` 基类 `rounded-full → rounded-md`；Tabs / 开关 / 滑块 / 滚动条 / 按钮等 13 类控件改用主题半径（细节见前两轮对话与工作区 diff，不在本文重复）；
- 英文 `/en/ai`、`/en/cli`、`/en/extract`、`/en/figma` 的 8 个 CTA 改 `rounded-[var(--radius-cta)]`；`components/home/hero.tsx:32` 去掉内联 Noto Serif SC，改吃 `--font-serif`；
- 当轮验证记录：tsc / eslint / diff-check exit 0；38 项主题相关单测 pass；Playwright 20+ 页面 × 5 主题逐元素对账 0 mismatch；`--spacing`、`--letter-spacing` 也实测跟随。

**结论：现在除边框宽度之外，其余可主题化的维度已进入主题令牌链路；本文只补这一块。**

---

## 3. 借鉴清单（Style Atlas → ztheme）

| 编号 | 维度 | 本仓现状（实测） | Style Atlas 做法（机制名） | 判断（抄 / 不抄、成本档） |
|---|---|---|---|---|
| B-01 | 边框宽度基础令牌 | 全链路无；组件写死 1px / 2px / 1.5px（§2.1、§2.4） | `--atlas-border-width` 基础 1px；4/30 风格覆盖为 2–4px；`border-width: var(--atlas-border-width)` 统一作用于 `.topbar / .control-panel / .style-card` | **应抄语义**：`--border-width` 作为 `COMMON_STYLES` 令牌、默认 1px、每套预设可覆盖；**成本中**（P0） |
| B-02 | 强调档层级 | 9 处 `border-2` 写死；其中 3 处定价强调卡 | Atlas 没有 strong 档，单值贯通所有 chrome | **部分抄**：主值抄 Atlas；`--border-width-strong: max(2px, var(--border-width))` 是本地扩展（只给 3 处定价卡）；**成本低** |
| B-03 | 边框 × 圆角 × 阴影联动 | radius / shadow 已是令牌；4 套硬边候选（§1 V8） | 详情 token：`--brutal-border: 4px solid #101010`、`--brutal-hard-shadow: 10px 10px 0 #101010`、`--brutal-radius: 0px`；风险提示「边框、阴影和颜色必须建立统一规则」 | **应抄思想**：预设把 border-width 与硬阴影 / 0 圆角成组标定；**不照抄**绝对数值（4px/10px 会压垮柔和风格）；**成本低**（P2） |
| B-04 | 边框线型（solid / dashed / dotted） | 只有 dropzone / 图表用 `border-dashed`；无令牌 | 用 border shorthand 含 style（`4px solid`）；多数实线 | **本轮不抄**：线型保持组件级常量（dropzone 虚线、图表虚线都是功能性）；以后有需求再开 `--border-style`；**成本 —** |
| B-05 | 面板 / 控件双圆角槽 | radius 派生刻度 + 站点 `--radius-cta`（§2.5） | `--atlas-panel-radius` / `--atlas-control-radius` 两个独立槽位（clay 34/22、material 28/999、terminal 8/4） | **已大半对齐**：不新增第三个圆角令牌；作为背景记录，若以后导出去做更细的「面板 vs 控件」分档再议 |
| B-06 | 标题字重 / 大小写 / 字距令牌 | 有全局 `--letter-spacing` + `font-sans/serif/mono`；无 heading-transform / heading-weight | `--atlas-heading-transform: uppercase`、`--atlas-heading-spacing`、`--atlas-heading-weight` | **本轮不抄**：范围外，登记到路线图 P3；**成本高** |
| B-07 | 负资产：整套风格皮肤 / 独立缩略页面 / 动效编排 | ztheme 是 Tailwind token 编辑器 + 42 套 token 预设，站点组件一套 | Atlas 每套风格一份独立的缩略组件 / CSS / 风险说明；且其详情 token 与站内实际值有漂移（V7） | **不抄**：只借「边框宽度是风格令牌」这一层；不搬运 Atlas 的布局 / 组件 / 30 套皮肤；不照抄会漂移的详情值 |

**结论先划界**：Atlas 对 ztheme 是「**度量衡参考**」而不是「皮肤库」——可借的是它把 border-width 作为风格级令牌的粒度（B-01）以及「边框 × 阴影 × 圆角成组」的原则（B-03）；不该借的是 30 套独立风格页面和其中的绝对像素值。

---

## 4. 修订批次计划（依次执行，每批可验收）

### 4.1 收益 / 成本评分（判断）

| 批次 | 内容 | 收益 | 成本估算 | 主要风险 | 顺序理由 |
|---|---|---|---|---|---|
| **P0** | `--border-width` 令牌全链路（默认 1px，组件暂不消费 → 零外观变化） | 高（合同先立） | 0.5–1 人日 | 低–中：白名单 / 导出面多，漏一处就丢值 | 先立合同，后续可以分步停 |
| **P1** | Tailwind v4 工具写法 + 约 230 个 border token 分类迁移 | 高（可见变化） | 1–1.5 人日 | 中：透明占位 / 功能性边框误替换会挪布局或毁动画 | P0 是它的前置；先迁移 UI/公共组件，再编辑器，再内容页 |
| **P2** | 4 套硬边预设标定（写入预设值）+ AI 提示 + 可选规则断言 | 中（风格立起来） | 0.5–1 人日 | 低：只是数据 + 提示词；需视觉验收 | 预设有值之后 P1 才有「粗野 = 3px」的展示对象；也可与 P1 并行 |
| **P3** | 导出对齐（`generateTailwindV4ThemeInline` 补 `radius-xs` / `2xl–4xl`）+ 外部用法文档 | 低–中（一致性） | 0.25 人日 | 低 | 收口；不阻塞 P0–P2 |

### 4.2 P0：令牌全链路（零外观变化）

改动点（全部带 `file:line`，均为实测）：

1. `config/theme.ts:5-17`：`COMMON_STYLES` 加入 `"border-width"`；`defaultLightThemeStyles`（`:28` 起）与 `defaultDarkThemeStyles`（`:80` 起）都加 `"border-width": "1px"`。因为 `collectThemeCssVars` 对 common 取 light（`utils/theme-apply-core.mjs:229-233`），light 缺省值必须存在。
2. `types/theme.ts:55-66`：`themeStylePropsSchema` 加 `"border-width": z.string().optional()`（建议 optional：旧库 / 旧预设 / 旧主题缺键时回落到默认 1px；若想强约束可先可选，后续迁移完再改必填）。`themeStylePropsSchemaWithoutSpacing`（`:93-95`）自动继承。`lib/theme-service.ts:27` 不需要改调用，但要测「旧主题保存后再读取仍有 1px」（靠默认合并）。
3. `utils/theme-value-guard.ts:21-29`：`LENGTH_KEYS` 加入 `"border-width"`（以及如做 strong：`"border-width-strong"` 或只在 CSS 派生不进主题）；`LENGTH_VALUE_RE`（`:35`）已支持 `px/rem` 等；建议再补「非负、范围 0–4px」的专用校验（可以是后续，先保证是合法长度）。
4. `utils/token-kinds.mjs:10`：`NON_COLOR_TOKEN` 正则加入 `border-width`（或 `border-width` 专用词），否则 `isColorToken("border-width")` 仍为 `true`，品牌派生（`utils/ai/brand-derive.ts:49`）、HSL 调整（`utils/hsl-adjust.ts:71`）、颜色校验（`utils/theme-sanitize.ts:27,52`）会把它当颜色处理。
5. 注入链路：`utils/theme-apply-core.mjs:224-245` / `components/theme-script.tsx:151-164` / `utils/apply-theme.ts:43` 是遍历式的，不改代码；但必须加单测证明 `--border-width` 进入首屏与客户端两条路径（沿用 `tests/theme-script-parity.test.ts` 的对账口径）。
6. 导出：
   - `utils/theme-style-generator.ts:84` 附近加 `borderVar = \n  --border-width: ${themeStyles[mode]["border-width"] ?? "1px"};` 并拼进 CSS（与 `radiusVar` 同处）；`generateTailwindV4ThemeInline`（`:113`）加推荐 utility 或注释（见 P3）；
   - `utils/registry/themes.ts:86-103`：`cssVars.theme` 加 `"border-width": getThemeValue(dark, light, "border-width") || "1px"`（与 `radius` 同槽）；`utils/registry/v0.ts` 对应位置加 `--border-width`；
   - `utils/export/token-view.ts:20-33`：`SCALAR_TOKEN_KEYS` 加 `"border-width"`；
   - `utils/dtcg-export.ts:111-135`：`border-width` 走 `$type: "dimension"` 分组（当前只认 radius，否则进 `unsupported`）。
7. 编辑面板：`components/editor/theme-control-panel.tsx:247-288` 在「其他」Tab 的圆角 / 间距附近加「边框粗细」控件（建议 0–4px，步进 0.25px 或 0.5px；默认 1px）。解析写法仿 `:92` 的 `parseFloat(currentStyles.radius.replace("rem", ""))`，但注意 `border-width` 单位统一用 `px` 字符串（如 `"1px"`、`"3px"`）以减少换算。
8. 预设数据：`data/theme-presets.json` 42 套先全部不写（缺省 1px 等价）；只加进 `themeStylePropsSchema` 的可选键即可。旧主题 / 第三方 registry 不受影响（**向后兼容来自默认合并**：`resolveThemeStyles` 在 `utils/theme-apply-core.mjs:212-217` 先合并 `default*` 再合并主题值）。
9. AI 生成侧：`lib/ai/generate-theme/index.ts` 用的 `themeStylesOutputSchema` 是 `themeStylesSchemaWithoutSpacing`，自动带上可选 `border-width`；在 `lib/ai/prompts.ts:36`（radius 分档提示那段）或 `utils/ai/styles.ts` 的风格描述里加一句「粗野/像素风可把 border-width 设为 2–4px；柔和风格保持 1px」——P2 做也行。

**P0 验收**：
- `npx tsc --noEmit` exit 0；`npx eslint` 改动文件 exit 0；`node --import tsx --test tests/theme-script-parity.test.ts tests/shadows.test.ts tests/initial-theme-apply.test.ts` 等主题相关单测全绿；`npm run check:presets`、`npm run check:parity`（检查脚本名见 `package.json` 的 scripts）exit 0。
- 加临时单测 / 探针：默认主题 `collectThemeCssVars(...)` 的输出包含 `"border-width": "1px"`；`themeValueIssue("border-width", "3px") === null`、`themeValueIssue("border-width", "1px; color:red") !== null`；`isColorToken("border-width") === false`；registry 导出 JSON 的 `cssVars.theme["border-width"] === "1px"`；DTCG 导出 `border-width` 为 dimension 而非 unsupported。
- **外观零变化**：P0 完成后，站点任何组件的 computed `border-*-width` 与改动前逐页对比不变（组件尚未消费新变量）；首页 / 定价 / 编辑器截图 diff 为 0。
- 估算：0.5–1 人日。

### 4.3 P1：Tailwind 工具写法与组件迁移

写法决策（由 §2.3 实测支撑）：
- 普通实线描边：`border` → `border-[length:var(--border-width)]`（或 `border-(length:--border-width)`；两者都过 twMerge；本文以 `border-[length:var(--border-width)]` 为准，与仓库现有 `rounded-[var(--radius-cta)]` 风格一致）。
- 方向边框：`border-t` / `border-b` / `border-l` / `border-r` / `border-x` / `border-y` → 对应 `border-t-[length:var(--border-width)]` 等。
- 强调档（仅 3 处定价卡）：`border-[length:var(--border-width-strong)]`；`--border-width-strong` 在 `app/globals.css` 的 `:root` 定义 `max(2px, var(--border-width))`（与 `--radius-cta` 同处，`:89-103` 旁）。
- 明确不迁移：`border-0`（去边）、`border-2` 的 5 处功能性边框（§2.4 表）、`border-[1.5px]` 图表虚线、所有 `ring` / `outline` 焦点环、`border-transparent` 占位边框。
- 替换用脚本先按目录列出候选 → 人工分组（实线 / 透明占位 / 状态色 / 加载器 / 头像 / 虚线）→ 再替换；禁止全局 sed。

迁移顺序与影响面（目录分布见 §2.4）：
1. `components/ui`（34 个 `border` + 13 个方向边框）→ 覆盖 Button / Input / Select / Dropdown / Card / Accordion / Tabs / Toast 等所有原语；
2. `components/home`（11 + 6）与 `app/(zh)`、`app/(en)`（35 + 18）→ 营销页卡片 / 分隔线 / 代码块 / 表格容器；
3. `components/editor`（34 + 12）与 `components/other`（34 + 25）→ 编辑器面板 / 下拉 / 卡片 / 侧栏。

**P1 验收**：
- 在陶土软糖（1.25rem，若该预设 border-width 设 1px 则边框仍 1px）、粗野宣言（设 3px 后）、留白（默认 1px）、焰芯像素（设 3px 后）下，用 Playwright 逐元素对账：`border` 实线描边的 computed `border-*-width` 等于期望值（4 个主题 × 主要页面，0 mismatch；复用前轮 `verify-theme-all.mjs` 的「逐元素对账」写法）。
- 加载器圆环 / 头像白边 / 开关透明占位 / 图表 1.5px 虚线的 computed 宽度与改动前一致（固定值名单）。
- 视觉抽查：无裁切 / 溢出 / 排版跳动；浅色与深色都看；`prefers-reduced-motion` 无关。
- 估算：1–1.5 人日。

### 4.4 P2：预设标定与 AI 提示

候选（实测值 + 建议值，判断）：

| 预设 | 实测现状（radius / shadow offset,blur,opacity） | 建议 `border-width` | 依据（Style Atlas 对照） |
|---|---|---|---|
| `neo-brutalism` 粗野宣言 | `0px` / `4px 4px 0px 1` | **3px** | Atlas `brutal` 站内 3px（详情写 4px，漂移见 V7）；3px 与 4px 硬阴影同量级，不压垮 48px 按钮 |
| `pixel-hellfire` 焰芯像素 | `0px` / `0px 2px 4px 0.4` | **3px**（可验收调 4px） | Atlas `pixel` 4px；本预设阴影带 4px 模糊，取 3px 更平衡 |
| `bubblegum` 泡泡糖 | `0.4rem` / `3px 3px 0px 1.0` | **2px** | Atlas `memphis`/`bauhaus` 2px；硬阴影 + 2px 描边 |
| `retro-arcade` 街机复古 | `0.25rem` / `2px 2px 4px 0.15` | **2px**（候选） | 偏硬的小圆角 + 2px 阴影，2px 描边与复古像素气质匹配；需视觉验收 |
| 其余 38 套 | 各自现状 | 不写（默认 1px） | Atlas 26/30 继承 1px；柔和风靠阴影 / 透明分层 |

同步做：
- `utils/ai/styles.ts` / `lib/ai/prompts.ts:36` 补 border-width 的生成提示（粗野 / 像素 / 波普：2–4px；极简 / 柔和：1px；不要全局加粗）。
- 可选：`utils/preset-rules.ts` 的规则断言加 `border-width` 维度（或先只在 `data/preset-rules.json` 的说明文案里写，不进断言，避免把 42 套都拉出来重测）。
- 重新生成 `public/r/themes/*.json` 与 `preset-index` 等派生产物（看 `package.json` 的 `generate-theme-registry`、`gen:preset-index`、`gen:catalog` 脚本；以实际脚本名为准，开工时先 `git status` 确认产物范围）。
- 如果导出 `--border-width` 需要给外部 Tailwind v4 用户一个即用 utility，在 `utils/theme-style-generator.ts` 的 `generateTailwindV4ThemeInline` 注释块或导出文档里附 `@utility border-theme { border-width: var(--border-width); }` 与 `border-[length:var(--border-width)]` 两种写法（`@utility` 不被 twMerge 识别的事实在 §2.3 已实测）。

**P2 验收**：
- 4 套预设的 registry JSON 出现对应 `border-width`；`npm run check:presets` / `check:rules`（如改规则）exit 0；
- 粗野宣言 / 焰芯像素首页与定价页截图（含 3px 描边 + 硬阴影 + 0 圆角同框）；陶土软糖仍为细线不被拖粗。

### 4.5 P3：导出对齐（顺带收口）

- `utils/theme-style-generator.ts:121-124` 的 `generateTailwindV4ThemeInline` 补 `--radius-xs`、`--radius-2xl..4xl`（与站点 `app/globals.css:50-57` 和 `utils/registry/v0.ts:126-132` 同公式），消除「站点有、导出缺」；`utils/registry/themes.ts` 的 `theme` 块若需带派生半径变量也一并核定（当前只在 CSS 生成里）。
- 在导出文档 / registry 说明里写清：Tailwind v4 没有 border-width 命名空间，消费方要用 `border-[length:var(--border-width)]` 或自定义 `@utility`；`border-[var(--border-width)]` 会被当 color（实测）。
- 估算 0.25 人日。

---

## 5. 执行台账（随做随记，不事后补写）

> 本节只记已经真实发生的事。2026-12-26 02:40–03:05 只做只读核实与落盘，**没有触发 P0–P3 的任何代码改动**；03:22 起按用户指示续写 P0–P3 的实施记录。
> **行号说明**：§1–§4 的 `file:line` 是 v1 落盘时的快照行号；P0–P3 给若干文件新增了行（如 `config/theme.ts`、`types/theme.ts`、`utils/theme-style-generator.ts`、`components/editor/theme-control-panel.tsx`），现行行号以符号名 / grep 为准；P0–P3 之后的状态以 §5 第二段与 §6.5 为准。

### 2026-12-26 02:40–03:05（Asia/Shanghai）· 只读核实 + 成文

- 读：`config/theme.ts`、`types/theme.ts`、`utils/theme-value-guard.ts`、`utils/token-kinds.mjs`、`utils/theme-apply-core.mjs`、`components/theme-script.tsx`、`utils/apply-theme.ts`、`utils/theme-style-generator.ts`、`utils/registry/themes.ts`、`utils/registry/v0.ts`、`utils/export/token-view.ts`、`utils/dtcg-export.ts`、`components/editor/theme-control-panel.tsx`、`lib/theme-service.ts`、`utils/preset-rules.ts`、`data/theme-presets.json`（经 node 脚本）。
- 全仓 grep `border-width|borderWidth`（`*.ts/tsx/mjs/css/json`）：**0 命中**。
- `node` 统计：42 套预设；样式键去重列表无 border-width；硬边候选 4 套（neo-brutalism / pixel-hellfire / bubblegum / mono），实测值见 §1 V8、§4.4。
- `node` 字符串 token 全量统计（259 个 `.tsx`，排除 `components/examples`）：`border` 148、方向 76、`border-2` 9、`border-0` 5、`border-[1.5px]` 1，120 个文件涉及；分目录分布见 §2.4。**修正了上一轮 102/78 的窄口径估算**（V2）。
- Playwright 抓取 `https://weepwood.github.io/style-atlas/`：30 个详情按钮逐个打开，提取 CSS Token 块与边框相关说明；解析样式表 `data-atlas-theme` 规则得到 30 套主题的 `--atlas-border-width / panel-radius / control-radius / line`；截图 2 张复制到 `docs/assets/style-atlas-home-20261226.png`、`docs/assets/style-atlas-neo-tokens-20261226.png`。
- Tailwind 探针：`node .tmp/twtest/run.mjs`（tailwindcss 4.3.5 + `@tailwindcss/postcss`，输入 `.tmp/twtest/in.css`），实际输出见 §2.3；`tailwind-merge` 探针结果见 §2.3。
- 本轮未改任何产品代码；新增文件仅：本报告 + `docs/assets/style-atlas-home-20261226.png` + `docs/assets/style-atlas-neo-tokens-20261226.png`。
- 落盘自检（`node .tmp/check-report-refs.cjs`）：报告内 **45 条**去重 `file:line` 引用全部可在活仓库解析、行号落在文件范围内（0 bad）；**33 条**关键词抽检（关键令牌 / 组件行内容）0 mismatch。
- 开工记录：P0 / P1 / P2 / P3 **均未开始**。

### 2026-12-26 03:22–03:35（Asia/Shanghai）· P0–P3 实施（用户指示：从 P0 起依次全部修订完）

> 以下按执行顺序追加；未回改上面已经核实过的条目。

**P0 令牌全链路（零外观变化阶段）**
- `config/theme.ts`：`COMMON_STYLES` 增 `border-width`；`defaultLightThemeStyles` / `defaultDarkThemeStyles` 增 `"border-width": "1px"`。
- `types/theme.ts`：`themeStylePropsSchema` 增可选 `"border-width": z.string().optional()`（旧主题缺键由默认值合并兜底）。
- `utils/theme-value-guard.ts`：`LENGTH_KEYS` 增 `border-width`，并拒绝负值；`utils/token-kinds.mjs`：`NON_COLOR_TOKEN` 增 `border-width`。
- `utils/theme-style-generator.ts`：CSS 变量区输出 `--border-width`（公共令牌只取 light、只在 `:root` 写一次）；`utils/registry/themes.ts` 的 `cssVars.theme`、`utils/registry/v0.ts` 的变量块、`utils/export/token-view.ts` 的 `SCALAR_TOKEN_KEYS` 同步；`utils/dtcg-export.ts` 把 `border-width` 导出为顶层 `dimension`（非 strict 字符串，strict `{value, unit}`）。
- `components/editor/theme-control-panel.tsx`：「其他」Tab 增「边框」区 + `SliderWithInput`（min 0 / max 4 / step 0.25 / unit px / label 粗细）。
- 新增 `tests/border-width-token.test.ts`（5 项契约测试）。
- 验证：`npx tsc --noEmit` exit 0；`npx eslint`（P0 改动文件）exit 0；`node --import tsx --test`（相关既有 11 个测试文件 + 新测试）62 项全部通过。
- **执行中的一次失败**：首次实现遗漏了 `themeToDtcg` 顶层汇总（原函数只拼 radius / fontFamily），新增测试立即失败；补上 `...(merged["border-width"] ? { "border-width": ... } : {})` 后重新通过（不掩盖）。

**P1 Tailwind 写法 + 组件迁移**
- `app/globals.css` 的 `:root` 增 `--border-width-strong: max(2px, var(--border-width));`（强调档为站点语义扩展，位于 `--radius-cta` 之后）。
- 迁移范围 app + components（排除 `components/examples`）字符串字面量中的类 token：`border` **144 处**、方向边框 `border-t/b/l/r/x/y` **76 处**改为 `border-[length:var(--border-width)]` / `border-<side>-[length:var(--border-width)]`；另补 **11 处带变体前缀**的边框 token（`drawer.tsx` 4、`sidebar.tsx` 3、`table.tsx` 1、`input-otp.tsx` 1、`navigation-menu.tsx` 1、`toggle-group.tsx` 1）改为同款任意值写法。
- 分类结果：3 处定价强调卡 `border-2` → `border-[length:var(--border-width-strong)]`（zh pricing ×2、en pricing ×1）；拖放上传区 `border-2` → `border-[length:var(--border-width)]`；保留 **5 处固定 `border-2`**（头像白边 1、开关透明占位 2、loader 动画环 2）、`border-0` 5 处、图表 `border-[1.5px]` 1 处；`border-transparent` 占位（Badge 基类 / ControlSection / Revola 弹窗 / Switch 轨道）保留原固定写法（4 处 `border`）。
- **执行中的两次失败（如实追加）**：
  1. 首次脚本误把 `components/editor/colors-tab-content.tsx:45` 的 token-key 映射 `"sidebar-border": "border"` 改成了工具类 → `tsc` 报 TS2322；改回 `"border"` 后通过。
  2. 第一版只替换空白分隔的 token：（a）误改了 `card.tsx` 的任意变体选择器 `[.border-b]:pb-6` / `[.border-t]:pt-6`（变成非法嵌套选择器，CardHeader pb-6 失效，实测 padding-bottom 从 24px 变 0）；（b）漏了带变体前缀的 `[&_tr]:border-b`、`data-[…]:border-b` 等（thead 仍被 1px 固定宽度覆盖）。修复：`card.tsx` 两个变体选择器还原为原样；给 3 个调用处（zh pricing 两处、`components/home/audit-proof.tsx` 一处）显式补 `pb-6`；11 个带变体前缀的宽度 token 补迁；重新核对 CardHeader padding-bottom = 24px、thead 行 computed 宽度 = 主题值（默认 1px / 粗野 3px）。
- 验证：`npx tsc --noEmit` exit 0、eslint 改动文件 exit 0、`git diff --check` exit 0；Playwright（重启后 3100，隔离临时库）对 默认 / 陶土软糖 / 粗野宣言 / 焰芯像素 / 泡泡糖云 / 街机旧梦 6 个主题 × `/` `/pricing` `/editor/theme` 共 **17 次页面审计 0 mismatch**，console/page errors 0；方向边框独立对账（默认 & 粗野 × `/` `/cli` `/editor/theme`，tokens 5/10/10 + 5/10/10 = 30 个）**0 mismatch**；编辑器「其他 → 边框 → 粗细」实测存在 input#input-粗细，值随主题为 1 / 3 / 3 / 2 / 2。
- 一次 dev 环境假阳性：dev server 未重启时 `/editor/theme` 出现 React hydration warning（SSR HTML 还是旧类名）；重启后 0 console error，确认为编译缓存陈旧而非代码缺陷。

**P2 预设标定 + AI 提示 + 产物再生成**
- `data/theme-presets.json`：`neo-brutalism` 3px、`pixel-hellfire` 3px、`bubblegum` 2px、`retro-arcade` 2px（light 与 dark 都写入）；其余 38 套缺省不写（回退 1px）。diff 仅 9 行插入 / 1 行尾逗号调整。
- `lib/ai/prompts.ts`：Radius Commitment 段增 border-width 风格建议；Design Coherence 的 brutalist / soft 例子补 3px–4px / 1px。`utils/ai/styles.ts`：bauhaus、brutalist、comic、pop-art、pixel-art 五条 prompt 补对应 border-width。
- 产物再生成：`npm run generate-theme-registry` exit 0（`public/r/registry.json` 改动 +126 行：每主题 `cssVars.theme` 增加 `border-width`；per-theme JSON 在 `.gitignore:59` 中被忽略）；`npm run gen:live-preview` exit 0（`public/live-preview.js` 的 COMMON_KEYS / DEFAULT_LIGHT / DEFAULT_DARK 增加 border-width）；`npm run gen:scenes`（P1 后 `check:scenes` 曾失败：`data/scene-blocks.generated.json` 与场景源码不一致 → 重新生成后通过，diff 3 行）。
- 门禁：`npm run check:presets` exit 0（阻断 0；提示 1 条既有 C1 tracking-normal）、`npm run check:rules` exit 0、`npm run check:parity` exit 0、`npm run check:scenes` exit 0。
- 未做可选项：`utils/preset-rules.ts` 的规则断言未新增 border-width 维度（报告 §4.4 标为可选；本轮只落预设值 + AI prompt，避免引入新的断言 schema 影响 42 套既有断言）。

**P3 导出对齐 + 读我文档**
- `utils/theme-style-generator.ts` 的 `generateTailwindV4ThemeInline` 补 `--radius-xs` 与 `--radius-2xl/-3xl/-4xl`（与 `app/globals.css` 和 v0 同公式）；在 `@theme inline` 之后追加 `@utility border-theme { border-width: var(--border-width); }` 及说明注释（Tailwind v4 无 `--border-width-*` 命名空间）。
- `utils/registry/v0.ts` 补 `--radius-xs: calc(var(--radius) - 6px);`。
- `README.md` 新增「主题令牌：边框粗细（Tailwind v4 消费方）」一节：预设取值、导出面、`border-[length:var(--border-width)]` / 方向边框 / `border-[length:var(--border-width-strong)]` 用法、`border-[var(--border-width)]` 会被当 color 的坑、tailwind-merge 行为、`@utility border-theme`、站点语义扩展的归属。
- 契约测试 `tests/border-width-token.test.ts` 补 P3 断言（`--radius-xs/-2xl/-3xl/-4xl`、`@utility border-theme`、v0 的 `--radius-xs`、`:root` 只写一次 `--border-width`）。

**收口验证（最终状态，2026-12-26 03:34）**
- `npx tsc --noEmit` exit 0；`npx eslint`（全部本轮改动文件 + 101 个使用新工具类的 tsx 等）exit 0；`git diff --check` exit 0。
- `npm test`：**1012 pass / 0 fail**（node:test，18.6s）；`npm run check:scenes` exit 0。
- Playwright 最终复验：17 次页面审计 0 mismatch；方向边框 6 组 30 个 token 0 mismatch；console errors 0。
- 视觉证据：`.tmp/bw-neo-pricing.png`（粗野宣言定价页：3px 描边 + 45° 硬阴影 + 0 圆角同框），`.tmp/bw-*.png` 各主题首页截图；编辑器「其他 → 边框 → 粗细」滑杆/输入框存在且值随主题。
- 遗留：`components/examples/*` 的边框宽度未迁移（沿用之前「示例预览组件除外」的口径，不在 148/76 统计内）；`--border-width-strong` 是站点 `globals.css` 的派生变量，不在主题必需导出中（README 已写明外部项目可按需定义）；未运行完整 `npm run verify`（其中 a11y 浏览器矩阵等重型门禁不在本轮范围），已运行的 tsc / eslint / 全量单测 / 主题与预设相关 check 均为绿。

---

## 6. 收口汇总与下一轮入口

### 6.1 本次落盘内容

- `docs/reports/Ztheme-借鉴-style-atlas-边框宽度与风格反哺报告-20261226.md`（本文）
- `docs/assets/style-atlas-home-20261226.png`（Style Atlas 首页截图）
- `docs/assets/style-atlas-neo-tokens-20261226.png`（新粗野主义详情抽屉 CSS Token 截图）

### 6.2 核实结论一句话

**Style Atlas 证明边框宽度是风格身份的一部分，但它采用「每风格一个基础值、默认 1px、仅硬边风格 2–4px」的粒度；ztheme 目前完全没有这个维度（全链路 0 命中，组件里 148 + 76 + 9 + 5 + 1 个 border 类 token），且 Tailwind v4.3.5 下 `.border` 不读 `--border-width`，必须用 `border-[length:var(--border-width)]` / `border-(length:--border-width)` 并在 8+ 处白名单 / 导出器里同步接入。** 建议按 P0 → P1 → P2 → P3 推进；P0 完成前不改任何组件外观，P1 完成后才能看到粗野 / 像素 / 泡泡糖 / 街机复古的风格差异。

### 6.3 下一轮开工前先确认的三件事（判断）

1. `border-width` 的主令牌是否就用 **单值**（本文推荐，对齐 Atlas）？如果坚持两档显式值（`--border-width` + `--border-width-strong` 都进 `COMMON_STYLES` 由预设显式设置），P0 的文件面不变，只是默认值多一项、编辑器多一个控件。
2. P1 里 `border-2` 的 9 处分类是否同意 §2.4 的「5 固定 / 3 strong / 1 候选跟随」？特别是 `components/editor/ai/drag-and-drop-image-uploader.tsx:31`。
3. P2 的四套候选值（3 / 3 / 2 / 2 px）是否按 §4.4 先落一版看效果，还是只做 `neo-brutalism` 一套试点。

### 6.4 已知风险与未决项

- **透明度占位边框**（`border-transparent` / `border-background`）不在本次统计的 9 处 `border-2` 里但散落在普通 `border` 中；P1 迁移前必须按 §4.3 的分类脚本人工复核，否则粗野主题下会挪动布局或出现意外粗线。
- **第三方 / 外部 registry 消费方**：导出 `--border-width` 不会自动改变别人项目里的 `border`（Tailwind v4 无命名空间，§2.3）；需要随组件分发写法说明，这是 P3 的文档义务。
- **旧主题兼容**：靠默认值合并与 schema optional 保证缺省 1px；若某天把 `border-width` 改成必填，需要先跑一遍历史数据回填（本轮不做）。
- **Style Atlas 的值不是规范**：详情块与站内 chrome 已实测有漂移（V7），P2 的数值是本地判断，最终以视觉验收为准。
- **未做的实证**：P0/P1 的浏览器实测尚未发生（本轮只做了 Tailwind 编译与 twMerge 探针、Style Atlas 抓取与代码统计）；开工时补真实 exit code 与截图。

### 6.5 追加（2026-12-26 03:35）：P0–P3 已全部落地

- 用户确认「从 P0 开始依次全部修订完」后，按 §4 推荐方案（单值 `--border-width` + 派生 `--border-width-strong`、§2.4 的 border-2 分类、§4.4 的 3/3/2/2 px 预设值）依次完成 P0 → P1 → P2 → P3。详细命令、失败与修复见 §5 的第二段台账。
- 最终结果：42 套预设中 4 套带边框宽度（粗野宣言 3px、焰芯像素 3px、泡泡糖云 2px、街机旧梦 2px），其余缺省 1px；站点 app + components 的实线边框（含方向、变体前缀）已全部改为读 `--border-width`，3 处定价强调卡读 `--border-width-strong`；`components/examples` 未迁移；`border-width` 已进入 CSS、registry、v0、DTCG、token-view、编辑面板与 AI 提示。
- 最终验证：tsc / eslint / diff-check 0；`npm test` 1012 pass；`check:presets`、`check:rules`、`check:parity`、`check:scenes` exit 0；Playwright 17 次页面审计 + 30 个方向边框 token 对账 0 mismatch、0 console error。
- §6.3 的三问已按推荐默认值落定：① 单值主令牌；② border-2 按 §2.4（5 固定 / 3 strong / 1 跟随）；③ 四套都落 3/3/2/2 px。§6.4「未做的实证」已由 §5 的最终验证补齐；其余风险（外部消费方需改类名、旧主题回退 1px、Atlas 数值非规范）保持有效。

### 6.6 追加（2026-12-26 11:04）：`--radius-cta` 胶囊阈值收紧为 `--radius ≥ 1.25rem`

- **触发**：用户选「橘光」（tangerine，`--radius: 0.75rem`）后指出首屏按钮不该是胶囊。根因：v1 的 `--radius-cta` 把 `--radius > 0.5rem` 都映射成 9999px（当时对齐的是 `radiusTiers()` 的 control=lg 档），0.625rem / 0.75rem / 1rem 这些中等圆角主题被误判为「超圆」。
- **修订**（`app/globals.css` 的 `:root --radius-cta`，注释同步）：阈值改为 **`--radius ≥ 1.25rem`（20px）** 才取胶囊；低于 1.25rem 直接取 `var(--radius)`（圆角矩形）。理由：默认按钮高 36px，`rounded-md = --radius - 2px`；只有 `--radius ≥ 1.25rem` 时常规按钮圆角 ≥ 18px = 半高、本身就是胶囊，48/56px 的大 CTA 同步钳成胶囊才与控件一致；0.625rem→10px、0.75rem→12px、1rem→16px 的圆角矩形才是这些主题原本的比例。公式：`max(var(--radius), min(9999px, calc((var(--radius) - 1.25rem) * 999999 + 9999px)))`（恰为 1.25rem 时也命中胶囊）。
- **浏览器实测**（Playwright，`http://127.0.0.1:3100`，`.tmp/verify-cta-threshold.mjs`）：默认 0.625rem → 10px；橘光 0.75rem → 12px；柔彩波普 1rem → 16px；陶土软糖 1.25rem → 9999px；晴空 1.3rem → 9999px；紫雾生花 1.4rem → 9999px；柔彩浮梦 1.5rem → 9999px（首屏按钮与顶栏切换钮一致，console error 0；截图 `.tmp/tangerine-buttons.png`）。
- **影响**：仅 CSS 变量阈值变化，`--radius-cta` 的消费方（首页/各营销 CTA、顶栏切换钮、Tab、开关、滑块等原本为胶囊的控件）自动跟随；默认主题与低/中圆角主题的按钮恢复圆角矩形，1.25rem+ 的四个超圆主题保持胶囊。

### 6.7 追加（2026-12-26 11:15）：内置 AI 风格库补齐 border-width 约束（20/20）

- **核实**：内置 AI 风格库 `AI_STYLES` 共 20 套；此前只有 5 套硬边风格（bauhaus 2px、brutalist / comic / pop-art / pixel-art 3px）的 prompt 显式写了 border-width，其余 15 套未写（模型只能自由发挥或留空走默认 1px）。内置 42 套预设侧则是 4 套非默认值 + 其余缺省 1px。
- **修订**：`utils/ai/styles.ts` 为剩余 15 套补上显式 `border-width`（均为 1px：minimal / editorial / japanese-fresh / scandinavian / wabi-sabi / flat / glassmorphism / neumorphism / swiss / apple / cyberpunk / ghibli / terminal / vaporwave / art-deco），5 套硬边保持 2–3px；实际分布：15 套 1px、bauhaus 2px、brutalist / comic / pop-art / pixel-art 3px。`tests/ai-style-catalog.test.ts` 新增断言：20 套全部含 border-width（解析正则支持中英文写法）、范围 0–4px、硬边风格 ≥2px、非硬边严格 1px。`lib/ai/prompts.ts` 继续保留通用 border-width 风格指导。
- **AI 评测指纹**：改过 `lib/ai/prompts.ts`（属于 AI 评测指纹覆盖文件）后 `npm run check:ai-eval` 报基线 `1ab4a51d7853` ≠ 当前 `4796c36b3008`（用例 6/6 通过，失败 0）。按门禁规定走了一次临时提交 → `--approve` 写基线 → amend → `reset --soft` 恢复工作区（HEAD 仍为 `3d058e93`，未留下临时提交），`data/ai-eval-baseline.json` 更新为 `approvedAt: 2026-12-26`、`fingerprint: 4796c36b3008…`；`npm run check:ai-eval` 现 exit 0。**提交提醒：`data/ai-eval-baseline.json` 与 `lib/ai/prompts.ts` 必须放进同一个提交。**
- **验证**：全量 `npm test` 1013 pass / 0 fail；`check:ai-eval` exit 0；`npx tsc --noEmit` exit 0；`npx eslint utils/ai/styles.ts lib/ai/prompts.ts tests/ai-style-catalog.test.ts` exit 0。

### 6.8 追加（2026-12-26 11:20）：未收口清单（用户问「还有哪些没有修订完」时盘点）

- **本次补做的**：`npm run verify` 在 `check:catalog` 处红灯（`data/catalog-summary.json` 的 verifiedAt 与 lib/ai/prompts.ts 哈希过期）→ 跑 `npm run gen:catalog` 重新生成（verifiedAt 2026-12-26、prompts 哈希更新），`check:catalog` 现通过。
- **`npm run verify` 现状**：一路通过 tsc / lint / test(1013) / check:text / i18n / presets / verified / error-contract / surface / scenes / parity / aesthetics（5 条既有告警）/ rules / ai-eval / catalog / licenses / provenance / lifecycle / entitlements / ai-endpoints / cli-version / fonts，**停在 `check:cjk-font`**：源码新增 5 个字形 `偿卖京尝隧` 不在子集内（来自既有业务文案：定价页补偿、nowpay 北京时间、注释等，非 border-width 改动），需 `python scripts/build-cjk-font.py` 重建（本机 Python 3.14.7 + fontTools 4.68 + brotli 可用）。
- **单独跑未到/之后的门**：`check:publish-readiness` 失败——`release/ztheme-20261225/宝塔生产部署指引.md` 被报「密钥不得进仓：私钥」；`check:verify-parity`、`check:eol` 通过；`check:a11y-smoke`（4/4）与 `check:a11y-themes`（42/42）在 `A11Y_BASE_URL=http://127.0.0.1:3100` 指向运行中的预览时通过；默认方式起不来是因原 `.pglite` 损坏且 Next 16 同目录只允许一个 dev server（预览在 3100 占用），不是 a11y 违规。`verify:full` / `verify:real-pg` 未跑。
- **边框范围内仍未覆盖（按「全部线框都跟随主题」的严格口径）**：
  1. `components/examples/*` **24 个文件 34 个固定边框 token**（`border` 22、`border-t` 4、`border-b` 4、`border-l` / `border-r` / `border-2` / `border-l-4` 各 1）→ 被编辑器主题预览面板、社区主题预览弹窗、首页预设选择器（DemoMail）与 proof-strip（SCENES）使用，粗野/泡泡糖主题下示例仍 1px（最明显的遗留）。
  2. `divide-x` / `divide-y` **5 处**（`app/(zh)/figma/page.tsx:162`、`app/(zh)/settings/components/theme-card-history-dialogs.tsx:84,161`、`components/audit/audit-view.tsx:433`、`components/editor/action-bar/components/mcp-dialog.tsx:262`）仍是默认 1px 分割线（`divide-*` 是独立宽度工具，原报告未纳入）。
  3. `components/audit/audit-view.tsx:336,376` 的 `border-l-2` 通过/失败状态条仍固定 2px（原报告只统计精确 `border-2`，方向 `border-l-2` 未计）。
- **设计上刻意保留**：5 处 `border-2`（头像白边、开关透明占位 2、loader 环 2）、`border-0` 5 处、图表 `border-[1.5px]` 1 处、4 处 `border-transparent` 占位普通 `border`；38/42 套预设不显式存 border-width（走默认 1px）；`--border-width-strong` 仅站点 `globals.css` 派生，不在主题导出内（README 已写明）。
- **可选项未做**：`utils/preset-rules.ts` 的规则断言无 border-width 维度（报告 §4.4 标可选）。

### 6.9 追加（2026-12-26 11:43）：剩余项全部收口（用户：「依次全部修订」）

- **examples 迁移**（`components/examples/*`，25 个文件）：37 处固定边框改为主题写法——22 处 `border` → `border-[length:var(--border-width)]`、方向边框 10 处、1 处 `border-2`（`marketing/pricing.tsx` 的热门套餐卡）→ `border-[length:var(--border-width-strong)]`、4 处带变体前缀（`focus-visible:border` ×2、`md:border-b`、`lg:border-l`）→ 同款任意值写法。仅保留 1 处固定 `border-l-4`（`typography/blog-post.tsx:89` 的 blockquote 装饰引用条）。
- **divide / 审计条**：5 处 `divide-x` / `divide-y` → `divide-[xy]-[length:var(--border-width)]`（`figma/page.tsx:162`、`theme-card-history-dialogs.tsx:84,161`、`audit-view.tsx:433`、`mcp-dialog.tsx:262`）；`audit-view.tsx:336,376` 的 `border-l-2` → `border-l-[length:var(--border-width-strong)]`。Tailwind 4.3.5 探针确认 `divide-*` 任意值生成 `border-*-width: calc(var(--border-width) * ...)`；重扫 app+components 已无残留的裸 `border` / 方向 / `divide-*` / `border-l-2`（除刻意保留项）。
- **CJK 字体子集重建**：`python scripts/build-cjk-font.py`（Python 3.14.7 / fontTools 4.68 / brotli）→ 1553 字形（补上 `偿卖京尝隧`），Ztheme Han 400=225KB / 700=230KB、Ztheme Han Serif 400=290KB / 700=299KB；`public/fonts/local/zh-{sans,serif}/{400,700}.woff2` 与 `data/cjk-glyph-coverage.json` 更新；`npm run check:cjk-font` exit 0。coverage 哈希变化使 `data/catalog-summary.json` 再次过期 → 重跑 `npm run gen:catalog`（verifiedAt 2026-12-26、coverage 与 prompts 哈希更新）。
- **发布文档**：`release/ztheme-20261225/宝塔生产部署指引.md:188-189` 的 PEM 头尾标记示例改为中文说明（`<支付宝开放平台导出的 PEM 私钥文本，整段压成一行，换行写成 \n>` / 公钥同理）；`npm run check:publish-readiness` exit 0。
- **产物**：`npm run gen:scenes` 重跑（`data/scene-blocks.generated.json` 17 行 diff；`components/examples/scenes.generated.ts` 无 diff）；`npm run check:scenes` exit 0。
- **全量门禁**：`A11Y_BASE_URL=http://127.0.0.1:3100 npm run verify` → **exit 0**（tsc、lint、test 1013、check:text、i18n、presets、verified、error-contract、surface、scenes、parity、aesthetics 5 条既有 WARN、rules、ai-eval、catalog、licenses、provenance、lifecycle、entitlements、ai-endpoints、cli-version、fonts、cjk-font、publish-readiness、verify-parity、eol、a11y-smoke 4 passed、a11y-themes 42 passed）。不带 `A11Y_BASE_URL` 时 a11y 门仍会因原 `.pglite` 损坏 / 3100 预览占用而同目录起不了第二个 dev server，属环境问题。
- **浏览器复验**（重启后 3100，隔离临时库）：主审计 6 主题 × 3 页面 17 次 0 mismatch（editor 加入 examples 后 base=179）；方向边框审计 6 组 0 mismatch；examples 六个预览场景（cards / dashboard / application / marketing / mail / typography）在粗野宣言 3px 下 tokens 191 / 169 / 127 / 131 / 128 / 113 共 859 项 0 mismatch；`/themes/modern-minimal/audit` 审计条 2px、divide-y 1px（末项 0）；`/themes/neo-brutalism/audit` 审计条 3px、divide-y 3px；`/figma` divide-x 3px；editor 六场景复跑 console errors 0。截图 `.tmp/editor-neo-examples.png`（粗野宣言编辑器预览：卡片、表单、头像、分割线全部 3px）。
- **仍属刻意保留**：`typography/blog-post.tsx` 的 `border-l-4` 引用条；5 处固定 `border-2`（头像白边、开关透明占位 2、loader 环 2）；`border-0` 5 处；图表 `border-[1.5px]`；4 处 `border-transparent` 占位；可选 `utils/preset-rules.ts` border-width 断言未加；`--border-width-strong` 仅站点派生变量。

### 6.10 追加（2026-12-26 12:45）：邮件预览框与部署文档源补漏

- **邮件预览框**：`data/scenes.json:88` 的 mail 场景 `frameClassName` 仍是固定 `rounded-lg border`（上一轮只扫 `.tsx/.ts` 漏掉了 data JSON）→ 改为 `border-[length:var(--border-width)]`，重跑 `npm run gen:scenes`（`components/examples/scenes.generated.ts` 同步）；Playwright 实测 `/editor/theme?p=mail` 外框：默认主题 1px、粗野宣言 3px（圆角 10px / 0px 同步跟随），console error 0，截图 `.tmp/editor-neo-mail.png`。
- **部署文档源**：`docs/deploy/宝塔生产部署指引.md:188-189` 的 PEM 头尾标记示例改为中文说明，与上次改的（被 `.gitignore:88` 忽略的）release 副本同步；避免下次 `make-release` 复制源文档时 `check:publish-readiness` 再现「私钥」告警；`check:publish-readiness` exit 0。
- **按用户要求刻意保留不改**：`inspector-class-item.tsx:87` 的 `border-1` 色块、`typography/blog-post.tsx` 的 `border-l-4` 引用条、5 处固定 `border-2`、`border-0`×5、图表 `border-[1.5px]`、4 处 `border-transparent` 占位、各处 `border-none`/`border-b-0`；可选 `utils/preset-rules.ts` border-width 断言未加；`--border-width-strong` 仍仅站点派生；`ring-*`/`outline-*` 不跟随。
- **验证**：`A11Y_BASE_URL=http://127.0.0.1:3100 npm run verify` exit 0（单测 1013、a11y-smoke 4、a11y-themes 42 全过）；`check:scenes` / `check:publish-readiness` / `check:catalog` / `check:text` exit 0。

---

## 7. 修订记录

| 版本 | 日期 | 变更 |
|---|---|---|
| v1 | 2026-12-26 | 初版落盘：Style Atlas 30 套实测 + ztheme 全链路核实 + Tailwind 4.3.5 编译 / twMerge 探针 + 148/76/9/5/1 组件统计 + P0–P3 批次计划 |
| v1.1 | 2026-12-26 03:35 | 追加 §5 实施台账、§6.5 收口：P0–P3 全部落地（令牌全链路、组件迁移含 11 个变体前缀 token、4 套预设标定、AI 提示、registry/live-preview/scenes 再生成、Tailwind v4 导出对齐与 README 文档）；记录两次实施失败与修复 |
| v1.2 | 2026-12-26 11:04 | 追加 §6.6：`--radius-cta` 胶囊阈值从 `> 0.5rem` 收紧为 `≥ 1.25rem`（橘光 0.75rem 回归 12px 圆角矩形，默认 10px、柔彩波普 16px，四个 ≥1.25rem 主题仍为 9999px 胶囊） |
| v1.3 | 2026-12-26 11:15 | 追加 §6.7：AI 风格库 20/20 套 prompt 显式写入 border-width（15 套 1px + bauhaus 2px + 4 套硬边 3px）；补充断言；AI 评测基线重新批准（fingerprint 4796c36b3008）；全量单测 1013 pass、check:ai-eval exit 0 |
| v1.4 | 2026-12-26 11:20 | 追加 §6.8 未收口清单：重生成 catalog-summary（修复 check:catalog）；verify 停在 check:cjk-font（缺 5 字形）；publish-readiness 因 release 文档「私钥」红灯；a11y 指向预览时通过；examples 24 文件 34 个固定边框、divide 5 处、audit 2 处 border-l-2 属未覆盖面 |
| v1.5 | 2026-12-26 11:43 | 追加 §6.9：剩余项全部收口——examples 25 文件 37 处迁移（仅留 border-l-4 装饰条）、divide 5 处、审计条 2 处、CJK 字体重建（1553 字形）、发布文档 PEM 示例改写、catalog 再生成；`A11Y_BASE_URL=… npm run verify` exit 0；6 场景 859 项 + 17 次页面审计 0 mismatch |
| v1.6 | 2026-12-26 12:45 | 追加 §6.10：补漏 `data/scenes.json` mail 预览框（改 border-width 并重生成 scenes）与 `docs/deploy` 源文档 PEM 示例；刻意保留项按用户要求不改；verify exit 0 |
