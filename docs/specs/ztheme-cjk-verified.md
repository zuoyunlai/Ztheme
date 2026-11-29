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
| `cjk-sans` | `font-sans` 的栈按**自身通用族**判：是 sans 栈就含无衬线中文家族，是 serif 栈就含衬线中文家族 |
| `cjk-serif` | 同上，作用于 `font-serif` |

- 令牌名不参与判定：全衬线主题把 serif 栈放进 `font-sans` 是合法设计，只要栈里的中文回退也是衬线。
- 家族清单来自 `lib/cjk-fonts.ts`（CJK_FONTS + SYSTEM_CJK_FONTS + 回退链解析），不另抄一份。
- 缺令牌 = 不通过：没有声明就谈不上中文回退。
- 同类不匹配 = 不通过：serif 栈里只写雅黑会把宋体标题换成黑体。

### 3.1 项目侧变体：只判声明了的令牌

`POST /r/check` 的响应里带 `cjk`，来自 `analyzeCjkForProject`：同一套判定，但
「未声明」不算失败——项目 CSS 常只写 `--font-sans`，甚至把字体交给 Tailwind 配置。
返回 `{ declared, ok, checks }`；`declared === false` 时调用方应跳过、输出里不提。
`ztheme check --file` 据此报告：声明了却不达标只提示，`--strict` 时判失败；
`check --lock` 把「声明了却退化」记为漂移。站点没有 `cjk` 字段时 CLI 明确提示跳过，不当作通过。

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
- `GET /r/themes/index.json` 每项增加 `verified: boolean`。2026-11-29 删掉可推导的 `rulesUrl`
  （路径 = `{base}/r/themes/{slug}/rules`），实测从 8083 降到 **6407 字节 / 8192**。
- 主题页标题旁显示「已验证」徽章，`title` 写清三项依据；未通过不显示。

## 5. 用户主题怎么获得 verified

- 保存的 `styles` 里 `font-sans` / `font-serif` 必须带中文回退。`buildFontFamily` 现在对所有
  sans / serif 选项都补链（等宽除外），所以选 Inter 这类拉丁字体**不会**再冲掉默认栈里的
  苹方/雅黑；选中文家族时按类别补对应回退。
- 编辑器主题下拉对**已保存主题**按它自己的 `styles` 现算 verified（内置预设用预计算表）。
  有未保存改动时，触发器上的徽章隐藏——不能拿保存时的判定冒充当前编辑状态。
- 主题详情页 `/themes/<id>` 由服务端算同一份判定，达标即显示徽章。
- 历史主题（保存时字体栈还没有回退的）：`npm run backfill:cjk` 预览、加 `--write` 写回。
  必须先停 dev server（PGlite 单进程）；只处理纯拉丁栈，含日韩字体的主题跳过，交给人选字体，
  避免「追加了中文回退、但字形仍是日文」的假绿。`theme_version` 快照不改写。

## 6. 已知缺口

- **规则这条腿大部分仍是派生事实**：42 套里只有 3 套人工规则（modern-minimal / bold-tech /
  vintage-paper）补了显式 `assertions`，这 3 套的规则腿能独立失败（`basis: curated`）；
  其余 39 套与所有用户主题仍是 `derived`，期望值与实测值同源，只能证明主题自洽。
  徽章文案对 derived 写「与令牌一致」而不是「规则通过」。铺开 curated 需要逐套的设计输入。
- 2026-11-29 已清理 vintage-paper 的 `modal: "md"` 数据漂移（改为与 0.25rem → lg 一致的
  `"lg"`），`check:rules` 的 modal 不再保留 md 例外，并新增一条测试锁定「人工规则档位
  必须与 radius 数值一致」。
