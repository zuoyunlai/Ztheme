# 新增一套预设：怎么写

> 面向第一次往 Ztheme 加预设的人。按顺序做，不要跳。

## 1. 先决定它解决什么问题

一套预设要有**一句话定位**，否则后面所有选择都会飘。写在 `label` 与 `rules.intent` 里，例如：

- 「干净的中性底 + 单一蓝主色，信息密度优先」→ `modern-minimal`
- 「高对比深色底 + 亮色强调，字重偏重」→ `bold-tech`

如果写不出这句话，这套预设多半只是别人的配色改了两度，先别加。

## 2. 令牌：亮暗必须成对

预设定义在 `utils/theme-presets.ts` 的 `defaultPresets` 里。规则只有一条硬要求：
**颜色令牌在 `styles.light` 与 `styles.dark` 都要有**。

字体、字距、圆角这类「通用令牌」可以只在一侧声明（另一侧从 `:root` 继承），
`check:presets` 会把它记成告警而不是错误。

常用键（语义别搞混）：

| 键 | 用在哪 |
|---|---|
| `background` / `foreground` | 页面底与正文 |
| `card` / `card-foreground` | 卡片 |
| `popover` / `popover-foreground` | 浮层 |
| `primary` / `primary-foreground` | 主强调（**只有这一个强调位**） |
| `secondary` / `muted` / `accent` | 次级面与悬停 |
| `border` / `input` / `ring` | 分隔线、输入框、聚焦环 |
| `radius` | 全局圆角 |
| `font-sans` / `font-serif` / `font-mono` | 三组字体族 |

## 3. 规则：人工写，或让它派生

`utils/preset-rules.ts` 有两层：

- `PRESET_RULES`：**人工规则**。值得手写的是「这套设计该怎么用、什么不能做」——
  圆角档位与控件对应关系、字重搭配、阴影该不该用、节奏、禁用组合。
- `deriveRules()`：从令牌派生。依据只有三样可复核的事实（圆角数值、字体族、
  深色底明度），所以它不会编造意图，但也不如人工准。

新预设**先不写** `PRESET_RULES`，让它走派生（`source: "derived"`），
等你用它做过一两个页面、知道了它的脾气，再补人工规则（`source: "curated"`）。
两者在 `/r/themes/<slug>/rules` 里明确区分，不要混。

## 4. 生成与自检

```bash
npm run generate-theme-registry   # 生成 public/r/themes/*.json 与 registry.json
npm run check:presets             # 目录门禁：成对、可解析、命名、索引一致、对比度
npm run verify                    # 全链路：tsc + lint + 文案 + i18n + 预设门禁
```

`check:presets` 的对比度检查**只告警不阻断**。存量现为 6 条（2.72–2.97 的按钮类配对，刻意保留的上游配色，见 [contrast-baseline.md](./contrast-baseline.md)）。
新预设请把它当必读：正文/卡片/浮层必须 ≥4.5:1；`primary`、`secondary` 这两组虽然门禁按 3:1 判，但按钮标签就是正文尺寸，**低于 4.5:1 视为没达标**（现有 6 条属历史例外，不要照抄）。

## 5. 命名

> 规则分层（assertions / advisory）与预设生命周期（aliases / deprecated）见
> [RULES-AND-LIFECYCLE.md](./RULES-AND-LIFECYCLE.md)。一句话：判不了的不要写成断言，改名要留别名。

- slug：kebab-case，`modern-minimal`
- label：中文名，非空、不与其它预设重复
- 不要用品牌名做 label（除非你有授权）

## 6. 不要做的事

- 不要为了「看起来不一样」而改语义（把 `primary` 当背景用）
- 不要在一套预设里塞两个强调色
- 不要把派生规则写成人工规则（`source` 是给调用方看的，不是装饰）
