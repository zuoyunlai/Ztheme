# Ztheme 无障碍（WCAG）检查补全设计

- 状态：草案（待评审）
- 日期：2026-12-04
- 范围：`G:\tweakcn`（ztheme）仓库；不含 DSH 插件仓 `dsh-zhuoer-theme`
- 决策：契约与徽章口径采用「分档 + 台账」

## 1. 背景

仓库当前只有 WCAG 的**颜色对比度**一项检查，且实现质量不低：单一实现（`utils/contrast-check.ts`）、阈值单一真源（`data/preset-checks.json`）、解析不了的配色进 `unknown` 而不是静默放行。缺口在覆盖面：

1. 只查 5 组配对，`muted` / `accent` / `destructive` / `sidebar-*` 全在契约外。
2. `check:presets` 的对比度档（C3）只告警不阻断，所以 `verify` 不会因对比度不达标而红——门是开的。
3. 无 `axe-core` / `jsx-a11y` / Playwright，键盘可达、焦点可见、ARIA、语义、动效、缩放重排全部未查。
4. 只算不透明纯色，真实叠层、半透明、`color-mix()` 一律 `unknown`。
5. 徽章「已验证」只覆盖对比度 + 规则 + CJK，容易读成「无障碍已验证」。

## 2. 实测基线（2026-12-04，本机实跑）

对 `public/r/themes/*.json` 的 42 套 × 亮暗 84 个令牌集，用 `utils/contrast-check.ts` 复算：

| 契约宽度 | 全过主题数 | 失败集数分布 |
|---|---|---|
| 核心 5 组（现状） | 37 / 42 | `primary/primary-foreground`=5、`secondary/secondary-foreground`=1 |
| + 6 组文本（11 组合计） | 2 / 42 | `destructive-foreground/destructive`=46、`muted-foreground/muted`=35、`sidebar-primary-foreground/sidebar-primary`=34、`sidebar-accent`=12、`accent`=11 |
| + 5 组非文本（16 组合计） | 0 / 42 | 另加 `input/background`=79、`border/background`=78、`ring/background`=15、`primary/background`=13、`destructive/background`=10 |

结论：**契约宽度与存量主题存在直接冲突**。全量进 verified 会让 42 套全部掉徽章，且非文本项里 `border` / `input` 的 1.2:1 发丝线是 shadcn 体系的设计选择，不属于 1.4.11 要管的「识别控件所必需的边界」。因此分档，并且——按 2026-12-04 的修订——**直接修主题**，台账只留逃生口。

修主题的模拟结果（只读脚本，未落盘）：**144 处令牌改动、40 套主题，改完 42/42 全过 11 组契约，残留 0**；其中 L 位移 > 0.15 的只有 13 处（见 §6）。

## 3. 目标与非目标

### 目标

- 对比度契约从 5 组扩到 11 组（text 9 + control 2），并把 4 组非文本以 advisory 形式纳入。
- 改完 40 套预设，使 **42/42 全过 11 组契约**，台账默认空；契约不再是「写了不执行」的摆设。
- 引入静态 a11y lint 与真实浏览器 axe 审计，覆盖键盘、焦点、ARIA、语义、动效、缩放重排。
- 所有检查都**可复跑、有基线、能区分「通过 / 失败 / 无法判定 / 已接受偏离」**。
- 徽章文案不再把「只查了对比度」说成「无障碍已验证」。

### 非目标

- 不做 WCAG AAA。
- 不做「本站符合 WCAG 2.2 AA」的合规声明；只声明「检查了什么、结果如何」。
- 不做配色自动修复的新算法（现有 `utils/ai/contrast-repair.ts` 改为双向推色即可；修不动的照实报）。
- 不改 DSH 插件仓 `dsh-zhuoer-theme` 的 `ensureReadableOn`。
- 不纳入 `scripts/ztheme-to-dsh.mjs` 的独立 `contrastHex`（导出链另议，见 §11）。

## 4. 架构：四层与数据流

```
                 data/preset-checks.json（唯一真源）
                  ├── tiers: text / control / nontext
                  ├── pairs[]         （verified 集：text + control）
                  └── advisoryPairs[] （非文本，或逻辑）
                              │
        ┌─────────────────────┼──────────────────────┐
        ▼                     ▼                      ▼
  utils/contrast-check    utils/theme-verified   audit / rules / CLI / API
  （三桶契约不变）          （+ 台账合成）          （byTier + advisory 明细）
        │
        ├── utils/contrast-nontext.ts（advisoryPairs 或逻辑）
        ├── scripts/check-presets.ts （门禁，分档计数）
        └── app/r/check/route.ts     （对外唯一判定入口）

  独立两条新链路：
  B  eslint-plugin-jsx-a11y  → 代码层规则
  C  Playwright + axe-core   → 真实浏览器审计（夹具页 + 真实页）
```

原则沿用现有约定：**判定只实现一次，阈值只在 `data/preset-checks.json` 出现一次，消费方不许自带数学。**

## 5. A 层：契约分档

### 5.1 数据结构

`data/preset-checks.json` 保持向后兼容：`boundary` 与 `pairs` 的 tuple 形状不变（`[fg, bg, min]`），新增 `version`、`tiers`、`pairTier`、`advisoryPairs`。

```json
{
  "version": 2,
  "boundary": 2.6,
  "tiers": {
    "text":    { "min": 4.5, "verified": true,  "note": "WCAG 1.4.3 小文本" },
    "control": { "min": 3.0, "verified": true,  "note": "WCAG 1.4.3 大文本 / 1.4.11 控件标签" },
    "nontext": { "min": 3.0, "verified": false, "note": "WCAG 1.4.11 控件可识别边界，只进 advisory" }
  },
  "pairs": [
    ["background", "foreground", 4.5],
    ["card", "card-foreground", 4.5],
    ["popover", "popover-foreground", 4.5],
    ["muted-foreground", "muted", 4.5],
    ["accent-foreground", "accent", 4.5],
    ["destructive-foreground", "destructive", 4.5],
    ["sidebar-foreground", "sidebar", 4.5],
    ["sidebar-primary-foreground", "sidebar-primary", 4.5],
    ["sidebar-accent-foreground", "sidebar-accent", 4.5],
    ["primary", "primary-foreground", 3],
    ["secondary", "secondary-foreground", 3]
  ],
  "pairTier": {
    "background/foreground": "text",
    "primary/primary-foreground": "control"
  },
  "advisoryPairs": [
    { "id": "input-boundary", "tier": "nontext",
      "any": [["input", "background", 3], ["border", "background", 3]] },
    { "id": "ring-focus", "tier": "nontext", "any": [["ring", "background", 3]] },
    { "id": "primary-surface", "tier": "nontext", "any": [["primary", "background", 3]] },
    { "id": "destructive-surface", "tier": "nontext", "any": [["destructive", "background", 3]] }
  ]
}
```

判定细则：

- `pairTier` 缺省按 `min >= 4.5 ? "text" : "control"` 推断，不强制逐条写。
- `advisoryPairs` 用 `any` **或逻辑**：任一子项达标即通过。理由是 1.4.11 判的是「控件能否被识别」，3:1 的填充与 3:1 的边框等价。这一步直接避免了把 79/84 的 1.2:1 发丝边全判死。
- 令牌缺失：`advisoryPairs` 的目标令牌在某一档**完全未声明**时判 `skip`（不算失败）；声明了但子项都判不了（半透明 / `color-mix()`）时判 `unknown`。
- `card` / `muted` 对 `background` 的 3:1 **刻意不进契约**：它们不是控件边界，强行 3:1 会让所有「卡片与背景几乎同色」的现代主题失效。

### 5.2 代码改动

| 文件 | 改动 |
|---|---|
| `data/preset-checks.json` | 如上；`version: 2` |
| `utils/preset-rules.ts` | 导出 `PAIR_TIER`、`ADVISORY_PAIRS`；`CONTRAST_TEXT_MIN` / `CONTRAST_UI_MIN` 改从 `tiers` 读 |
| `utils/contrast-check.ts` | `ContrastItem` 增 `tier`；`ContrastReport` 增 `byTier: Record<"text"\|"control", {fails,warns,unknown}>`；三桶字符串格式**不变**（CLI / `/r/check` 契约） |
| `utils/contrast-nontext.ts`（新增） | 只实现 `advisoryPairs` 的或逻辑，返回 `{ id, outcome, detail }[]`；不参与 verified |
| `scripts/check-presets.ts` | C3-a / C3-b 输出按 tier 分段；新增 C3-n（非文本 advisory）段；`C3-u` 保留 |
| `app/r/check/route.ts` | 响应**只增不改**：加 `byTier`、`advisory`；`fails` / `warns` / `unknown` 保持原义 |
| `app/api/v1/themes/*` | 422 判定继续用 `fails`（现为 11 组），台账不作用于公开 API（写入方一律视作新主题） |
| `hooks/themes/use-theme-mutations.ts` | 保存提示用 `byTier.text` 优先，避免按钮级问题噪音化 |
| `components/editor/contrast-checker.tsx` | 面板 11 组配对映射到新契约，文案标注「面板自查，不参与 verified」 |

### 5.3 兼容性红线

- `fails` / `warns` / `unknown` 的字符串格式与语义不变。
- `PRESET_CHECKS.pairs` 仍是 tuple 数组，`contrast-apca.ts` 与 `scripts/lib/apca.mjs` 不需要改。
- CLI 老版本仍能解析 `/r/check` 响应；新字段可忽略。

## 6. 契约落地：先改主题，台账只做逃生门

2026-12-04 修订：原设计把存量偏离写成 200 条台账，前提是「预设沿用上游、不可动」。该前提已推翻——42 套预设是本仓维护的，可以直接改。**台账从主路径降级为默认为空的逃生门。**

### 6.1 修法（已模拟复核 42/42）

144 处缺口按「配对底色的性质」分两种改法：

| 缺口 | 改谁 | 处数 | 理由 |
|---|---|---|---|
| `muted-foreground/muted` | 改字色，加深 | 35 | `muted` 是中性次级底，压暗它会连带改变整个次级面 |
| `destructive` / `accent` / `sidebar-primary` / `sidebar-accent` | 压深底色 | 103 | 这些是彩色面，「白字压彩底」是设计惯例；改字会变成黑字按钮 |
| `primary` / `secondary` | 改字色 | 6 | 沿用 2026-11-26 C3-a 的既有决策 |

模拟结果（只读脚本，未落盘）：**144 处改动、40 套主题，改完 42/42 全过 11 组契约，残留 0**。其中 L 位移 > 0.15（肉眼可辨）仅 **13 处**，最大的是 `twitter` 的 `accent` `#e3ecf6 → #282e36`（原本白字压浅蓝 2.46）与 `amber-minimal` 的 `sidebar-primary` `#f59e0b → #b26000`。这 13 处必须逐套看图确认，其余属于「深一格」级别。

### 6.2 落点与产物

- 改动写在 `utils/theme-presets.ts` 的 `RAW_PRESETS`（唯一源头），**不手改** `public/r/themes/*.json`。
- 改完跑 `npm run generate-theme-registry` 重新生成产物；`check:presets` 必须 0 条 C3-a、0 条 C3-b。
- `public/r/themes/*.json` 是已发布产物，CLI 用户会拉到新色值：CHANGELOG 需写明「40 套预设的前景色/彩色面已调整以满足 4.5 契约」。
- `docs/presets/contrast-baseline.md` 的 C3-b「刻意保留上游」结论作废，必须重写成「本仓自有基线」。

### 6.3 顺带修掉的算法缺陷

`utils/ai/contrast-repair.ts` 的 `pushForeground` 只朝一个方向推（底色暗就提亮前景），所以「白字压彩底」推不动——本次 144 处里它只能救 51 处。A 批一并改为：两个方向都试；彩色面允许压底色；目标从 `boundary + 0.01` 改为该配对的真实 `min`。

### 6.4 与上游解绑（2026-12-04 定，本次一并收口）

前提变更：本仓**以后独立维护，不再跟随上游**。因此：

- 预设色值由本仓定义，`contrast-baseline.md` 里所有「跟随上游 / 刻意保留上游」的表述全部作废，改写为自有基线 + 决策记录。
- `scripts/check-publish-readiness.mjs` 里有 2 处上游引用（发布门禁的域名/署名规则），改成自有口径；README 与文档里的「fork 自上游」表述同步更新。
- **许可不因解绑而消失**：本仓是 Apache-2.0，上游版权声明与 NOTICE（如有）继续保留；解绑的是维护关系，不是许可证。

### 6.5 台账（机制保留，默认空）

`data/a11y-deviations.json` 仍然建，但初始为空。语义：

1. 白名单：只有文件里点名的「主题 + 配对 + 模式」才被接受，未列出的一律算真失败。
2. 每条必须带 `reason` 与 `reviewBy`，过期即按失败计。
3. 只在「确实要保品牌色、又不能改字」时使用，不改变 `check:presets` 的原始计数。
4. 代码改动：`utils/theme-verified.ts` 的 `composeVerification` 增 `deviations` 入参，`contrast` 增 `accepted` / `expired`；`utils/theme-audit.ts` 同步；`tests/theme-verified.test.ts` 覆盖命中 / 过期 / 不在白名单三态。

## 7. B 层：静态 a11y lint

| 项 | 方案 |
|---|---|
| 依赖 | `eslint-plugin-jsx-a11y`（devDep） |
| 配置 | `eslint.config.mjs` 以 flat config 手动注册插件，只开 `recommended` 子集 |
| 渐进 | 第一批 `warn` → 清零 → 升 `error`；`pre-commit` 已跑 `npm run lint`，升级后自动生效 |
| 存量底数（粗查） | `onClick` 219 处 / `tabIndex` 5 处 / `<img>` 缺 alt 0 处 / `<html lang>` 已设；预计 20–60 条，需在开工时实测 |

兼容性风险：ESLint 10 生态里 `jsx-a11y` 的 peer 可能只到 9。**规避方式**：flat config 里手动 `plugins: { "jsx-a11y": jsxA11y }` + 显式列规则，不依赖插件声明的 peer 范围（规则本身与 ESLint 版本无关）。

**退路（已于 2026-12-04 触发）**：插件在 ESLint 10 下装不干净——6.10.2 的 peer 只到 `^9`，
用 `--legacy-peer-deps` 安装会重排整棵依赖树（added 88 / removed 37），`next build` 随即
`module-not-found` 失败（recharts → react-is）。已还原并 `npm ci` 复原。**B 层跳过、不手写
eslint 规则**，同类问题由 C 层兜：§8.3 第 4 项「可点非按钮」扫描覆盖
`no-static-element-interactions` / `click-events-have-key-events`，`alt-text` / `anchor-is-valid`
由 axe 的 `image-alt` / `link-name` 覆盖。重开条件：ESLint 升到插件支持的主版本，或插件发布
ESLint 10 支持；**不要**再用 `--legacy-peer-deps` 绕 peer。

## 8. C 层：真实浏览器审计

### 8.1 为什么需要夹具页

主题变量由客户端 `useEffect` 写入 `document.documentElement`（`components/theme-provider.tsx:37-46`，经 `utils/apply-theme.ts`）。直接对 `/themes/[id]` 跑 axe 必须等 hydration，结果随网络/时序抖动，不适合当基线。

**方案**：新增服务端渲染路由 `app/themes/[themeId]/a11y/page.tsx`：

- 服务端读取主题 `styles`，渲染 `<style>`：`:root { --background: …; }` 与 `.dark { … }` 两套变量，**不依赖客户端 JS**。
- 页面内是固定组件画廊：dashboard 卡片、表单（input/checkbox/radio/select）、按钮各 variant、表格、弹窗触发器、侧栏、图表占位、代码块。复用 `components/examples/*` 与 `components/ui/*`，不新写视觉。
- `robots: { index: false, follow: false }`；不进 sitemap。
- 复用已有 `/themes/[id]/audit` 的访问控制语义（公开主题可读、私有主题 404）。

### 8.2 两个套件

| 套件 | 矩阵 | 规则 | 目的 |
|---|---|---|---|
| `a11y:app` | 站点默认状态 × 8 条核心路由 × 2 模式 = 16 次 | axe 全量（`wcag2a/wcag2aa/wcag21aa/wcag22aa/best-practice`），裁掉 `region` | 站点自身的键盘、ARIA、语义、landmark |
| `a11y:themes` | 42 套 × 夹具页 × 2 模式 = 168 次 | 只跑 `color-contrast`、`target-size`，加自定义非文本对比 | 主题维度的真实渲染对比度（含叠层与半透明） |

「站点默认状态」= 应用启动时的 `defaultThemeState`（`config/theme.ts` 的 `defaultLightThemeStyles` / `defaultDarkThemeStyles`），**不是某个命名预设**——`defaultPresets` 里没有 `default` 这个 key，首套预设是 `modern-minimal`。`a11y:app` 不额外切主题，只切 light / dark。

`a11y:app` 路由清单（首版 8 条，主题示例用 `modern-minimal` 作代表）：`/`、`/themes/modern-minimal`、`/themes/modern-minimal/audit`、`/themes/modern-minimal/a11y`、`/editor/theme`、`/settings/themes`、`/pricing`、`/community`。

### 8.3 axe 不覆盖、必须手写的四项

1. **动效减弱**：`emulateMedia({ reducedMotion: "reduce" })` 后检查仍存在 `transition-duration > 0` 或 `animation-duration > 0` 的元素（豁免 `prefers-reduced-motion` 媒体查询内已归零的）。
2. **200% 缩放重排**：`viewport 640×512`（等效 1280@200%）下检测 `document.documentElement.scrollWidth > clientWidth`。
3. **焦点可见性**：Tab 遍历前 40 个可聚焦元素，逐个比对 `getComputedStyle` 的 `outline` / `box-shadow` 是否在聚焦后发生变化；`:focus-visible` 被 `outline: none` 覆盖即失败。
4. **可点非按钮**：扫描带 `onclick` 属性、但既无 `role` 也无 `tabindex` 且无键盘处理器的元素；同时覆盖 B 层退路场景。

### 8.4 结果与基线

- 输出 `reports/a11y/<scope>.json`（需在 `.gitignore` 增加 `reports/`）+ `data/a11y-baseline.json`（入库）：记录规则 id、影响级别、节点选择器、页面/主题/mode、首次发现时间。
- 基线比对：新增违规才算回归；存量违规按 `baseline` 记档，与 §6.5 台账同构（**有理由才能记，有 reviewBy**）。

### 8.5 稳定性与预算

- 等待策略：`document.fonts.ready` → 双 `requestAnimationFrame` → 无 `document.getAnimations().filter(a => a.playState === "running")`。
- 固定条件：`locale=zh-CN`、`timezoneId=Asia/Shanghai`、`colorScheme` 显式、`deviceScaleFactor=1`、禁用 view transition。
- 并发：`workers=2`（Windows 上再高容易抖）。
- **预算待实测回填**：设计阶段不承诺具体分钟数；C 批必须先跑一次全量记录真实耗时，再决定 `a11y:themes` 是否进 `verify`。
- 降级：`a11y:themes --only=changed` 只跑 git diff 命中的主题；全量单独 `npm run a11y:full`。

### 8.6 C1 实测结果（2026-12-04）

夹具页与套件落地后，42 套 × 亮暗跑出 **199 个违规节点**，全部是 `color-contrast`。逐层归因后修正：

| 发现 | 根因 | 处置 |
|---|---|---|
| 199 → 92 | `control` 档定在 3.0，但 axe 对 14px 按钮标签按 AA 小文本判 4.5 | control 档提到 4.5，取消 2.6–3.0 边界带 |
| 92 → 53 | 次级文字只查了 `muted` 面，实际还出现在 `background` / `card` / `popover` | 契约补三组配对 |
| 53 → 38 | `button` / `badge` 的 destructive 变体写死 `text-white`，忽略主题的 `destructive-foreground` | 改用 token（组件 bug，与主题数据无关） |
| 38 → 0 | `primary` 同时当按钮底与链接文字；暗色下两个方向相反 | 拆分强制目标：链接只动 `primary`、按钮只动 `primary-foreground`；暗色模式 `primary` 提亮 + 前景转深（与 shadcn 官方 dark 一致） |

最终：**42 套 × 亮暗 0 违规节点**，契约 15 组配对（全部 4.5）。预算实测 **1.5 分钟**（workers=2、dev server 已热）。

代价记录：暗色模式下 18 套主题的主按钮从「白字压彩底」变成「深字压亮底」；`primary` 在 30 套主题里被压深或提亮。这两项都是可感知的外观变化，不是纯技术调整。



### 8.7 依赖与运行器

`@playwright/test`、`@axe-core/playwright`（devDeps）。本机已有 `chromium-1248`，仍需 `npx playwright install chromium` 对齐版本。

Playwright **不进** `npm run test`（那是 `node --test`），单独 `npm run a11y` / `a11y:app` / `a11y:themes`；首版 `verify` 不含 a11y，是否加入由收口批次单独决定。

## 9. D 层：产品化接线

| 位置 | 改动 |
|---|---|
| `/themes/[id]/audit` | 新增「真机 a11y」段：按 WCAG 条款分组，列违规节点与截图链接；顶部给「已审计 / 未审计」状态 |
| `/r/themes/[id]/rules` | 增 `a11y: { audited: boolean, violations: [...], baseline: {...} }` |
| CLI `ztheme check` | 增 `--a11y`：调站点 `/r/check` 拿 byTier + advisory，并可选拉 `/r/themes/[id]/rules` 的 a11y 段 |
| 徽章文案 | 主徽章保留「已验证」，但副行/悬浮必须列全四条腿：对比度（text+control）、规则断言、CJK、真机 a11y（未审计 / 已审计）。禁止单独用「已验证」一个词 |
| 首页 `audit-proof` | 文案同步，禁止出现「符合无障碍标准」类表述（`docs/presets/contrast-baseline.md` §对外口径 已定过这条） |

## 10. 批次与验收

| 批次 | 内容 | 验收（可执行） |
|---|---|---|
| A1 | 契约分档 + `contrast-nontext` + 门禁分段输出 | `npm run check:presets` 输出 text/control/nontext 三段计数；42 套失败数与 §2 基线一致 |
| A2 | 修主题：`RAW_PRESETS` 144 处改动 + 重新生成 registry + 修 `pushForeground` 双向推色 | `npm run check:presets` 的 C3-a / C3-b 均为 0；`42/42` 过 11 组；`check:provenance` 绿且证据已补记；13 处大位移逐套留截图或色值记录；CHANGELOG 已写 |
| A3 | 台账（空）+ `verifyTheme` 合成 + 审计页明细列 | 单测覆盖：命中/过期/不在白名单三态；空台账下 42/42 仍成立 |
| A4 | `/r/check` 与 API v1 跟随 | 老响应字段不变；新增字段有测试 |
| A5 | 与上游解绑：重写 `contrast-baseline.md`、在 README 注明独立维护；**不动**来源声明与 fork 合规检查（那是 Apache-2.0 §4(d) 的义务，不是维护口径） | 全仓 grep 无「跟随上游 / 刻意保留上游」表述；`check-publish-readiness` 仍绿 |
| B | jsx-a11y warn → 清零 → error | `npm run lint` 零 error；`pre-commit` 生效 |
| C1 | 夹具页 + `a11y:themes`（只 color-contrast + target-size） | 连跑 3 次结果逐字节一致；记录真实耗时并回填 §8.5 |
| C2 | `a11y:app` + 四项手写检查 + 基线 | 能列出真实违规清单；基线可 diff |
| D | 审计页 / rules / CLI / 徽章 | 页面可见、CLI `--a11y` 可跑 |
| 收口 | 决定 axe 是否进 `verify` | 单独一次拍板，不与实现混批 |

每批单独提交，提交信息写明：契约版本变化、主题色值变更清单、预算实测值。

## 11. 风险与未决

> 本仓已定「独立维护、不再跟随上游」，因此「与上游分叉」不再是风险，而是前提（配套动作见 §6.4）。剩余风险：

1. **已发布产物变更**：`public/r/themes/*.json` 是公开分发物，CLI 用户拉到的主题色值会变。必须有 CHANGELOG 与（如果 CLI 有版本号语义）一次版本说明，否则属于静默改用户资产。
2. **provenance 门禁的证据链（2026-12-04 新增的并发约束）**：`check:provenance` 已进 `verify`，它拿 42 套的色值去对 `data/upstream-palettes.json` 语料逐值命中。改色后原本精确命中的值会掉出命中，许可台账的证据变弱——按该脚本口径「未命中 ≠ 原创」，所以 A2 必须补记「仍属派生、只是明度被调整」，并确认 `check:licenses` 不翻红。
3. **13 处大位移需人眼过**：`twitter` 的 accent 从浅蓝翻成深蓝、`amber-minimal` 的 sidebar-primary 从橙变棕橙，这类改动公式上正确、观感上可能不接受——A2 必须先看图再合并。
4. **预算未知**：168 次审计的真实耗时必须在 C1 实测，不能拿估计值当验收标准。
5. **夹具页的真实性**：`components/examples/*` 若依赖 store 或数据，需先脱敏成纯展示版；这会影响「审计结果是否代表真实页面」。
6. **jsx-a11y × ESLint 10**：peer 范围可能不兼容，退路见 §7。
7. **导出链未纳入**：`scripts/ztheme-to-dsh.mjs` 自带 `contrastHex` 与 `--aa-shift`，与本契约是两条链路。注意它会在导出时**再改一次**品牌色，可能与本次压深后的预设叠加；导出链要不要跟随，单独评估。
8. **本仓无 CI workflow**：门禁全靠 `.githooks/pre-commit`（lint）与 `pre-push`（`verify:full`）。Playwright 若进 verify，等于把推送时间拉长，必须用 C1 的实测耗时来定；MSYS 下还要注意 `npx` 与路径解析。

## 12. 明确不做

- 不把 `card/background`、`muted/background` 纳入 3:1 契约。
- 不为过门禁去动结构性设计（卡片与背景同色、发丝边）——那属于设计体系选择，改了会伤观感。
- 不在本轮引入视觉回归、截图对比、Lighthouse 分数。
- 不给 `unknown` 类配色兜底成「通过」——现在不是，以后也不是。
