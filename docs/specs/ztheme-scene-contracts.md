# 场景契约规格（Scene Contracts）

2026-11-29。范围：`data/scenes.json` 单一真源、静态契约检查、`/r/scenes` 公开端点、
预览清单一致性、AGENTS.md / llms.txt 注入。分发（`registry:block`）单列 M3，不进 MVP 验收。

> 前置事实：`components/examples/*` 已有 7 个场景（cards / custom / dashboard / application /
> marketing / mail / typography），全部由语义 token 驱动，几乎没有硬编码色；但它们只是
> 「给人看的预览」，没有任何机器可读的声明，也没有门禁防止回归。
> 场景契约不是新组件库，也不是新判定算法，而是给这批示例补一份**可执行的自检清单**。

---

## 1. 目标与非目标

### 1.1 目标

1. 每个场景声明「它验证主题的哪些面」：必须出现的 token、必须覆盖的组件、禁止的写法。
2. 把声明变成 CI 门禁，防止示例被改回硬编码色 / 丢失关键 token 覆盖。
3. 同一份声明通过 HTTP 暴露给 agent，让 AI 生成同类页面时有可读的约束。
4. 清单只有一处，预览 tabs、门禁、端点、AGENTS.md 全部从它派生，杜绝四处漂移。

### 1.2 非目标

- 不做浏览器渲染校验（截图比对、真实计算样式）。静态可判是硬边界，见 §2。
- 不改 `verified` 判定。主题审计（`utils/theme-verified.ts`）只审 token，场景契约只审示例，
  两者互不替代。
- 不新增组件库，不改 `components/examples` 的视觉设计。
- MVP 不改预览面板的布局结构（只加清单一致性门禁）。
- 不做 registry 分发（M3，见 §9）。

---

## 2. 术语与边界

| 术语 | 含义 |
|---|---|
| 场景（scene） | 一个可预览的示例入口，例如 `marketing` |
| 契约（contract） | 对该场景的静态声明：必须出现什么、禁止出现什么 |
| 静态可判 | 只读源码文本，不启动浏览器、不解析 AST、不引第三方依赖 |

**必须写清的边界**：静态检查只能证明「正确的写法出现过」，不能证明「渲染结果正确」。
因此对外文案统一叫「契约自检」，不得写成「页面验收通过」或「UI 已验证」。运行期校验
（真实计算样式、对比度取样）留给后续独立立项。

---

## 3. 单一真源：`data/scenes.json`

放在 `data/` 下，与 `preset-checks.json`、`preset-rules.json` 同级，同样带 `$comment`。

```json
{
  "$comment": "场景契约唯一真源：check:scenes 门禁、/r/scenes 端点、AGENTS.md 注入、预览清单一致性都读它。改这里等于改全部。",
  "version": 1,
  "scenes": [
    {
      "id": "marketing",
      "label": "营销",
      "entry": "components/examples/marketing/index.tsx",
      "include": ["components/examples/marketing/**/*.tsx"],
      "intent": "验证主题在大面积留白、标题层级与 CTA 上的表现",
      "tokens": ["background", "foreground", "primary", "muted-foreground", "border"],
      "components": ["Button"],
      "states": ["hover", "focus-visible"],
      "cjkMin": 40,
      "weight": 5,
      "visibility": "public"
    }
  ]
}
```

字段约束：

| 字段 | 必填 | 约束 |
|---|---|---|
| `id` | 是 | `^[a-z][a-z0-9-]*$`，全局唯一，用作 URL 与 tabs value |
| `label` | 是 | 非空，界面显示文案 |
| `entry` | 是 | 仓库相对路径，必须存在且被 `include` 匹配 |
| `include` | 是 | 非空 glob 数组，只允许 `.tsx` / `.ts` |
| `intent` | 是 | 一句话说明该场景验证什么 |
| `tokens` | 是 | 语义 token 名（不带 `--`），至少 1 个 |
| `components` | 否 | 必须 import 的组件名，默认空 |
| `states` | 否 | 必须出现的交互前缀，默认空（只告警） |
| `cjkMin` | 否 | 中文最少字符数，默认 0（不要求） |
| `weight` | 否 | 1–5，用于展示排序，默认 3 |
| `visibility` | 否 | `public` / `internal`，默认 `public`；`internal` 不进 `/r/scenes` |

新增场景必须同时满足：文件存在、`id` 进 `SCENES` 生成物、预览面板有对应加载器（§6）。
未知字段只告警，不报错（向前兼容）。

MVP 的 6 个场景（cards / dashboard / application / marketing / mail / typography）按现状填写；
`colors`（调色板）与 `custom`（运行时 iframe 预览，没有可静态判定的示例源码）都不是场景，不进清单。

---

## 4. 契约条目

分级：**error** 阻断 `--strict`；**warn** 只打印。所有条目对 `include` 匹配到的文件生效。

| 编号 | 条目 | 级别 | 判据 |
|---|---|---|---|
| S1 | `no-hardcoded-color` | error | 不得出现 `#rgb/#rrggbb/#rrggbbaa`、`rgb(`、`hsl(`、`oklch(`、`color-mix(` |
| S2 | `no-arbitrary-color` | error | 不得出现 `bg-[` / `text-[` / `border-[` / `ring-[` / `fill-[` / `stroke-[` 且括号内含颜色字面量 |
| S3 | `token-usage` | error | `tokens[]` 每一项至少命中一次（语义类或 `var(--token)`） |
| S4 | `component-coverage` | error | `components[]` 每一项都能在 import 中找到 |
| S5 | `cjk-coverage` | error（`cjkMin>0` 时） | 文件内 CJK 字符总数 ≥ `cjkMin` |
| S6 | `state-coverage` | warn | `states[]` 每一项作为前缀至少出现一次 |
| S7 | `heading-order` | warn | `entry` 内 `<h1` 最多 1 个；出现 `<h3` 前必须已有 `<h2` |
| S8 | `entry-reachable` | error | `entry` 存在；`include` 至少匹配 1 个文件 |

### 4.1 匹配细节（实现时必须照此）

- **token 匹配**：统一正则
  `(?<![\w-])(?:[a-z]+-)?TOKEN(?![\w-])|--TOKEN(?![\w-])`。
  前边界排除 `\w-`，避免从单词中间开始匹配；前缀只允许字母（`bg-` / `text-` / `border-`），
  不允许再带连字符。这样：
  - `bg-primary`、`--primary` 都能命中 `primary`；
  - `primary-foreground` 不命中 `primary`（后边界拒绝连字符）；
  - `text-muted-foreground` 不命中 `foreground`（前缀不能是 `muted-`）；
  - `muted-foreground` 不命中 `muted`。
- **颜色字面量**：`#[0-9a-fA-F]{3,8}\b`、`\brgba?\(`、`\bhsla?\(`、`\boklch\(`、`\bcolor-mix\(`。
  允许 `currentColor`、`var(--...)`、`transparent`、`inherit`。
- **CJK**：`[\u4e00-\u9fa5]`，按字符计数，不做分词。
- **import 匹配**：`import { A, B } from` 与 `import A from` 都算；只看 `include` 内文件。
- **heading**：只扫 `entry` 文件，按源码出现顺序，避免跨文件误报。
- 注释不豁免。示例里没有注释中的色值；若未来出现，先加配置再豁免，不在 MVP 里做特例。

### 4.2 失败输出契约

```
场景 marketing：2 个错误
  × S3 缺少 token 覆盖：border
  × S1 components/examples/marketing/hero.tsx:24 硬编码颜色 #ff0000
  ! S6 缺少交互状态：focus-visible
7 个场景，6 通过，1 失败（2 error / 1 warn）
```

`--json` 输出 `{ scenes: [{ id, ok, errors: [...], warnings: [...] }], summary }`，供 CI 与
agent 消费。路径一律仓库相对，行号从 1 开始。

---

## 5. 门禁与生成物

### 5.1 `scripts/scenes-check.ts`

- 运行方式：`npm run check:scenes` → `tsx scripts/scenes-check.ts --strict`。
- 与 `check-presets.ts` 同一风格：纯 Node + tsx，不引 glob/AST/第三方依赖；glob 自己实现
  （支持 `**` 与 `*`）。
- 校验顺序：先 schema（§3），再 S8，再 S1–S7。schema 不合法直接退出 2，不假装检查。
- 退出码：`0` 无 error；`1` 有 error；`2` 配置/文件系统错误。

### 5.2 `scripts/gen-scenes.ts`

生成 `components/examples/scenes.generated.ts`：

```ts
/* AUTO-GENERATED from data/scenes.json — 不要手改，改 data/scenes.json 后跑 npm run gen:scenes */
export const SCENES = [
  { id: "cards", label: "卡片", weight: 4 },
  // …
] as const;

export type SceneId = (typeof SCENES)[number]["id"];
```

- 只生成元数据，**不生成 React import**（懒加载无法静态生成）。
- `--check` 模式比对磁盘内容，不一致退出 1；与 `--strict` 一起进 `verify`。
- 文件头必须写明「自动生成」，避免被手改。

### 5.3 `package.json`

```json
{
  "check:scenes": "tsx scripts/scenes-check.ts --strict && tsx scripts/gen-scenes.ts --check",
  "gen:scenes": "tsx scripts/gen-scenes.ts"
}
```

并把 `check:scenes` 追加进现有 `verify` 链路（与 `check:presets` 并列，顺序不敏感）。

---

## 6. 预览清单一致性（不改布局）

MVP **不**把 tabs 改成数据驱动，只消除漂移：

- `theme-preview-panel.tsx` 现有加载器映射加类型约束：

```ts
const SCENE_LOADERS: Record<SceneId, LazyExoticComponent<ComponentType>> = {
  cards: lazy(() => import("@/components/examples/cards")),
  // 少一个 id 或写错 id，tsc 直接报错
};
const NON_SCENE_TABS = ["colors", "custom"] as const; // 调色板与 iframe 预览不是场景
```

- `tests/scenes.test.ts` 断言：tabs 中出现且不属于 `NON_SCENE_TABS` 的 value 集合，
  必须与 `SCENES` 的 id 集合完全相等。新增场景忘了加加载器 → 测试失败；加了加载器没进
  清单 → 测试失败。

这样既拿到单一真源，又不改动现有响应式布局（哪些 tab 平铺、哪些进下拉）。

---

## 7. 公开端点

| 路径 | 说明 |
|---|---|
| `GET /r/scenes` | 场景清单 + 每项契约摘要；`visibility=internal` 不返回 |
| `GET /r/scenes/<id>` | 单个场景契约；未知 id → 404 |

响应示例（`/r/scenes/marketing`）：

```json
{
  "id": "marketing",
  "label": "营销",
  "intent": "验证主题在大面积留白、标题层级与 CTA 上的表现",
  "tokens": ["background", "foreground", "primary", "muted-foreground", "border"],
  "components": ["Button"],
  "states": ["hover", "focus-visible"],
  "cjkMin": 40,
  "entry": "components/examples/marketing/index.tsx",
  "preview": "<BASE>/editor/theme?p=marketing",
  "contracts": ["S1 no-hardcoded-color", "S2 no-arbitrary-color", "S3 token-usage", "S4 component-coverage", "S5 cjk-coverage"],
  "note": "静态自检：只证明正确写法出现过，不证明渲染结果"
}
```

- 不返回源码，避免体积与许可歧义。
- `cache-control: public, max-age=3600`。
- 不加入 `sitemap.ts`。
- 实现：`utils/scenes.ts` 负责读取、校验、生成摘要（供路由与脚本共用），路由只做响应与缓存头。

---

## 8. AI 契约注入

### 8.1 `llms.txt`

在「怎么用」列表追加一条：

```
- 场景契约（每个场景必须出现的 token 与禁止的硬编码色）：<BASE>/r/scenes
```

### 8.2 `ztheme init` 的 AGENTS.md 块

在现有「可判定断言」小节之后追加：

```
### 场景契约

本项目的页面应遵守场景自检（禁止硬编码颜色、必须使用语义 token）：
    <BASE>/r/scenes
新增页面时先选一个最接近的场景（marketing / dashboard / mail…），按它的 tokens 清单落色。
```

实现要求：`/r/scenes` 请求失败时**跳过该小节**，不阻断 `init`（兼容旧站点）。CLI 仍是零
算法原则：只取清单，不在本地判定。需同步更新 `tests/cli.test.ts` 的假站点，增加
`/r/scenes` 路由与断言。

---

## 9. 分发（M3）

目标：`npx shadcn add <BASE>/r/scenes/marketing` 直接得到一个套好主题的页面块。

前置条件（缺一不可）：

1. 从 `entry` 递归收集 import 图，只收 `components/examples/**` 与 `components/ui/**`，
   生成 `files[]`（`path` / `content` / `type`）与 `dependencies`。
2. 处理 `@/` 别名的可移植性：用户在 shadcn 项目里已有 `@/components/ui/*`，示例里的
   `@/components/examples/*` 需要按 `target` 落盘，不能覆盖用户已有组件。
3. 分发产物必须自带 `cssVars`，否则页面出来是裸色。
4. 在空 shadcn 项目里真实联调一次，再决定是否公开。

实现（2026-11-30）：仅 `marketing` 标记 `distribution:"registry:block"`。`utils/scene-registry.ts` 从 entry 收集示例闭包，UI 转为 `registryDependencies`，示例落到 `components/ztheme/marketing/*`；`scripts/gen-scenes.ts` 生成 `data/scene-blocks.generated.json` 并由 `--check` 防漂移。路由保留 M2 摘要字段，同时返回标准 `registry:block` 与默认主题 `css/cssVars`。

实机验收：在空 Next.js 项目执行 `shadcn init` 与 `npx shadcn add http://localhost:3001/r/scenes/marketing`，成功安装 19 个文件，`tsc --noEmit` 和 `next build` 均通过。

风险：依赖图与源码漂移、体积、版本兼容。其他场景必须各自完成空项目联调后才能开放分发，避免把「契约」做成半个包管理器。

---

## 10. 验收

### 10.1 命令

```bash
npm run verify
```

（`verify` 已包含 `check:scenes`；全绿才算完成。）

### 10.2 用例

| # | 操作 | 期望 |
|---|---|---|
| 1 | 现有 7 个场景跑 `check:scenes` | 全部通过 |
| 2 | 往 `marketing/hero.tsx` 插入 `bg-[#ff0000]` | S2 报错，退出 1 |
| 3 | 删除 `hero.tsx` 里唯一的 `bg-primary` | S3 报「缺少 token 覆盖：primary」 |
| 4 | 删掉一个场景的 `include` 匹配文件 | S8 报错 |
| 5 | 手改 `scenes.generated.ts` | `gen:scenes --check` 退出 1 |
| 6 | 给 `SCENES` 加一个 id 但不加加载器 | `tsc` 失败 |
| 7 | `GET /r/scenes` | 200，6 条，不含 `internal` |
| 8 | `GET /r/scenes/marketing` | 200，含 tokens / contracts / preview |
| 9 | `GET /r/scenes/nope` | 404 |
| 10 | 假站点有 `/r/scenes` 时跑 `ztheme init` | AGENTS.md 含「场景契约」小节 |
| 11 | 假站点无 `/r/scenes` 时跑 `ztheme init` | 正常完成，不写该小节 |
| 12 | `GET /r/scenes/marketing` | 200，含 M2 摘要与标准 `registry:block`、files、cssVars |
| 13 | `GET /r/scenes/cards` | 200，仍只返回契约摘要，不伪装成已联调的分发包 |
| 14 | 空 shadcn 项目安装 marketing | 文件落入 `components/ztheme/marketing`，类型检查与构建通过 |

### 10.3 自动化测试

- `tests/scenes.test.ts`：schema 校验、S1–S8 逐条夹具、token 词边界（`primary` 不命中
  `primary-foreground`）、tabs 与清单一致性。
- `tests/cli.test.ts`：现有 init 用例扩展两条（有新端点 / 无新端点）。
- 不新增浏览器测试。

---

## 11. 风险与反方

| 风险 | 处置 |
|---|---|
| 静态检查制造「已验证」假象 | 对外统一叫「契约自检」；响应与文档写明不证明渲染结果 |
| 规则太严挡住贡献者 | 只有 S1/S2 与配置项是 error；S6/S7 默认 warn；新场景有模板 |
| token 词边界误判 | 统一 `(?<![\w-])…(?![\w-])`，并用单测锁住 `primary` / `primary-foreground` / `muted` 三个易混点 |
| 清单与代码漂移 | 生成物 + `--check` + tsc 穷尽 + tabs 一致性测试，四道锁 |
| 分发把项目拖成包管理器 | M3 前置条件写死，未联调不公开 |
| 与审计页职责混淆 | 审计页只审主题 token；场景契约只审示例源码；二者共用 `PRESET_CHECKS` 但不互相调用 |

---

## 12. 落地顺序

1. **M1 契约与门禁**：`data/scenes.json`、`utils/scenes.ts`、`scripts/scenes-check.ts`、
   `scripts/gen-scenes.ts`、`check:scenes` 进 `verify`、单测。
2. **M2 对外与注入**：`/r/scenes`、`/r/scenes/<id>`、`llms.txt` 一条、CLI AGENTS.md 小节
   与 `tests/cli.test.ts` 扩展。
3. **M3 分发（已完成 marketing）**：import 图收集 + `registry:block` + 空项目安装与构建联调；其他场景仍需单独验收。

M1 合并前 `npm run verify` 必须全绿；M2 完成后 `/r/scenes` 才对外出现在 `llms.txt`。
