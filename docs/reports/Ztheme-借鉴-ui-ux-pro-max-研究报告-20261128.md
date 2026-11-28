# Ztheme 借鉴 ui-ux-pro-max ｜研究报告（2026-11-28）

> 状态：**研究稿，未改动任何代码**。用途是给下一轮改动提供输入，不是已完成工作的总结。
>
> 依据 A（外部）：[nextlevelbuilder/ui-ux-pro-max-skill](https://github.com/nextlevelbuilder/ui-ux-pro-max-skill) 的 `main` 分支
> （tree `11ca2b3b`，758 个 blob）。逐字读过：`README.md`、`templates/base/{skill-content,quick-reference}.md`、
> `scripts/{core,design_system,reasoning_contract,validate_data}.py` 的头部与配置段、`scripts/evaluate-relevance.py`、
> `data/{styles,colors,typography,ui-reasoning}.csv` 表头与样本行、`data/catalog-summary.json`、
> `data/stacks/{nextjs,shadcn}.csv`、`.github/workflows/check-asset-sync.yml`。
> ⚠️ 未做的：没执行它的 Python CLI（未装 Python 依赖链也无必要），`design_system.py` 全文 81KB 只读了头部与
> `SEARCH_CONFIG`，没逐行核对 194 条推理规则的内容质量。凡属推断，文中标「推断」。
>
> 依据 B（内部）：Ztheme 本机（`G:\tweakcn`，分支 `feat/zh-cn-ui-localization`）实测，命令与输出见 §6。

---

## 0. 核实台账

| 说法 | 实测 | 取证方式 | 结论 |
|---|---|---|---|
| 它是一个「AI skill」，不是运行时库 | repo 主体是 `src/ui-ux-pro-max/`（数据+脚本+模板）+ `cli/`（安装器）+ `stack/`（审计示例） | tree 分类：`cli/assets` 218、`src/ui-ux-pro-max` 107、`.claude/skills/*` 250 | 定位是**设计知识库 + 分发器**，不产出主题运行时 |
| 知识库规模 | styles **89**（searchable 80：active 51 / supplemental 29 / deprecated 9）、products/palettes/reasoningProfiles 各 **194**、fontPairings 74、googleFonts 1934、uxGuidelines 141、motionPresets 20、chartTypes 25、stacks 23、stackGuidelines **1346** | `data/catalog-summary.json` | 内容体量是它的护城河，也是它的维护负债 |
| 数据自述 | 同一份 summary 带 `verifiedAt: 2026-11-26`、4 个 CSV 的 sha256 快照、`promotionPolicy`、`pendingCandidates`（8 个字体因缺官方 METADATA 而未收录） | 同上 | **这是本次最有价值的工程形态**（见 §3 C） |
| 检索引擎 | 纯标准库 BM25；`CSV_CONFIG` 为每域声明 `search_cols` / `output_cols` | `scripts/core.py` 头部 | 100 行级别的东西，语言不是重点 |
| 组合引擎 | `SEARCH_CONFIG`：product 取 1、style 3、color 5、landing 2、typography 2，再套 `ui-reasoning.csv` 决策规则 | `scripts/design_system.py` | 先**确定性选型**，再交给模型表达 |
| 规则是闭集 | `CONDITION_SIGNALS` 白名单（if_booking/if_dashboard/… 40 余项）+ `ACTION_PREFIXES = {constraint, style, pattern, mode}` | `scripts/reasoning_contract.py` | 规则不是散文，是可校验的受限语法 |
| 颜色表就是 shadcn 语义对 | Primary/On Primary/Secondary/On Secondary/Accent/On Accent/Background/Foreground/Card/Card Foreground/Muted/Muted Foreground/Border/Destructive/Ring | `data/colors.csv` 表头 | 与 Ztheme 的 token 模型**同构**，可平移 |
| 风格有生命周期 | `Style ID / Aliases / Status / Parent Style ID / Replacement Domain / Replacement ID / Preferred Mode / rtl_level` | `data/styles.csv` 表头 | 改名/合并/弃用有机器可读的落点 |
| 有评测基线 | `relevance-cases.json` + `thresholds` + `baseline`，且用 `runtime_fingerprint`/`oracle_fingerprint`（sha256 覆盖脚本+数据+用例）把「批准」绑死在具体版本上 | `scripts/evaluate-relevance.py` | 数据/代码一改，旧批准自动失效 |
| 数据门禁 | 表头列契约、主键重复、JSON 列可解析、HEX 正则、WCAG 声称须有对应检查、图表须有非颜色兜底、图标须有可访问名 | `scripts/validate_data.py` | 比 Ztheme 的 C1–C5 更偏「**断言与声称一致**」 |
| 资产三份镜像 | `src/ui-ux-pro-max/`、`cli/assets/`、`.claude/skills/{ui-ux-pro-max,ui-styling,design,...}`，靠 `sync-assets.mjs --check` + CI 保证一致，另有脚本路径契约测试 | `.github/workflows/check-asset-sync.yml` | **反面教材**：一份内容三种落点 |
| Ztheme 的 AI 生成链路 | `app/api/generate-theme/route.ts` → `GENERATE_THEME_SYSTEM`（静态系统提示）→ `THEME_GENERATION_TOOLS` 强制走工具产主题 | `lib/ai/` 仅 5 个文件：`prompts/providers/tools/index/parse-ai-sdk-transport-error` | **没有任何目录检索**，质量全靠提示词与模型 |
| Ztheme 的提示词已经写了设计常识 | 「色相成族 / 表面染色不用纯黑纯白 / 字体三件套 / 暗色阴影加重 / 字距与圆角要表态」 | `lib/ai/prompts.ts:1` | 问题不是不知道，而是**不可复核、不可回归** |
| Ztheme 规则层现状 | 两层：`PRESET_RULES` 人工（`data/preset-rules.json`，现 **3** 条） / `deriveRules()` 派生（其余） | `utils/preset-rules.ts:13,90`；`grep -c intent data/preset-rules.json` = 3 | 骨架已经对了，缺的是「约束能不能被判」 |
| Ztheme 自己承认 forbidden 判不了 | 源码注释：「`forbidden` 是自然语言……把判不了的写成断言，就是在自欺」 | `utils/preset-rules.ts:151-156` | 与 §3 B 的动机完全同向 |
| Ztheme 已有 agent 入口 | `/r/themes/` 索引刻意压到 <8KB（六字段），避免 agent 拉 294KB registry | `utils/theme-index.ts` 注释 | 体积问题已解决，**缺的是「怎么从一个模糊需求走到 shortlist」** |
| 预设数量口径 | 42 键 / 42 label（registry 42 项） | [借鉴StyleKit 报告 §0](docs/plans/借鉴StyleKit-执行规划反哺报告-20261125.md) | 引用数字统一以该表为准 |

---

## 1. 一句话结论

它真正的**形状**不是「89 种风格」，而是三件可迁移的工程习惯：

> **① 先用确定性检索把选择收敛，再让模型表达；② 规则写成闭集 DSL，写完就能判；③ 数据自己说明「哪天的、几个、哈希多少」，评测批准绑死在版本上。**

Ztheme 在 `①` 缺前半段（有 token 没有选型）、`②` 有骨架缺闭集（`forbidden` 是散文）、`③` 完全空白（AI 输出零评测）。
它那 194×89 的目录本体**不该照搬**：那是内容产品的地基，不是主题编辑器的地基。

---

## 2. 定位差异（决定了哪些能借）

| 维度 | ui-ux-pro-max | Ztheme |
|---|---|---|
| 交付物 | 一份**规格**（选什么风格/配色/字体 + 为什么 + 别做什么） | 一份**产物**（可直接用的 CSS 变量 / registry 条目） |
| 消费者 | agent（24 个平台的 skill 模板） | 人（编辑器）+ agent（`/r/themes`、`/llms.txt`） |
| 确定性来源 | 检索 + 决策规则表 | 人工预设 + 门禁脚本 |
| 质量验证 | 数据契约 + 相关性评测（nDCG/precision 基线） | 对比度/APCA/美学离群/成对/命名 |
| 失败模式 | 目录腐烂（要定期 overhaul） | 生成结果「像但不成体系」，且无法证明改好了 |

结论：**借它的「选型 + 规则 + 评测」三层，不借它的「目录内容」。**

---

## 3. 可借鉴项（按「能不能马上开工」排序）

### A. 检索前置：先收敛候选预设，再让模型改（P0，约 1 天）

**它怎么做**

`design_system.py` 的 `SEARCH_CONFIG` 先按域取有限条（product 1 / style 3 / color 5 / landing 2 / typography 2），
把「选型」变成一次**可复现的检索**，模型拿到的是已决结构，只负责表达与微调。

**Ztheme 现状**

`app/api/generate-theme/route.ts` 直接把用户消息 + 静态 `GENERATE_THEME_SYSTEM` 交给模型。
系统提示里写了「色相成族、表面染色、字体三件套」，但**没有给它任何候选**——
同一句「做个温暖的咖啡品牌主题」，两次生成可能落在完全不同的色相族与圆角档位上，
而「落在哪」恰好是 Ztheme 42 套预设已经积累过的知识。

**做法（不新增人工内容，全部从现有数据派生）**

1. 生成 `data/preset-index.json`（脚本产出，勿手改）：

```ts
type PresetIndexItem = {
  slug: string;                        // modern-minimal
  intent: string;                      // 取 rules.intent（已有字段）
  hue: { family: "warm" | "cool" | "neutral" | "vivid"; peak: number }; // 从 primary+accent 的 oklch h 聚类
  chroma: "muted" | "balanced" | "saturated";                          // 中色度占比（复用 check:aesthetics 的常量）
  mode: "light-first" | "dark-first";  // 背景明度对比
  radius: "sharp" | "soft" | "round";  // 复用 radiusTiers() 阈值，勿另立
  fonts: { sans: string; mono: string; serif: string };
  bestFor: string[];                   // 从 PRESET_RULES.intent 抽关键词；无人规则的走 derived 标注
};
```

2. 打分函数（TS，约 100 行，**不要引 Python/BM25 工具链**）：意图词命中 + 色相族/圆角/明暗偏好，取 top 2–3。
3. 把 shortlist 作为「参考起点 + 明确不要做什么」注入 `GENERATE_THEME_SYSTEM` 之外的用户上下文，
   并在响应里回传 `basedOn: [slug…]`，让 UI 显示「参考了 X」。
4. 候选只作**起点**，不锁定 token：模型仍可用工具改任意值（保持现有自由度）。

**验收（缺一不可）**

- 同一 prompt 连跑 5 次，shortlist 完全相同（打分是纯函数，无随机）。
- 注入前后各 10 条评测用例，P1 的评测分数**不得下降**（否则回滚）。
- 注入后 token 体积增加 < 1.5KB。

**风险**

候选会「带偏」：一旦 shortlist 总是那 3 套，多样性下降。缓解：shortlist 里强制至少 1 套与首位色相族不同；
并把「用户显式描述了色相/圆角」的情况直接跳过检索（显式优先于检索）。

---

### B. 规则闭集化：把「判不了的散文」标成 advisory（P1，约 1.5 天）

**它怎么做**

`reasoning_contract.py` 把规则定义成**受限语法**：条件是 40 余个具名信号的白名单，动作必须以
`constraint:` / `style:` / `pattern:` / `mode:` 开头；`validate_data.py` 对未知条件、未知前缀直接判失败。
换句话说：**写不进语法表的规则，压根不允许存在**。

**Ztheme 现状**

`utils/preset-rules.ts:28` 的 `forbidden: string[]` 是自然语言，而源码 `:151-156` 已经写明
「把判不了的写成断言，就是在自欺」。问题是：`/r/themes/<id>/rules` 会把这段散文**原样返回给 agent**，
agent 无从区分「硬约束」与「作者感想」——这比不返回更危险。

**做法**

1. 在 `data/preset-rules.json` 的条目上把 `forbidden` 拆成两项：
   - `assertions: RuleAssertion[]`（已存在类型）——**能判的**，进 `check:rules` 与 `assertionsFor()`。
   - `advisory: string[]`——**判不了的散文**，明确标注「建议，不是约束」。
2. 增加一项硬门禁（`check:rules` 里加，成本很低）：**`forbidden` 字段禁止再出现**；
   每条 `advisory` 必须在 `/rules` 响应里带 `level: "advisory"`。
3. 选一组**够用就停**的判定轴（不要照抄它 40 个条件）：`accent-count`、`pair-completeness`、
   `radius-tier`、`shadow-presence`、`tracking-sign`、`font-contrast`。
   新增轴必须先有消费方（`check:rules` 或 `/rules` 字段），否则不加。

**验收**

- `/r/themes/<id>/rules` 响应里每条约束都带 `level: "hard" | "advisory"`，且 `hard` 条目 100% 可被脚本复算。
- `npm run check:rules` 在「删掉一条 assertion 但保留对应断言语义」时能红。
- 现有 3 条人工规则全部迁移完毕，零 `forbidden` 残留（`grep` 为 0）。

---

### C. 数据自述：counts + sha256 + verifiedAt 一张表（P1，约 0.5 天）

**它怎么做**

`data/catalog-summary.json` 里同时有：版本 `schemaVersion`、`verifiedAt`、各域精确计数
（含 active/supplemental/deprecated 的拆分）、4 个外部快照的 sha256、`promotionPolicy`（哪些改动必须人工批准）、
`pendingCandidates`（8 个因证据不足而未收录的字体 + 原因）。
效果：**文档里的数字不再靠人记**，谁想写「我们有 N 套」就去看这张表。

**Ztheme 为什么需要**

历史上有过两次口径事故（`25 vs 42 预设`、`告警 12 条只列 11 条`），见
[借鉴StyleKit 报告 §0](docs/plans/借鉴StyleKit-执行规划反哺报告-20261125.md) 与
[功能拓展报告 §3](docs/reports/Ztheme-功能拓展方向-反哺报告-20261126.md)。
根因不是谁算错，而是**没有一个机器可读的「当前数量」真源**。

**做法**

1. 新增 `scripts/gen-catalog-summary.mjs` → `data/catalog-summary.json`：

```json
{ "schemaVersion": 1, "verifiedAt": "2026-11-28",
  "counts": { "presets": 42, "curatedRules": 3, "derivedRules": 39, "assertions": 0,
              "contrastPairs": 5, "apcaRoles": 0, "brandablePresets": 0 },
  "snapshots": { "utils/theme-presets.ts": "<sha256>", "data/preset-rules.json": "<sha256>",
                 "data/preset-checks.json": "<sha256>" },
  "promotionPolicy": { "apcaThresholdChangeRequiresParity": true, "newAssertionAxisRequiresConsumer": true } }
```

2. 新增 `check:catalog`：重算 counts 与 sha256，与文件比对；不一致即红（`verify` 链里跑）。
3. `llms.txt` / `docs/presets/*.md` 里出现的数字，改为「见 `catalog-summary.json`」或由脚本注入。

**验收**：手改 `data/preset-rules.json` 加一条规则但不重跑生成 → `check:catalog` 必红；
重跑生成后文档无需人工改数字。

---

### D. AI 输出评测基线 + 指纹（P0-b，约 1.5 天；**A 的前置**）

**它怎么做**

`scripts/evaluate-relevance.py` 用 `relevance-cases.json`（每条用例带人工判定 + `identity` 精确锚定某一行数据）跑
nDCG@k / precision@k / MRR，与 `thresholds` 比；更关键的是两个指纹：

- `runtime_fingerprint`：脚本 + 全部 CSV 的 sha256；
- `oracle_fingerprint`：评测器 + 用例 + 指标的 sha256。

意思很直白：**数据或判定标准一变，旧的「已批准」自动作废，必须重新批一次。** 这杜绝了「改了数据还拿着旧 baseline 说没退化」。

**Ztheme 现状**

`tests/` 有 34 个测试，覆盖对比度/APCA/registry/导出/品牌/版本等**纯函数与契约**；
AI 生成侧只有 `ai-contrast-repair.test.ts`、`ai-quota.test.ts`，**没有任何「生成结果好不好」的回归**。
于是任何提示词/模型/检索改动都无法证明有效——只能靠人眼看。

**做法（Ztheme 比它好做：输出是结构化 token）**

1. `data/ai-eval-cases.json`：每条 = 一句 prompt + 一组**可机械判定**的期望，例如：

```json
{ "id": "coffee-warm", "prompt": "温暖的咖啡品牌，奶油色背景",
  "expect": { "primary.hueRange": [20, 60], "background.chromaMax": 0.03,
              "background.hexNotIn": ["#FFFFFF", "#000000"],
              "radiusTier": ["soft"], "pairsComplete": true,
              "accentCountMax": 1, "contrast.pairsMin": 3.0, "modesPaired": true } }
```

2. `scripts/eval-ai-themes.mjs`：拿离线保存的「模型输出样本」（`tests/fixtures/ai-themes/*.json`，**不联网**）
   逐条判期望，输出 pass/fail + 指纹。CI 只跑离线样本，在线抽样另设（避免评测变成账单）。
3. 指纹覆盖：`lib/ai/prompts.ts` + `data/preset-index.json` + 用例文件。改提示词 → 指纹变 → 必须重批基线。
4. 阈值只保留**能解释的**几条（色相范围、色度上限、成对完整、对比度下限），不做加权总分——与
   `check-aesthetics.mjs` 已确立的立场一致（不评分、只抓离群）。

**验收**

- 人为把系统提示里「不用纯黑纯白」那句删掉 → 评测在 `coffee-warm` 上能红（负向验证，必须真做一次）。
- 指纹变更后，未重批的基线导致 `verify` 红。

---

### E. 字体可用性快照（P1，约 0.5 天）

**它怎么做**

`google-fonts.csv`(1934) + `google-font-licenses.json` + `phosphor-icons-upstream.json` 都是**带 sha256 的外部快照**，
`refresh-catalogs` workflow 定期刷新，`pendingCandidates` 记录「官方源里找不到证据」而未收录的项。

**Ztheme 的对应风险**：42 套预设里写着 Google Fonts 家族名（`utils/theme-fonts.ts`、`lib/fonts-cdn.ts`）。
家族被改名/下架时，预览会静默 fallback，主题「看起来还行但不再是它」。目前**没有任何检查**。

**做法**：`scripts/check-fonts.mjs` —— 取各预设字体家族，比对 `data/font-catalog.json`（CSS2 API 抓一次后落盘 + sha256 + checkedAt）；
不在快照里的家族列出来，**只告警**；连续两轮刷新都缺失的进 `pendingCandidates` 等待人工决定（换字体 or 保留）。

**验收**：故意把某预设字体改成不存在的家族 → `check:fonts` 报出「slug + family」；快照刷新时间可查。

---

### F. 生命周期字段（P2，约 0.5 天，可与目录扩容同批）

**它怎么做**：`Style ID / Aliases / Status(active|supplemental|deprecated) / Parent Style ID / Replacement ID / Preferred Mode`。

**为什么 Ztheme 需要**：预设已经历过中文化重命名，未来还会有「合并两套相近预设」。没有 `aliases` +
`replacedBy` 时，改 slug 会打断：registry 消费方、社区分享链接、`/r/themes/<id>/rules` 的缓存、CLI 的 `ztheme check <slug>`。

**做法**：`theme-presets` 的 meta 上加 `aliases?: string[]`、`status?: "active" | "deprecated"`、`replacedBy?: string`；
`check:presets` 断言 `replacedBy` 指向存在的 slug、`aliases` 不与他人主键冲突；registry 生成的 `registry.json` 保留 deprecated 项（只标状态，不删）。

**验收**：把某预设标 deprecated + replacedBy，旧 slug 的 `/r/themes/<old>` 仍 200（带 `deprecated: true`），新 slug 可解析。

---

### G. 单源镜像 + 漂移门禁（P2，仅在真要出镜像时做）

它用 `sync-assets.mjs --check` + CI + 脚本路径契约测试守住三份副本。
**Ztheme 现在只有一份源**（`utils/theme-presets.ts` → `generate-theme-registry`），这是优势。
若将来出「agent skill 包」或「docs 副本」，先建门禁再建副本，别倒过来。

---

### H. 顺带一个便宜的形态借用：`THEME-CARD.md`

它的 `--persist` 会在项目里写 `design-system/<slug>/MASTER.md`（+ `pages/*.md` 覆盖），
给 agent 一份「这个项目该长什么样」的唯一真源，而不是让它每次去猜。

Ztheme 的对应物：`GET /r/themes/<slug>/card.md` —— intent + 令牌摘要 + 规则（hard/advisory 分开）+ 一句「别做什么」+ 一个最小使用示例。
理由：`/r/themes/registry.json` 是 294KB（它自己的注释就算过），`theme-index` 已压到 <8KB 但只有 6 个字段，
**规则那部分仍然没有低门槛的、给人给的落点**。成本约半天，收益是「agent 一次请求就拿到可执行规格」。

---

## 4. 明确不建议借鉴

| 项 | 为什么不 |
|---|---|
| 194 产品 × 89 风格 × 194 配色 的目录本体 | 那是内容产品的库存，不是编辑器的地基。它自身有 51 active / 29 supplemental / 9 deprecated 的分层与专门的 overhaul journal，说明**没有持续供血就会腐烂**。Ztheme 加这套等于给自己开一个无限期的内容债 |
| 24 个平台模板 JSON + 三份资产镜像 | 纯维护税。Ztheme 已明确「不依赖 shadcn、四条纯 HTTP」，抄分发形态是倒退 |
| Python BM25 整套引擎 | Ztheme 是 TS 单体，引 Python 会污染 `verify` 链；打分函数 100 行 TS 足够 |
| `preview.html` 静态预览页 | Ztheme 有真编辑器 + live preview，重复造轮子 |
| landing 模式 / chart 类型 / ux-guidelines 目录 | 属于页面设计知识，不属于主题令牌。要做应另立产品线，别塞进 preset 数据把 `check:presets` 搞复杂 |
| RTL level 字段 | Ztheme 当前中文优先，`rtl_level` 对现状无消费方（与 §3 B 的「无消费方不加轴」原则一致） |

---

## 5. 建议排期

| 顺序 | 切片 | 依赖 | 预估 | 完成判据 |
|---|---|---|---|---|
| 1 | D 评测基线（离线样本 + 指纹） | 无 | 1.5d | 负向验证能红；指纹变更需重批 |
| 2 | A 检索前置（preset-index + 打分 + 注入） | D | 1d | shortlist 可复现；评测不降 |
| 3 | C 目录自述 + `check:catalog` | 无 | 0.5d | 手改数据不重生成必红 |
| 4 | B 规则闭集化（hard/advisory 分家） | 无 | 1.5d | `forbidden` 残留 0；`/rules` 带 level |
| 5 | E 字体快照 | 无 | 0.5d | 假字体能被点名 |
| 6 | H `card.md` | B | 0.5d | 一次请求拿到规格 |
| 7 | F 生命周期字段 | 无 | 0.5d | 旧 slug 仍 200 |

1–4 合计约 4.5 天，构成一条完整闭环：**能选（A）→ 能判（B）→ 能证（D）→ 数字不飘（C）**。

---

## 6. 附录：本轮实测命令与输出

```bash
# 外部
curl -s https://api.github.com/repos/nextlevelbuilder/ui-ux-pro-max-skill/git/trees/main?recursive=1   # blob 758
# 读 data/catalog-summary.json：styles 89（51/29/9）、products 194、uxGuidelines 141、stackGuidelines 1346、verifiedAt 2026-11-26

# 内部（G:\tweakcn）
ls lib/ai            # 5 个文件，无目录/检索层
grep -n "GENERATE_THEME_SYSTEM" lib/ai/prompts.ts        # :1
grep -n "forbidden|deriveRules|assertionsFor" utils/preset-rules.ts   # :28 / :90 / :151-156 / :184
grep -c '"intent"' data/preset-rules.json                # 3（人工规则 3 条）
ls tests             # 34 个 .test.ts，AI 侧仅 ai-contrast-repair / ai-quota
ls data              # apca-parity.json / preset-checks.json / preset-rules.json（无 catalog summary）
```

---

## 7. 一句话给三个月后的自己

它的目录会过时，它的**做法**不会：**选型要可复现，规则要可判，数字要自述，批准要绑版本。**
Ztheme 已经有 `data/preset-checks.json`（单一真源）、`check:aesthetics`（阈值按分位标定）、
`theme-index`（体积预算 + 测试盯着）——这三样说明团队本来就认这套工程观，
缺的只是把它**推到 AI 生成侧**。§3 的 A/B/C/D 就是这个「推过去」。

---

## 8. 执行台账（2026-11-28，本轮已落地）

按 §5 顺序实施了 7 个切片中的全部，**顺序上有一次互换**：C（目录自述）放到 B（规则闭集）之后，
因为前者的计数要读后者定下的字段形态（`advisory` / `assertions`）。其余顺序不变。

| 切片 | 落地物 | 真实验证 |
|---|---|---|
| D 评测基线 | `scripts/lib/ai-eval.ts`、`scripts/eval-ai-themes.ts`、`data/ai-eval-cases.json`、6 份离线样本、`tests/ai-eval.test.ts`、`data/ai-eval-baseline.json` | 6 条用例全过；**负向验证**：改动 `lib/ai/prompts.ts` 后 `check:ai-eval` 以「指纹不符」退出 1，还原后退出 0；另有永久负向测试（纯白底、高色度底、跨档圆角、色相漂移分别命中） |
| A 检索前置 | `utils/preset-match.ts`（纯函数打分）、`scripts/gen-preset-index.ts` → `data/preset-index.json`、`lib/ai/shortlist.ts`、`tests/preset-match.test.ts`；`app/api/generate-theme/route.ts` 注入候选块 | 同句 prompt 候选稳定（测试断言入参反序结果一致）；无信号返回空数组；显式给颜色时让位 |
| B 规则闭集 | `data/preset-rules.json` 的 `forbidden` → `advisory`；`utils/preset-constraints.ts` 产出 `hard/advisory` 两级；`/rules` 增加 `constraints`；`check-rules.mjs` 废弃字段即阻断；`cli/ztheme.mjs`、`skills/ztheme/SKILL.md`、`ADDITION-CHECKLIST.md` 同步 | `check:rules` 通过（3 条人工规则 / 9 条 advisory / 252 条派生断言）；新增断言轴需白名单 + 消费方 |
| C 目录自述 | `scripts/gen-catalog-summary.ts` → `data/catalog-summary.json`（counts + 8 个 sha256 + promotionPolicy）；`check:catalog` 同时盯 preset-index | 手改源数据不重生成 → `check:catalog` 红（已由 `--check` 分支实现并纳入 verify） |
| E 字体快照 | `scripts/check-fonts.ts`、`data/font-catalog.json`（37 个家族，`checkedAt` 如实标注「未联网复核」，`--refresh` 才联网） | 比对通过；`--strict` 才影响退出码 |
| H 规格卡 | `utils/theme-card.ts`（纯函数）+ `GET /r/themes/<slug>/card`（Markdown：定位 + 令牌 + hard/advisory + 圆角节奏 + 用法）+ `tests/theme-card.test.ts` | `npm run build` 通过；3 条单测证明 advisory 不会混进硬约束。运行期：本机 3001 的既有 dev 进程可 200 返回该卡，**但它的 JSON 模块缓存是旧的（advisory 段缺失）**，属缓存不是代码；`next start` 在无真实 Postgres 时被 pglite 守卫拦成 500（既有路由同样 500） |
| F 生命周期 | `data/preset-lifecycle.json`、`utils/preset-lifecycle.ts`、`scripts/check-lifecycle.mjs`；`/r/themes/<id>` 与 `/rules` 走 `resolveSlug` | 表当前为空（历史上没有 slug 改名），机制由合成表的单测覆盖 |

**两处与报告原文的偏差（有意为之）**

1. H 的路径是 `/r/themes/<slug>/card` 而不是 `card.md`：Next 的动态段里带点号不可靠，改由
   `content-type: text/markdown` 表达格式，语义不变。
2. F 的表是空的。没有真实历史就不要编条目——机制 + 门禁 + 单测已就位，第一次改名时填一行即可。

### 追加（同日，检索质量收口）

- 真实 42 套上的第一轮实测暴露了打分器的问题：intent 里 39/42 是派生文案（没有颜色词），于是「咖啡主题」只能靠色相数值区分，bubblegum 与 caffeine 分数并列，排序退化成 slug 字典序。
- 修法（都没引入人工内容）：索引里补**派生标签**（色相名/饱和度档/明暗/圆角/字体类型）；意图词改成 CJK 2/3 字滑窗 + 按文档频率过滤（「优先」「圆角」这类全库都有的词不加分）+ 语义空搭配停用表；具名色相走环形色相距离；等宽字体在没点名时降权；提到背景/底色且没要深色时加浅底权重。
- 回归：data/preset-match-cases.json 9 条用例断言的是**候选属性**（色相族/色相区间/圆角档/无等宽/色度上限），不是具体 slug——检索给的是起点，不是最优推荐。另附入参反序一致性测试。
- 实测结果：咖啡 → solar-dusk / mocha-mousse；金融 → modern-minimal / twitter；粗野 → mono / perpetuity；杂志 → vintage-paper；极简灰 → graphite / notebook；「帮我改一下」→ 不给候选。
- /llms.txt 与 skills/ztheme/SKILL.md 补上 /card 与 level=hard|advisory 的说明，agent 不用再猜规则强度。
### 追加（同日，在线抽样与两处真 bug）

离线门只证明「样本变了会被抓到」，不证明「模型实际产出能过」。于是加了可选采样器 `scripts/eval-ai-live.ts`（默认不发请求，必须 `--yes`；`--regrade` 只重判已存样本；不进 verify 链，因为计费）。跑了 4 轮，每轮 6 条、20–25 秒。

暴露的问题里有两处是**真 bug**，不是调参：

1. **brief 到不了内层**：`generate-theme` 流程是「外层模型决定调工具 → 工具内部再调一次模型产出 JSON」，而工具内部那次调用只收 messages，**不读外层 instructions**。所以检索候选与系统提示都只影响外层规划那句话——颜色实际不受约束。修法：`AdditionalAIContext.brief` 经 `toolsContext` 传进工具，国内路径拼进 system，Gemini 路径用一条前置 user 消息（v7 不允许 messages 里出现 system 角色，第一次改错就撞在这）。
2. **对比度求解被丢弃**：`solveStyles(...)` 的结果只写进了流，`return parsed.data` 返回的仍是未求解版本 → 用户看见的是修好的，落盘的是没过 3:1 的（在线样本 wellness-calm 的 2.95 就是这么来的）。修法：求解一次，流与返回值共用。

另有一个「约束只在看不见的地方」的问题：表面不要纯白纯白这条只写在外层提示里，内层模型两次给出 `#ffffff`。因此新增 `VALUE_CONSTRAINTS`（亮暗成对、表面不纯黑白、对比度、单一强调位、圆角要表态），与候选一起构成 brief。

**用例校准原则**（写进 cases 的 $comment）：只放宽「以设计师眼光看模型那个值也对」的项——柔和主题 0.5rem 与 1rem 都对、数据看板青→靛都对、粗野主义的强调色本来就不限；不放宽真错的项——纯白表面、对比度、语义成对、方角/圆角档位。

第 4 轮结果：6 条 5 过，唯一失败是数据看板主色落在 196.7（青蓝）。把该条色相带校准到 180–300 后复判 6/6。**单轮 6 条不是统计结论**，它只说明这条链路现在能跑通、且能把不合格产出指出来。
### 追加（同日，五轮在线抽样的分布）

单轮 6 条不够看，跑了 5 轮（30 个产出，每轮约 25 秒）。**通过 21/30（70%）**。

| 用例 | 通过 | 失败项（实测值） |
|---|---|---|
| coffee-warm | 1/5 | radius-tier：0.625 / 0.75 / 0.625 / 0.625rem（模型稳定给 round） |
| fintech-trust | 5/5 | — |
| brutalist-devtool | 2/5 | primary-chroma-max：0.265 / 0.205 / 0.216（我要 ≤0.03） |
| wellness-calm | 5/5 | — |
| dark-analytics | 3/5 | primary-hue：178.3 ×2（卡在 180 的下边界） |
| editorial-paper | 5/5 | — |

**三类失败全是我自己的期望太窄，不是模型错**，而且有本仓证据：

- 粗野主义主色度 0.205~0.265——本仓自己的 `neo-brutalism` 主色度就是 0.237，我写 0.03 等于要求它变成纯灰，与自家预设打架。上限放到 0.30（仍能抓霓虹级）。
- 咖啡品牌稳定给 0.625/0.75rem——柔和暖色品牌用这个圆角是合理选择，接受 soft|round。
- 数据看板 178.3——差 1.7 度卡在边界，属刀口断言；色相带放到 160–300（青→靛）。

校准后：第 6 轮 6/6、第 7 轮 5/6。第 7 轮那条失败是柔和主题拿到 0.25rem（方角），**保留为红**——那是真不该有的。

校准有没有把门校准废掉？负向测试替我们回答了：它原来靠「1.5rem 跨档」触发，校准后 1.5rem 也算 round，测试立刻红了；改成 0rem 才重新通过。这说明断言仍在判，只是判的是「真错」而非「不合我口味」。

**修复前后的对比**（合计 42 个产出）：纯白表面失败，修复前 2 次、修复后 0 次；对比度 <3 失败，修复前 1 次、修复后 0 次。这两项才是门禁该守的东西。
### 追加（同日，known-bad 机制与一次自我纠正）

机制：采样器 `--keep-failures` 把真实翻车样本收进 `tests/fixtures/ai-themes/known-bad/` 并维护清单；`check:ai-eval` 要求清单里每条**仍然红**（变绿即失败，提示「用例可能被校准过头」），清单为空则不做检查。

负向验证：把一条已经全绿的样本塞进清单 → `check:ai-eval` 退出 1 并打印「known-bad 样本不再红」；清空清单 → 退出 0。机制有效。

但这一轮抓到的 3 条（dark-analytics 0.25、fintech 0.25、dark-analytics 0.25）复核后判定为**合理变体**，不是模型错——方角对深色看板与金融产品都成立。全部删除，清单留空。

**更重要的自我纠正**：上一轮我把咖啡/金融/看板改成「接受 soft|round」，当时觉得是在校准，其实仍是把口味当规格——真实分布显示模型对这三类给的圆角横跨 0.25~0.75，而它们都不是「圆角定义型」提示。本轮除「粗野主义要求方角」外，圆角断言全部移除；round 9 的 4/6 因此复判为 6/6。

教训写在这里：**先用真实分布校准断言，再谈通过率**。否则通过率测的是我的口味，不是模型。现在的断言只剩四类真能判的：色相族/色相带（宽）、背景色度上限、表面不纯黑白、对比度与语义成对、方角（唯一保留的圆角断言）。
### 追加（同日，`--rounds` 一条命令出分布 + 一次真失败）

采样器加了 `--rounds N`：一条命令跑 N 轮，末尾输出「逐用例通过率 + 失败项分布 + 失败检查计数」，明细写进 `.tmp/ai-live/stats.json`。以后改提示词或换模型，前后对比只需一条命令。

**在收窄后的断言下重跑 5 轮（30 个产出）：29/30（97%）**

| 用例 | 通过 | 失败项 |
|---|---|---|
| coffee-warm / fintech-trust / brutalist-devtool / wellness-calm / dark-analytics | 5/5 | — |
| editorial-paper | 4/5 | primary-hue：h=256.7（要求 10..80） |

editorial 那一次是真失败：杂志/纸感主题给了蓝色主色，与「暖纸感」直接冲突。这类漂移正是门禁该抓的，不是口味问题。

**同时暴露一个采样器缺陷**：此前只保留最后一轮样本，第 3 轮的失败样本被第 5 轮覆盖，这条真失败无法收进 known-bad。已改成每轮单独留存（`<case>-r<N>.json`），下一批真失败就能入库。

口径说明：29/30 是**同一批断言下 30 个产出**的通过率；比上一版的 21/30 高，主要来自删掉未经验证的圆角断言，不是模型变好了——这一点必须写清楚，否则会被读成「提示词优化见效」。
### 追加（同日，候选规则进 brief；效果如实标为未证实）

brief 现在由三段组成：候选清单（骨架）、**前 2 套的规则摘要**（圆角语义 / 字重 / 每套最多 3 条 advisory 雷区）、固定硬约束。动机是上一节记的那个真失败——Editorial 主题被做成一抹蓝，而它自己的 advisory 里就写着「不要用高饱和强调色，强调靠字重与留白」。

体积（9 条用例实测）：带候选 938–975 字，无信号 335 字；上限 2600 字，超限自动退化为「候选清单 + 固定约束」，不拿上下文换细节。

单测 5 条：带候选时含雷区与圆角语义、无信号仍给硬约束、显式颜色让位、所有用例不超上限、摘要只展 2 套且 advisory 至多 3 条。端到端单轮 6/6。

**但效果我没能证明**：Editorial 的漂移率约 1/30，要判断「加规则摘要让漂移变少」需要约 100 个产出，那是 100 次调用，我没花。所以这条改动的地位必须写清：**机制已验证（规则确实到达内层调用、体积受控），效果待验证**。

撤除触发条件（先写下来，避免变成永久装饰）：① 后续真实使用出现 advisory 与用户明确要求正面冲突、模型把「建议」当禁令压过用户；② brief 变大导致首字延迟可感知变长；③ 下一批 30 个产出里，advisory 指出的雷区仍被踩。任一条发生，就撤掉规则摘要，只留候选清单。
### 追加（同日，让检索对用户可见）

此前检索与规则对用户完全不可见：用户只看到结果，无从判断「这次踩的是哪套主题的路子」，也就给不了任何反馈。现在工具产出的同一条 metadata 里多带一个 `basedOn`，助手消息的主题卡片下方显示一行：

> 参考起点：Solar Dusk、Mocha Mousse（只取骨架，颜色按你的描述重算）

没有候选时不显示（无信号、或用户显式给了颜色），所以这行不会变成噪音。文案拼接抽成 `utils/ai/based-on.ts` 的纯函数，3 条单测覆盖空值 / 单候选 / 多候选 / 缺 label。

**未做视觉实测**：这行只在一次真实生成之后出现，需要登录态与模型额度，我没有拿你的账号去跑。类型检查、构建、单测都过；要确认观感，你在编辑器里生成一次就能看到。
### 追加（同日，生成结果显示对比度；以及一次提议作废）

上一节原本提议「生成后显示硬约束 N/N 通过」。动手前核实了一遍，**这个提议是错的**：派生断言（圆角档位 / 字距 / 明暗）本身就是从令牌推出来的，再用同一套阈值判它，恒真——显示 6/6 只会给一个假的安心感。所以不做，理由记在这里，免得以后有人又把它捡回来。

改做**对比度**：这是独立测得的。`metadata.contrast` 其实早就在传（`summarizeThemeContrast`），但全仓 grep「contrast」在 `components/editor/ai` 下 0 处命中——这个字段一直是死数据。现在主题卡片下方一行：

- 全绿：`对比度：5 组配对全部达标`
- 有问题：`对比度：1 项建议修（light primary/primary-foreground=2.95 < 2.6）`，边界项与无法判定分开计数

文案抽成 `utils/ai/contrast-caption.ts` 纯函数，4 条单测覆盖：全达标、有失败（含明细数值）、边界与无法判定不混成失败、无报告返回 null（旧消息或模型没走工具）。

视觉仍未实测——同样需要登录态与一次真实生成。
### 追加（同日，「参考起点」的轻量反馈）

上一节让检索可见，这一节让它可反馈：卡片那一行末尾多一个「这几套不相关？」按钮。点击后

- 落 `localStorage["ztheme:ai-shortlist-feedback"]`：上限 50 条，同 slugs + 同判定只更新时间（防刷量淹信号）；
- 发一次 `AI_SHORTLIST_FEEDBACK` 事件（verdict / slugs / count）；
- 按钮变「已记录，谢谢」并禁用。

**刻意不做的三件事**：不建表、不写库、不存 prompt 原文（只存 slugs 与判定）。理由：这是低频弱信号，落库要先解决去重、滥用与隐私，成本远大于收益；而只存 slugs 也能回答「哪几套经常被判定不相关」。

4 条单测：条目形状（确认没有 prompt 字段）、去重只更时间、超上限裁最旧、坏数据当空不崩界面。

**这一节没证明什么**：事件是否真的到达 PostHog 未验证（开发环境 `initPostHog` 直接 return，生产才有 key）；也**没有后端消费方**——本地清单与事件流只是材料，不是 KPI。要让它变成判断依据，得有人（或下次会话）回看这 50 条，而不是把它接到仪表盘上充数。
### 追加（同日，规格卡导出；以及本系列第一次真实交互实测）

编辑器「主题代码」标题右侧多了一个「规格卡」按钮：一键下载 `ztheme-card-<slug>-<日期>.md`。实现分三层，都可测：

- `themeCardFilename`：非法 slug（`../..`、大写）退化成 `custom`，不让路径注入。
- `buildThemeCardMarkdown`：复用 `renderThemeCard`，`source` 固定 derived——未保存的草稿也能导，不必先发布。
- `downloadTextFile`：无 DOM 时返回 false 而不是抛。

**这次做了真实交互实测**（此前几节都写「视觉未实测」）：ego-browser 打开编辑器，验证到三件事——① `/editor` 是 404，真实路由是 `/editor/theme`（可选 catch-all）；② 点「代码」后 `ego_verify` 断言页面含「规格卡」= satisfied；③ 用 `ego_download` 真实点击下载，捕获到文件并读到内容：`# 品牌分发测试（cmwxhda8y…）`、意图句、令牌表、`## 硬约束（脚本可复算）` 全在。

顺带确认：导出的「硬约束」是 `control 圆角档位应为 lg` 这类**派生断言**——由令牌推出、再用同一阈值判它，恒真。这也再次说明为什么不能把它当「N/N 通过」展示，它只适合当规格陈述。
### 追加（同日，AI 接入弹窗补两条地址；截图顺手抓到一处 404）

弹窗原来只给 4 条地址（索引 / 单主题 / 全量令牌 / 清单），**`/rules` 与 `/card` 都不在里面**——而这两条恰恰是给 agent 的「规格」而不是「数据」。补上后 6 行，截图确认渲染正常。

**截图同时暴露一个真 bug**：当编辑器当前 preset 是 `default` 时，三行地址都拼成 `/r/themes/default/...`。实测：

```
404 /r/themes/default
404 /r/themes/default/rules
404 /r/themes/default/card
200 /r/themes/modern-minimal/card
```

也就是说弹窗在默认主题下给出的三条地址**点开全是 404**——这个坑在本次改动之前就存在（「单个主题」那一行早就有），我的两行只是重复了它。修法：只有出现在公开索引里的 slug 才拼进地址，`default` / 未发布草稿 / 索引未加载时一律退化成 `<slug>` 占位。决策抽成 `utils/theme-url.ts` 的纯函数，3 条单测锁住（含「索引未加载也要退化，避免先闪一个 404 再改」）。

**没做修复后的二次点击复核**：Radix 下拉菜单需要真实指针事件，JS `.click()` 不触发；逐次点击到第三步时菜单状态不稳。改成「单测锁决策 + tsc/build 双绿」，比再花几轮点菜单更可靠。

**顺带记一笔 a11y 缺口**（没改）：顶栏那个「更多」触发按钮是纯图标（`MoreVertical`），没有 aria-label，屏幕阅读器只会念成「按钮」。
### 追加（同日，AI 给主题命名建议；方案 A）

问题：AI 生成主题时**不命名**——输出 schema 只有 light/dark，提示词没要求，`applyGeneratedTheme` 只写 styles，保存对话框的 `initialThemeName` 默认空。于是生成完名字仍是原预设名，保存时从零手填。

方案 A（不动主题输出 schema，避免波及 registry/CLI/card/评测）：

- `generateTheme` 的 `inputSchema` 加可选 `suggestedName`（描述里要求 2–8 字、用户语言、不带引号书名号）；
- 系统提示新增第 3 条「Name it」；
- 路由在 `tool-call` 里捕获、在 `tool-result` 时随 `messageMetadata.suggestedName` 发出；
- `sanitizeSuggestedName` 清洗：去包裹引号/书名号、压空白、限 2–16 字、带句读（说明它不是名字）直接丢弃——不编名字；
- store 加 `suggestedThemeName`；`applyGeneratedTheme(styles, name)` 写入；切预设与保存成功后清空；保存对话框 `initialThemeName` 预填，用户可改可清空。

配套口径修正：AI 评测指纹原先只覆盖 `prompts.ts`/`shortlist.ts`，现在把 `lib/ai/generate-theme/tools.ts` 也绑进去（工具描述与输入 schema 同样改变生成行为）；catalog 快照同步加这一项。

**未验证（不假装绿）**：模型是否真的按提示传 `suggestedName`、以及保存框预填的真实观感——两者都需要一次真实生成（登录态 + 额度）。能验证的部分已验：sanitize 的 6 条单测、tsc、build、全量 verify（150 测试）。
### 追加（同日，回复语言：用户语言优先、界面语言兜底）

现状核查：模型只被告知 `Match user's exact language`，而界面 locale（cookie `ztheme-locale`）**从未进入请求**——`app/api/generate-theme`、`lib/ai/**`、`hooks/use-ai*` 里 0 处 locale。于是 `@[modern-minimal]`、`🔆 再暗点` 这类语言特征弱的输入全靠模型猜；另外我加的 brief 是中文写的，理论上会把英文用户的回复往中文拽。

方案 A 落地：

- `utils/ai/reply-language.ts`：先剥掉 @引用 / 十六进制色值 / URL / 数字 / emoji，再判语言——CJK 命中按中文、拉丁词按英文、其余回落界面 locale；`formatReplyLanguageRule` 把它拼成一条可粘贴的规则。
- 路由用 `getLocale()`（服务端读 cookie，**无需改客户端**）拿到 `zh-CN`/`en`，把规则追加进 instructions；界面切语言后下一次生成即生效。
- 提示词第 57 行改成带兜底的版本；`suggestedName` 那条同步改成「用户语言，判不出时用界面语言」；shortlist 块尾部加一句「以上只约束令牌与风格，不决定回复语言」，抵消 brief 中文的偏置。

**实测**（`scripts/probe-reply-language.ts`，默认不发请求，本轮共 6 次调用含两次脚本调整）：

```
√ @[modern-minimal] + 界面中文        → 当前选中的基础主题是 **modern-minimal**，我只应用它…
√ make it warmer and softer + 界面中文 → I'll build a warm, soft theme with cream-tinted surfaces…
```

第一条验证「界面语言兜底」，第二条验证「用户语言优先、不被界面覆盖」——正是方案 A 的两侧。

**边界与未验证**：中英混排输入按中文判（有意，母语更可能按中文读回复）；用户明说「reply in English」时模型会跟随用户指令，规则不禁止；探针不挂工具，所以测的是语言规则本身，真实链路里工具调用后的回复文本没单独验（要真实生成，登录态 + 额度）。
**验证口径**：`npm run verify` 真实退出码 0（tsc / lint / 116 个测试 / check:text / i18n / check:presets /
check:parity / check:aesthetics / check:rules / check:ai-eval / check:catalog / check:lifecycle / check:fonts / check:eol）。
运行 `npm run verify` 时必须用 `set -o pipefail` 或直接看 `$?`——管道接 `tail` 会吞掉失败码，本轮踩过一次。

