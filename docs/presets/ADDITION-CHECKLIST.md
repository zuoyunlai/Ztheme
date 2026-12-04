# 新增预设：提交前逐条打勾

> 每条都能核对。打不勾的不要提交。

## 令牌

- [ ] `styles.light` 与 `styles.dark` 的**颜色键**完全一致（`check:presets` C1）
- [ ] 所有颜色值可解析：hex / `oklch(` / `rgb(` / `hsl(`（C2）
- [ ] 没有把数字写成字符串以外的形态（`radius` 用 `0.5rem` 这种）
- [ ] `primary` 只有一个强调位，没有偷偷加第二个

## 对比度（人工确认，门禁只告警）

- [ ] `background` / `foreground` ≥ 4.5:1（亮暗两套）
- [ ] `card` / `card-foreground` ≥ 4.5:1
- [ ] `primary` / `primary-foreground` ≥ 3:1
- [ ] `secondary` / `secondary-foreground` ≥ 3:1
- [ ] 深色底上没有用纯黑文字

## 命名与索引

- [ ] slug 是 kebab-case（C4）
- [ ] `label` 非空、中文、不重复（C4）
- [ ] `registry.json` 与该主题文件一一对应（C5）

## 许可与来源

- [ ] `data/preset-licenses.json` 里有这套的条目（`check:licenses` 会拦缺条目/孤儿条目）
- [ ] `license` 是 SPDX 标识符或 `unknown` / `nonfree`，不是自由文本
- [ ] `source` 是上游 URL 或空串；写 `unknown` 时 `note` 说明了原因

## 规则

- [ ] 走派生就够用 → 不写 `PRESET_RULES`，确认端点返回 `source: "derived"`
- [ ] 写了人工规则 → 端点返回 `source: "curated"`，且 `intent` 是一句真话
- [ ] `advisory` 至少 3 条（只写判不了的建议；能判的写进 `assertions`，接口会如实标注 level）

## 命令

- [ ] `npm run generate-theme-registry` 后 `git diff` 只有预期的新文件
- [ ] `npm run check:presets` 阻断 0 条
- [ ] `npm run verify` 全绿
- [ ] 浏览器里实际切到这套预设看过一遍（不是只看 JSON）

## 提交

- [ ] commit message 写了「新增哪套 + 一句话定位 + 怎么验收的」
- [ ] 没有把 `public/r/themes/*.json` 的无关改动一起带进来
