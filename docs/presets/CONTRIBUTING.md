# 贡献一套预设：流程与边界

## 流程

1. 开 issue 或 PR 说明**一句话定位**（不做这步的 PR 通常会被要求补）
2. 在 `utils/theme-presets.ts` 加定义
3. 在 `data/preset-licenses.json` 登记这套的**许可与来源**（见下）
4. `npm run generate-theme-registry` 生成产物
5. 按 [ADDITION-CHECKLIST](./ADDITION-CHECKLIST.md) 逐条自查
6. `npm run verify` 全绿
7. 提 PR：说明定位、截图（亮暗各一张）、以及你有没有写过 `PRESET_RULES`

## 许可与来源（必填）

内置预设是**对外分发面**（`/r/themes/<slug>`、`/llms.txt`、`registry.json`、CLI 离线包），
所以每套都要在 `data/preset-licenses.json` 有一条：

```json
"your-preset": { "license": "Apache-2.0", "source": "", "note": "本仓原创" }
```

- `license`：SPDX 标识符（可用 `MIT OR Apache-2.0` 这类表达式），或 `unknown` / `nonfree`
- `source`：上游 URL；本仓原创填空串
- `note`：可选，写清「为什么是 unknown」「复刻了哪一部分」

**口径是「不隐形」，不是「必须干净」**：以上游品牌色为灵感、或授权讲不清的，写 `unknown` +
一句 `note` 就能过；**什么都不写**才会被 `npm run check:licenses` 拦下。
这条规则的目的不是做法务审查，而是让「能不能再分发」在改的时候就有答案，而不是半年后翻聊天记录。

## 我们能接受的

- 有明确定位、能被复用的风格
- 基于公开可商用的字体与开源配色体系
- 愿意按 `ADDITION-CHECKLIST` 自查的提交

## 我们不接受的

| 不接受 | 原因 |
|---|---|
| 只是把某商业产品的配色抄一遍并沿用其品牌名 | 商标与观感混淆 |
| 引入需要额外授权的字体（汉仪、方正商用版等） | 授权在贡献者不在项目 |
| 用真人照片或画像做预设附带的头像/示例 | 肖像权 |
| 两个强调色、无对比度考量的「花哨版」 | 会污染目录质量 |
| 改语义用法（把 `primary` 当背景） | 下游会大面积错 |
| 把派生规则改标签成人工规则 | `source` 字段是给调用方看的 |

## 维护者视角

- 新增预设会进入 `public/r/themes/`，是**对外分发面**，不是内部试验田
- 对比度告警不阻断，但连续出现的新告警会被要求在合并前修掉
- 有人在用这套预设做页面时提出的问题，优先于新预设的合并

## 相关文件

- 写：`utils/theme-presets.ts`、`utils/preset-rules.ts`、`data/preset-licenses.json`
- 生成：`scripts/generate-theme-registry.ts`
- 门禁：`scripts/check-presets.ts`（内容质量）、`scripts/check-preset-licenses.mjs`（许可台账）
- 输出面：`/r/themes/<slug>`、`/r/themes/<slug>/rules`、`/llms.txt`、`/llms-full.txt`
