# ztheme upgrade：主题锁升级（批次 D）

2026-11-29。范围：`ztheme upgrade --check`、`upgrade --pr` 与锁文件 v2。

## 1. 要解决的问题

`check --lock` 只回答「变没变」：站点 digest 不同就报一句漂移，用户不知道**改了什么**、
**会不会把对比度弄坏**。批次 D 要让升级像依赖升级一样可审：先看到 token diff 与影响，
再决定跟不跟；跟的时候生成一个可审的分支，而不是直接改主分支。

## 2. 命令

```
ztheme upgrade --check [--lock <path>] [--strict]
ztheme upgrade --pr    [--lock <path>] [--file <css>] [--write] [--force]
```

- `--lock` 缺省 `.ztheme/theme-lock.json`；锁文件缺失或不可解析 → 退出码 2。
- 不带 `--check` / `--pr`，或两者同时出现 → 退出码 2（不假装支持）。
- `--strict` 时有漂移 → 退出码 1；否则 0。
- `--pr` 默认 dry-run，只打印将重写的文件、目标分支与对比度影响；`--write` 才执行。
- `--pr --write` 前置条件：锁文件有 `tokens`；工作区干净；`--file` 存在（缺省
  `ztheme/<slug>.css`）。本地 CSS 与锁定令牌不一致时默认拒绝，`--force` 才覆盖。
- `--write` 只做本地分支与提交，不 push、不自动合入。

## 3. 输出契约

无漂移（digest 相同）：

```
无漂移：站点上的 <slug> 与锁定版本一致（digest <hash>）
```

有漂移：

```
漂移：站点上的 <slug> 已更新（锁定 <old>，当前 <new>）
  令牌变化：新增 A / 删除 B / 修改 C
  · light --primary：#111111 → #000000
  ...
  对比度影响：新增问题 N、修复 M、新增无法判定 K
    × <新增的 fail 原文>
    ✓ <已修复的 fail 原文>
    ? <新增的 unknown 原文>
  跟随更新：重跑 ztheme init <slug>；保持现状：忽略此提示。
```

- 令牌差异按 `(mode, token)` 排序；只列真正变化的项。
- 影响按**锁定时记录在 lock.assertions 里的断言**重判站点当前令牌，不拿新主题跟自己比，
  避免「换了断言之后一切照旧」的假绿。
- 新增问题、已修复、新增无法判定分开展示，不给净变化数——净 0 也可能是有问题换成了另一处问题。
- 锁文件没有 `tokens`（旧格式）时只报 digest 漂移并提示重跑 `init`；不从 digest 反推内容。

`upgrade --pr` 在同样的 diff 之后追加：

```
[dry-run] 将重写 ztheme/<slug>.css、更新 .ztheme/theme-lock.json，并创建分支 ztheme/upgrade-<slug>；加 --write 执行。
```

`--write` 成功后：

```
已创建分支 ztheme/upgrade-<slug> 并提交。下一步：git push -u origin <branch>，然后开 PR 人审。
```

分支提交内容：重写后的 CSS、更新后的锁（tokens / themeDigest / lockedAt / result /
verifiedOk / verifiedAt）。`git commit` 的消息包含旧 digest 与新 digest 的前 8 位。

## 4. 锁文件 v2 字段

```json
{
  "slug": "modern-minimal",
  "label": "Modern Minimal",
  "base": "https://…",
  "lockedAt": "…",
  "themeDigest": "…",
  "tokens": { "light": { "primary": "#…" }, "dark": { "primary": "#…" } },
  "verifiedOk": true,
  "verifiedAt": "…",
  "boundary": 2.6,
  "pairs": [],
  "assertions": [],
  "result": { "fails": [], "warns": [], "unknown": [], "assertionFails": [] }
}
```

- `tokens` 是 diff 的唯一依据；`themeDigest` 仍用于快速判「变没变」。
- `verifiedOk` / `verifiedAt` 只在站点 `/rules` 返回 `verified` 时写入；旧站点不伪造。
- 兼容：旧锁文件没有 `tokens` 也能被 `check --lock` 继续使用。

## 5. 验收

- 令牌增删改逐项列出，值与方向正确。
- 按锁定断言重判：制造一个新增对比度失败，必须出现在「新增问题」而不是「修复」。
- 无漂移时 `--strict` 仍为 0；有漂移且 `--strict` 为 1。
- 参数/锁文件错误为 2；不带 `--check` / `--pr` 不执行任何检查。
- `--pr` 默认 dry-run：不改文件、不建分支；`--write` 在干净仓库里建出分支并提交，
  工作区随后干净；本地 CSS 与锁定令牌不一致时拒绝，`--force` 才覆盖。

## 6. 未做

- 锁文件 `schemaVersion`：先靠字段存在与否兼容。
- 令牌 diff 的语义分组（颜色 / 字体 / 圆角）：当前按令牌名字典序，够用再看。
- 自动 push 或开 PR：涉及凭据与远端策略，交给用户。
