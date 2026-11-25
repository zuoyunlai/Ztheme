# 贡献一套预设：流程与边界

## 流程

1. 开 issue 或 PR 说明**一句话定位**（不做这步的 PR 通常会被要求补）
2. 在 `utils/theme-presets.ts` 加定义
3. `npm run generate-theme-registry` 生成产物
4. 按 [ADDITION-CHECKLIST](./ADDITION-CHECKLIST.md) 逐条自查
5. `npm run verify` 全绿
6. 提 PR：说明定位、截图（亮暗各一张）、以及你有没有写过 `PRESET_RULES`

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

- 写：`utils/theme-presets.ts`、`utils/preset-rules.ts`
- 生成：`scripts/generate-theme-registry.ts`
- 门禁：`scripts/check-presets.mjs`
- 输出面：`/r/themes/<slug>`、`/r/themes/<slug>/rules`、`/llms.txt`、`/llms-full.txt`
