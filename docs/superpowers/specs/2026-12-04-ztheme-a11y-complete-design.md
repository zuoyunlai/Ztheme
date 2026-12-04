# Ztheme 无障碍（WCAG）检查补全设计

- 状态：草案（待评审）
- 日期：2026-12-04
- 范围：`G:\tweakcn`（ztheme）仓库；不含 DSH 插件仓 `dsh-zhuoer-theme`
- 决策：契约与徽章口径采用「分档 + 台账」

## 1. 背景

仓库当前只有 WCAG 的**颜色对比度**一项检查，且实现质量不低：单一实现（`utils/contrast-check.ts`）、阈值单一真源（`data/preset-checks.json`）、解析不了的配色进 `unknown` 而不是静默放行。缺口在覆盖面：

1. 只查 5 组配对，`muted` / `accent` / `destructive` / `sidebar-*` 全在契约外。
2. `check:presets` 的对比度档（C3）只告警不阻断，`verify` 永远 exit 0。
3. 无 `axe-core` / `jsx-a11y` / Playwright，键盘可达、焦点可见、ARIA、语义、动效、缩放重排全部未查。
4. 只算不透明纯色，真实叠层、半透明、`color-mix()` 一律 `unknown`。
5. 徽章「已验证」只覆盖对比度 + 规则 + CJK，容易读成「无障碍已验证」。

## 2. 实测基线（2026-12-04，本机实跑）

对 `public/r/themes/*.json` 的 42 套 × 亮暗 84 个令牌集，用 `utils/contrast-check.ts` 复算：

| 契约宽度 | 全过主题数 | 失败集数分布 |
|---|---|---|
| 核心 5 组（现状） | 37 / 42 | `primary/primary-foreground`=5、`secondary/secondary-foreground`=1 |
| + 6 组文本（10 组合计） | 2 / 42 | `destructive-foreground/destructive`=46、`muted-foreground/muted`=35、`sidebar-primary-foreground/sidebar-primary`=34、`sidebar-accent`=12、`accent`=11 |
| + 5 组非文本（15 组合计） | 0 / 42 | 另加 `input/background`=79、`border/background`=78、`ring/background`=15、`primary/background`=13、`destructive/background`=10 |

结论：**契约宽度与存量主题存在直接冲突**。全量进 verified 会让 42 套全部掉徽章，且非文本项里 `border` / `input` 的 1.2:1 发丝线是 shadcn 体系的设计选择，不属于 1.4.11 要管的「识别控件所必需的边界」。因此必须分档，并把存量偏离记成可审计的台账，而不是静默放行或一律判死。

## 3. 目标与非目标

### 目标

- 对比度契约从 5 组扩到 11 组（text 9 + control 2），并把 4 组非文本以 advisory 形式纳入。
- 引入静态 a11y lint 与真实浏览器 axe 审计，覆盖键盘、焦点、ARIA、语义、动效、缩放重排。
- 所有检查都**可复跑、有基线、能区分「通过 / 失败 / 无法判定 / 已接受偏离」**。
- 徽章文案不再把「只查了对比度」说成「无障碍已验证」。

### 非目标

- 不做 WCAG AAA。
- 不做「本站符合 WCAG 2.2 AA」的合规声明；只声明「检查了什么、结果如何」。
- 不做配色自动修复的新算法（现有 `utils/ai/contrast-repair.ts` 跟随新契约即可；修不动的照实报）。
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

## 6. 台账：存量偏离怎么记

### 6.1 文件

`data/a11y-deviations.json`

```json
{
  "$comment": "存量主题的已接受偏离（白名单）。未列在此处的失败一律算真失败；新主题不在名单内即零豁免。",
  "contractVersion": 2,
  "themes": {
    "modern-minimal": {
      "since": "2026-12-04",
      "reviewBy": "2027-06-01",
      "items": [
        { "pair": "border/background", "mode": "light", "measured": 1.24,
          "reason": "沿用上游发丝边；控件边界由填充承担，不构成 1.4.11 违规" }
      ]
    }
  }
}
```

### 6.2 规则

1. **逐条带 `reason`，无理由不收**（与 `audit_retire` 同一原则：没有理由的记档等于永久静音真问题）。
2. **必须有 `reviewBy`**；过期条目在 `verifyTheme` 里按失败计，强制重评。
3. **台账是白名单，不是日期豁免**：只有文件里明确列出的「主题 + 配对 + 模式」才被接受；任何未列出的失败都算真失败。新主题天然零豁免，不需要额外判断注册时间。
4. 台账**只作用于 verified 合成**，不改变 `check:presets` 的原始计数——门禁仍如实报「实测失败 N 条」，另给一行「其中 M 条已记档」。
5. 台账粒度是「主题 → 配对 → 模式」；同一配对的 light / dark 分别记，不能一条顶两条。
6. 台账是趋势数据：每次改动须在提交信息里写明新增/移除哪条、为什么。

### 6.3 代码改动

| 文件 | 改动 |
|---|---|
| `data/a11y-deviations.json`（新增） | 初始录入按 §2 实测结果生成，逐条写理由与 `reviewBy` |
| `utils/theme-verified.ts` | `composeVerification` 增 `deviations` 入参；`contrast` 增 `accepted` / `expired`；`ok` 判定：`fails 全部在 accepted 内且未过期` |
| `utils/theme-audit.ts` | `AuditReport.contrast` 增 `accepted` / `expired`；`failing` 需区分「真失败」与「台账过期」 |
| `app/themes/[themeId]/audit/page.tsx` | 明细表增「台账」列：已记档的失败显示为灰色 + 理由悬浮 |
| `tests/theme-verified.test.ts` | 增：台账命中 → ok；过期 → 不 ok；不在白名单 → 不 ok |

## 7. B 层：静态 a11y lint

| 项 | 方案 |
|---|---|
| 依赖 | `eslint-plugin-jsx-a11y`（devDep） |
| 配置 | `eslint.config.mjs` 以 flat config 手动注册插件，只开 `recommended` 子集 |
| 渐进 | 第一批 `warn` → 清零 → 升 `error`；`pre-commit` 已跑 `npm run lint`，升级后自动生效 |
| 存量底数（粗查） | `onClick` 219 处 / `tabIndex` 5 处 / `<img>` 缺 alt 0 处 / `<html lang>` 已设；预计 20–60 条，需在开工时实测 |

兼容性风险：ESLint 10 生态里 `jsx-a11y` 的 peer 可能只到 9。**规避方式**：flat config 里手动 `plugins: { "jsx-a11y": jsxA11y }` + 显式列规则，不依赖插件声明的 peer 范围（规则本身与 ESLint 版本无关）。

**退路**：若插件在 ESLint 10 下仍报 API 不兼容，B 层直接跳过，**不手写 eslint 规则**（维护成本高于收益）。同类问题由 C 层兜：§8.3 第 4 项「可点非按钮」扫描覆盖 `no-static-element-interactions` / `click-events-have-key-events` 的主场景，`alt-text` / `anchor-is-valid` 由 axe 的 `image-alt` / `link-name` 覆盖。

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
- 基线比对：新增违规才算回归；存量违规按 `baseline` 记档，与 §6 台账同构（**有理由才能记，有 reviewBy**）。

### 8.5 稳定性与预算

- 等待策略：`document.fonts.ready` → 双 `requestAnimationFrame` → 无 `document.getAnimations().filter(a => a.playState === "running")`。
- 固定条件：`locale=zh-CN`、`timezoneId=Asia/Shanghai`、`colorScheme` 显式、`deviceScaleFactor=1`、禁用 view transition。
- 并发：`workers=2`（Windows 上再高容易抖）。
- **预算待实测回填**：设计阶段不承诺具体分钟数；C 批必须先跑一次全量记录真实耗时，再决定 `a11y:themes` 是否进 `verify`。
- 降级：`a11y:themes --only=changed` 只跑 git diff 命中的主题；全量单独 `npm run a11y:full`。

### 8.6 依赖与运行器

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
| A2 | 台账 + `verifyTheme` 合成 + 审计页明细列 | 单测覆盖：命中/过期/不在白名单三态；`/themes/[id]/audit` 能显示「已记档」 |
| A3 | `/r/check` 与 API v1 跟随 | 老响应字段不变；新增字段有测试 |
| B | jsx-a11y warn → 清零 → error | `npm run lint` 零 error；`pre-commit` 生效 |
| C1 | 夹具页 + `a11y:themes`（只 color-contrast + target-size） | 连跑 3 次结果逐字节一致；记录真实耗时并回填 §8.5 |
| C2 | `a11y:app` + 四项手写检查 + 基线 | 能列出真实违规清单；基线可 diff |
| D | 审计页 / rules / CLI / 徽章 | 页面可见、CLI `--a11y` 可跑 |
| 收口 | 决定 axe 是否进 `verify` | 单独一次拍板，不与实现混批 |

每批单独提交，提交信息写明：契约版本变化、台账增删、预算实测值。

## 11. 风险与未决

1. **预算未知**：168 次审计的真实耗时必须在 C1 实测，不能拿估计值当验收标准。
2. **夹具页的真实性**：`components/examples/*` 若依赖 store 或数据，需先脱敏成纯展示版；这会影响「审计结果是否代表真实页面」。
3. **jsx-a11y × ESLint 10**：peer 范围可能不兼容，退路见 §7。
4. **台账腐化**：40 套主题的台账是债务。缓解手段是 `reviewBy` 强制重评 + 新主题零豁免；但如果长期不重评，台账会变成永久静音——复审时过期条目必须当真失败处理，而不是延长日期。
5. **上游冲突**：`destructive` 白字压红是 shadcn 默认，改它等于与本仓「跟随上游」的既有决策冲突（见 `docs/presets/contrast-baseline.md` §决策）。台账里要写明是「接受上游」还是「待改」。
6. **导出链未纳入**：`scripts/ztheme-to-dsh.mjs` 自带 `contrastHex` 与 `--aa-shift`，与本契约是两条链路。是否合并成一个判定，留到导出链单独评估。
7. **本仓无 CI workflow**：门禁全靠 `.githooks/pre-commit`（lint）与 `pre-push`（`verify:full`）。Playwright 若进 verify，等于把推送时间拉长，必须用 C1 的实测耗时来定；MSYS 下还要注意 `npx` 与路径解析。

## 12. 明确不做

- 不把 `card/background`、`muted/background` 纳入 3:1 契约。
- 不为了过门禁去改 6 套已知偏差的按钮配色（保留 `docs/presets/contrast-baseline.md` 的 C3-b 决策）。
- 不在本轮引入视觉回归、截图对比、Lighthouse 分数。
- 不给 `unknown` 类配色兜底成「通过」——现在不是，以后也不是。
