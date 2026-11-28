# CJK 就绪与 verified 徽章（2026-11-28）

> 本文件固定批次 C 第一刀的判定契约。实现见 `utils/cjk-check.ts`、`utils/preset-fonts.ts`、
> `utils/theme-verified.ts`；计划见 `docs/superpowers/plans/2026-11-28-ztheme-cjk.md`。

## 1. 为什么只判字体栈

主题令牌里有 `font-sans` / `font-serif`，**没有** `line-height`，也没有 `font-display`。
后两者属于应用 CSS 与字体加载方式，不在主题契约内——在主题层硬判只会制造假信号。
因此：

- 主题层判：字体栈是否含**对应类别**的中文回退。
- 项目层（后续 CLI）判：正文行高、`font-display`、中英混排间距。

## 2. 数据归一

42 套预设的字体栈原本只写 `Inter, sans-serif` / `Lora, serif`，其中 8 套连
`font-serif`（或 `font-sans`）都没声明。`applyCjkFallbacks` 在导出时统一处理：

- 保留原首家族与 `ui-*` / `system-ui` 别名；
- 去掉尾部 generic，去重后追加对应链：
  - sans：`PingFang SC`、`Microsoft YaHei`、`Hiragino Sans GB`、`Noto Sans CJK SC`
  - serif：`Songti SC`、`SimSun`、`Noto Serif CJK SC`、`Source Han Serif SC`
- 缺令牌时先补 Tailwind/shadcn 默认栈（`ui-sans-serif, system-ui, sans-serif` /
  `ui-serif, Georgia, serif`），再追加中文回退。效果与「不声明、由 Tailwind 兜底」一致，
  只是把实际生效的行为显式写出来。
- `font-mono` 不动：CJK 等宽生态很小，代码块落到系统等宽是可接受行为。

## 3. 判定

`analyzeCjk(styles)` 返回 `{ ok, checks: [{ name, ok, detail }] }`：

| name | 通过条件 |
|---|---|
| `cjk-sans` | `font-sans` 的通用族是 sans，且含至少一个已知无衬线中文家族 |
| `cjk-serif` | `font-serif` 的通用族是 serif，且含至少一个已知衬线中文家族 |

- 家族清单来自 `lib/cjk-fonts.ts`（CJK_FONTS + SYSTEM_CJK_FONTS + 回退链解析），不另抄一份。
- 缺令牌 = 不通过：没有声明就谈不上中文回退。
- 类别不匹配 = 不通过：serif 栈里只写雅黑会把宋体标题换成黑体。

## 4. verified

```
verified = 对比度通过 && 规则通过 && CJK 通过
```

- 对比度复用 `summarizeThemeContrast`；**`unknown` 算不通过**（verified 是「验证过」，
  不是「没发现明显问题」）。
- 规则复用 `assertionsFor` + `evaluateAssertions`；返回 `rules.basis`：
  `curated`（人工断言）或 `derived`（期望值与实测值同源，只能证明主题自洽）。
- CJK 复用 `analyzeCjk`。

响应：

- `GET /r/themes/<slug>/rules` 增加 `cjk`（判定明细）与 `verified`（完整依据对象）。
- `GET /r/themes/index.json` 每项增加 `verified: boolean`。实测 **8083 字节 / 8192**，
  下一批若要再加字段，先删 `rulesUrl`（与 slug 可推导，可省 1190 字节）。
- 主题页标题旁显示「已验证」徽章，`title` 写清三项依据；未通过不显示。

## 5. 已知缺口

- **规则这条腿不会独立失败**：42 套都没有人工 `assertions`，期望值由同一份令牌派生。
  徽章文案因此写「与令牌一致」而不是「规则通过」。要让这条腿有牙齿，需要为 curated
  预设补独立断言。
- `data/preset-rules.json` 里 vintage-paper 的 `modal: "md"` 与数值映射（0.25rem → lg）
  不一致；当前断言忽略这条 curated 值，所以不影响 verified，但属于待清理的数据漂移。
