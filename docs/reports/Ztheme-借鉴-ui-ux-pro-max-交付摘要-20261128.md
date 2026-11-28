# 借鉴 ui-ux-pro-max 的落地：交付摘要（2026-11-28）

> 面向：接手的下一个人、三个月后的自己。
> 研究依据见 [研究报告](./Ztheme-借鉴-ui-ux-pro-max-研究报告-20261128.md)（含核实台账与逐条取舍）。

## 0. 一句话

把「选型可复现、规则可判、批准绑版本」三条工程习惯落到 Ztheme：**12 笔提交、61 个文件、+4982/-60、144 个测试**，
核心不是新功能，而是**让 AI 生成这条链路第一次可被证伪**。

- 分支：`feat/zh-cn-ui-localization`
- 基线：`ef98033a`（本轮之前）；HEAD：`98424b5b`
- 状态：**未推送**（本地 ahead 13，其中 12 笔本轮、1 笔（`ef98033a`）在本轮之前就已未推送）

## 1. 交付清单

| # | 提交 | 做了什么 | 关键文件 |
|---|---|---|---|
| 1 | `8ada0a69` | 七切片：评测基线 / 检索前置 / 规则闭集 / 目录自述 / 字体快照 / 规格卡 / 生命周期 | `scripts/eval-ai-themes.ts`、`utils/preset-rules.ts`、`data/catalog-summary.json`、`app/r/themes/[id]/card/route.ts` |
| 2 | `f58498b1` | 检索质量按真实 42 套验收：派生标签 + IDF + 色相距离 | `utils/preset-match.ts`、`data/preset-match-cases.json` |
| 3 | `28fd4e8d` | 修两处真 bug：brief 到不了内层、对比度求解被丢弃 | `lib/ai/generate-theme/tools.ts`、`app/api/generate-theme/route.ts` |
| 4 | `b9ce21d3` | 五轮在线抽样的分布与用例校准 | `data/ai-eval-cases.json` |
| 5 | `93a58196` | known-bad 门禁；移除未经真实分布验证的圆角断言 | `scripts/eval-ai-themes.ts` |
| 6 | `895888ad` | 采样器 `--rounds N`，按轮留存样本 | `scripts/eval-ai-live.ts` |
| 7 | `e33e934a` | 候选规则摘要进 brief（带体积上限） | `lib/ai/shortlist.ts` |
| 8 | `6cd68723` | 生成结果显示「参考起点」 | `components/editor/ai/message.tsx` |
| 9 | `e7096129` | 生成结果显示对比度（metadata.contrast 从死数据变可见） | `utils/ai/contrast-caption.ts` |
| 10 | `df53fe67` | 参考起点可反馈（localStorage + 事件，不建表） | `components/editor/ai/shortlist-feedback.tsx` |
| 11 | `79d7ef67` | 编辑器可导出规格卡（未保存草稿也能导） | `utils/theme-card-download.ts` |
| 12 | `98424b5b` | 补记台账（上一笔漏写） | 报告文档 |

## 2. 证据矩阵

**已验证（可复跑）**

| 验证 | 命令 | 结果 |
|---|---|---|
| 全链门禁 | `npm run verify` | 退出码 0（144 测试；tsc / lint / text / i18n / presets / parity / aesthetics / rules / ai-eval / catalog / lifecycle / fonts / eol） |
| 生产构建 | `npm run build` | 退出码 0（与 HEAD 代码状态一致） |
| 评测门真的会红 | 改 `lib/ai/prompts.ts` 后 `npm run check:ai-eval` | 退出码 1「指纹不符」；还原后 0 |
| known-bad 门真的会红 | 塞一条已全绿样本进清单 | 退出码 1「样本不再红」；清空后 0 |
| 检索可复现 | `tests/preset-match-cases.test.ts` | 9 条属性断言 + 入参反序一致 |
| 规格卡下载 | ego-browser 真实点击 + `ego_download` | 捕获文件并读到标题/意图/令牌表/硬约束 |
| 运行期 rules/card | dev server `curl` | `/rules` 返回 6 hard + 3 advisory；`/card` 200 |

**未验证（写清原因，别当成已完成）**

1. **在线抽样的统计结论**：漂移率约 1/30，要判断「规则摘要是否真降低漂移」需约 100 个产出，没花那个钱。
2. **PostHog 事件是否到达**：开发环境 `initPostHog` 直接 return，只有生产有 key。
3. **规格卡的「点击后系统下载提示」**：浏览器行为，不在代码控制内。
4. **生产 `next start`**：本机无真实 Postgres 时被 pglite 守卫拦成 500（既有路由同样 500，非本次回归）。

## 3. 门禁变化（这才是本轮真正的资产）

`verify` 链新增四项（都带负向验证）：

- `check:ai-eval`：离线样本 + 确定性打分 + sha256 指纹（改提示词即失效，必须 `--approve` 重批）；内置 known-bad「真实翻车样本必须仍红」。
- `check:catalog`：`catalog-summary.json` 的 counts 与 8 个 sha256 必须与源码一致，顺带校验 `preset-index.json`。
- `check:lifecycle`：别名/弃用/替代者自洽（表当前为空）。
- `check:fonts`：37 个字体家族比对带 `checkedAt` 的快照，`--strict` 才阻断。

## 4. 遗留风险

| 风险 | 影响 | 触发条件 / 缓解 |
|---|---|---|
| 生活周期表为空 | 机制未在真实数据上跑过 | 第一次 slug 改名时填一行，`check:lifecycle` 会校验 |
| known-bad 清单为空 | 「真实样本必须红」暂无样本 | 下次 `--keep-failures` 自动入库 |
| 圆角断言只在粗野主义保留 | 其他主题的圆角不再被约束 | 有意为之：真实分布显示圆角不是定义性属性（见报告） |
| brief 多了规则摘要（约 +400 字） | 首字延迟可能略增 | 报告里写了三条撤除触发条件 |
| dev server 占 3001 | `verify:full` 会跳过 build | 想跑完整构建：先停 dev；CI 另有 build job |

## 5. 推送建议（需要你点头才执行）

建议**分两批**，因为两批的风险性质不同：

```bash
# 批次 A：数据与门禁基础设施（不改运行时行为）
git push origin ef98033a..f58498b1

# 批次 B：行为改动（brief 注入、UI 三处、规格卡导出）
git push origin f58498b1..98424b5b
```

理由：批次 A 只加脚本、数据与测试，坏了也不影响用户；批次 B 改了生成链路与消息渲染，出问题影响面在第一屏。
若只想推一笔，先推 A。

## 6. 回滚

- 单笔：`git revert <hash>`（数据文件与门禁会一起回退，不会出现「门禁留着但数据没回」）。
- 整批：`git reset --hard ef98033a`（会丢 12 笔提交，慎用；已推送后不要用 reset，用 revert）。

## 7. 给三个月后的自己

这轮真正学到的三条：

1. **注入点比提示词重要**：写在 instructions 里的约束，内层调用根本看不到——不核实调用链，等于把规则写在墙上。
2. **先量分布，再定阈值**：我写过的三条期望里有三条是被真实数据推翻的；通过率上升主要来自删掉不合理断言，而不是模型变好。
3. **能判的才写进断言**：派生断言恒真，展示「N/N 通过」只是自我安慰；要展示就展示独立测得的量（对比度）。
