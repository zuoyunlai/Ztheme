# 面层关系契约（Surface Ladder）

2026-12-01。范围：`data/surface-ladder.json` 单一真源、`utils/surface-ladder.ts` 判定、
`scripts/check-surface-ladder.ts` 门禁、`check:surface` 进 `verify`。不改任何主题的色值。

---

## 1. 为什么要有这东西

ztheme 的面层（`background` / `card` / `popover`）一直是**三个独立绝对值**，彼此之间没有任何
关系约束。对比度门禁（`data/preset-checks.json`）只查「文字压面」这一组配对，一条都不查
「面压面」，于是两类退化可以长期存在且无人发现：

- **倒置**：卡片提亮了，浮层却比卡片更暗。深色主题里这等于浮层沉到页面之下。
- **台阶不可见**：写成了两个不同的色值，明度差小到屏幕上看不出来。

2026-12-01 的实测（42 套预设，脚本见 §8）：深色 **33/41** 套的 `popover` 与 `card` 完全同值
（三层实为两层），9/41 套浅色三层全同，门禁首跑就抓到 t3-chat 的深色浮层 `#100a0e`
压在卡片 `#2c2632` 之下，比页面底色 `#221d27` 还暗。
这些都不是审美问题——是**没有任何东西在守关系**。

## 2. 非目标（写清边界）

1. **不改值域**。面层仍然是绝对色（`utils/theme-presets.ts`），这里只判定关系。
   把面层写成 `color-mix()` / `var()` 会被现有链路静默丢弃：`utils/color-input.ts` 走
   `culori.parse`，解析不了就回退旧值；`utils/dtcg-export.ts` 的 `COLOR_RE` 不认相对表达式；
   DSH 主题只收 `#rrggbb`。
2. **不产颜色、不修数据**。门禁只报告，改不改数据由人决定。
3. **不查对比度**。文字与面的对比度仍归 `check:presets` 与 APCA 那套，两边不互相替代。
4. **不强制方向统一**。浅色主题「卡片比底色亮」与「比底色暗」都合法（前者靠提白抬升、后者靠
   压暗分层），契约只禁止**同一套主题内两段台阶打对台**。

## 3. 契约文件

`data/surface-ladder.json`：

```json
{
  "version": 1,
  "tolerance": 0.008,
  "layers": ["background", "card", "popover"],
  "deviations": [
    { "slug": "catppuccin", "mode": "light", "pair": "card:popover", "status": "accepted", "reason": "…" }
  ]
}
```

| 字段 | 含义 |
|---|---|
| `tolerance` | oklab L 差。0.008 约等于肉眼刚可辨，小于它视为「同一层」 |
| `layers` | 面层链，由底到顶；最少两级 |
| `deviations` | 已声明偏离，见 §5 |
| `version` | 契约版本；改判定语义时递增 |

## 4. 判定规则

对每个预设 × 每个模式，取链上每一级的 oklab L（认 `hex` 与 `oklch`，别的写法记
`unparsable` 告警，**不假装判定过**），然后：

| 规则 | 级别 | 判据 |
|---|---|---|
| `reversal` | error | 相邻两段台阶方向相反（两段都超过容差），且浮层**没有回到页面平面** |
| `dark-sunken` | error | 深色模式下 `card` 比 `background` 更暗（深色抬升只能靠提亮） |
| `invisible-step` | warn | 两个色值不同，但明度差落在容差内 |
| `unparsable` | warn | 令牌读不出明度 |
| `stale-declaration` | warn | 声明了偏离，但已不再命中 |

**平面豁免**：浮层与底色同值（或差在容差内）不算倒置。shadcn 默认就是
`popover == background`，靠边框/阴影分层，这是常规做法而不是层序错误。倒置特指浮层跑到
**卡片另一侧**。

## 5. 声明的生命周期

- `accepted`：设计意图，长期保留，报告里以 `·` 列出（默认不打印，`--list` 才显示）。
- `open`：已确认的缺陷、待改数据，报告里以 `!` 单列。
- 两者都**不阻断**默认门禁；`--strict` 会把 `open` 与所有 `warn` 一起判红。
- 改好了必须删声明，否则报 `stale-declaration`——契约不能变成一张永远对的清单。
- 新预设若刻意破坏关系，必须新增声明并写清理由，否则 `check:surface` 拦下。

## 6. 门禁语义

```bash
npm run check:surface            # 未声明的关系破坏 → exit 1
npm run check:surface -- --strict # 连 open 待修与提示一起判红
npm run check:surface -- --list   # 连 accepted 的设计偏离也列出来
npm run check:surface -- --json   # 机器可读（含 contract / counts / findings）
```

退出码：`0` 通过；`1` 未声明破坏（或 `--strict` 下有待办）；`2` 契约文件读不到或字段非法。
`check:surface` 已接进 `verify`，排在 `check:presets` 之后。

## 7. 接入点

1. **门禁**：`scripts/check-surface-ladder.ts`，判定全在 `utils/surface-ladder.ts`（纯函数）。
2. **单测**：`tests/surface-ladder.test.ts`，含负向用例（倒置必红、平面豁免不误报、
   声明分档、unparsable 不算通过、真实现状无未声明破坏）。
3. **对外**：`GET /r/themes/<slug>/rules` 新增 `surfaces` 字段（`describeThemeSurfaces`），
   每模式给出 `tokens` / `steps`（`pair`、`deltaL`、`level`）/ `verdict`
   （`ladder` / `flat` / `reversed` / `unparsable`）/ 一句话 `note`；内置预设附带该模式
   命中的声明（`declared`，含 `status` 与理由），用户主题只给实测、不伪造声明。
   与门禁共用同一段 `analyzeMode`，端点上看到的关系就是 `check:surface` 判的那件事。
4. **ztheme → DSH 转换器**（`scripts/ztheme-to-dsh.mjs`，`npm run theme:to-dsh -- <slug|URL|json>`）：
   面层覆盖从「无条件覆盖」改成「深色下与阶梯目标
   （base + 4/8/12/16% HSL）差在 2 个百分点内就不覆盖，交给派生」；覆盖之后做**同向修补**，
   把派生层接在作者写过的面后面（深色从卡片、浅色从浮层），写进 `rows` 与 `decisions`。
   同一套规则在两边以不同明度单位表述：仓库里用 oklab（视觉均匀），插件阶梯用 HSL 加法，
   **判据必须与被判对象同单位**。方向口径见 §10。

   真机落地的几个开关（都是可选，默认关闭）：

   | 开关 | 作用 | 为什么需要 |
   |---|---|---|
   | `--tint-white` | 白底（每通道 ≥ 250）混 3% 品牌色相，卡片保持原样 | 纯白贴着亮度顶端，白卡没有向上的空间，浅色下只剩边框分层 |
   | `--aa-shift` | 彩底文字不足 4.5:1 时把品牌色挪到刚好达标 | 插件的 `ensureReadableOn` 在应用时会把白字换成黑字，覆盖赢不过它 |
   | `--on-color=safe` | 彩底文字交给插件按对比度选黑白 | 想优先 AA、不介意黑字时用 |
   | `--profile <name>` | `--apply` 写到哪个 profile | 按 mtime 猜会写进测试 profile，表现是「改了没生效」 |
   | `--render`（`audit:to-dsh`） | 生成几套主题的令牌级对照页 | 不起实例就能看面层关系；**不是真机渲染**，DOM 是画的 |

## 8. 实测与复跑

| 项 | 数字 | 复跑方式 |
|---|---|---|
| 深色 `popover == card` | 33/41 套 | 读 `utils/theme-presets.ts` 算 hex 明度 |
| 浅色三层全同 | 9/41 套 | 同上 |
| 倒置（本门禁，现状） | 2 条，均为 accepted（catppuccin、starry-night），open 0 | `npm run check:surface -- --list` |
| 倒置（首次上线时） | 4 条：2 条 accepted、2 条 open（t3-chat、tangerine，已改数据） | 同上 |
| 台阶不可见（现状） | 0 条 | `npm run check:surface -- --list` |
| 台阶不可见（首次上线时） | 3 条：violet-bloom 浅色浮层、darkmatter 深色两处；均已统一取值 | 同上 |
| 绝对覆盖（改造前）vs 相对阶梯（插件真实引擎） | 深色 9/42 vs 1/42，浅色 30/42 vs 2/42 | 用插件 `buildCustomTokens` 做 A/B |

## 9. 风险与反方

| 风险 | 处置 |
|---|---|
| 把「三层全同」当缺陷误杀 | 同值不判错，只在**两个不同值**却看不出台阶时提示 |
| 浅色方向不统一导致误报 | 只判「两段打对台」，不强制提亮或压暗 |
| 声明变成免死金牌 | `stale-declaration` 逼你删；`open` 在默认门禁里始终可见 |
| 门禁只是报告，没人看 | 接进 `verify`；`open` 若长期不降，`--strict` 可单独跑在夜间巡检 |
| oklab 与 HSL 两套单位打架 | 仓库判定用 oklab，转换器判据用 HSL（与被判的阶梯同单位），两边都写明 |

## 10. 浅色方向：同向修补

ztheme 的浅色惯例是「提白当抬升」（23/41 套卡面比底色亮），DSH 内置浅色主题的阶梯却是
「逐级压暗」。用插件真实引擎做 A/B（改造前的绝对覆盖）：**浅色 30/42 违规，纯相对阶梯 2/42**。
这是两套约定方向相反，不是谁写错了。

**结论：不预设方向，跟随作者。** 转换器在浅色按「作者写过的面」定方向：写了浮层就从浮层
继续，否则从卡片；后面的派生层沿同一侧**逐级**推进（浅色 3/6/9%，上限 0.985、下限 0.5，
贴到上下限就持平而不是回头）。作者写过的面一律不动——浮层比卡片暗可能是刻意（catppuccin 的
灰浮层、starry-night 的米色浮层），契约里已经声明成 accepted。深色相反：浮层沉到卡片之下是
缺陷（`open` 项就是这么来的），一律从底色重铺。

全量核对（42 套 × 2 模式 = 84 个组合，口径是**插件自己的派生引擎**，不是转换器输出的那几个键）：
改造前 32 条未登记的「同一栈两个方向」，改造后 **0 条**，只剩 3 条已知例外：

| 主题 | 现象 | 判定 |
|---|---|---|
| catppuccin 浅色 | 底 → 卡 +0.051、卡 → 浮层 -0.173，之后继续压暗 | 作者自己的反转，契约 accepted |
| starry-night 浅色 | 底 → 卡 -0.051、卡 → 浮层 +0.031，之后继续提亮 | 作者自己的反转，契约 accepted |
| bubblegum 浅色 | HSL 明度 -0.043 起头 | 口径差异：oklab 下是 +0.010 / +0.050，单调 |

复跑：`npm run audit:to-dsh`。反向自证也跑过——把修补拿掉再跑，同一套脚本报
「32 条未登记」并退出 1，说明这个指标确实能抓到「转换器造出来的混合」。

所以剩下来的都不是转换器造出来的：两条是作者的设计，一条是高饱和色下 HSL 明度对不齐。
后者也是为什么修补在浅色只改「派生层」、绝不动作者写过的面——拿 HSL 判方向对高饱和主题
本来就会失真，把影响面限制在派生层，坏也坏不到作者的值上。

不采用的两条路（当初的备选）：浅色交给派生会把白卡压成灰卡；按 DSH 口径改 ztheme 数据会
直接改站点上 42 套主题的外观。两条都在替作者改设计。
