# ztheme upgrade：主题锁升级（批次 D 第一刀）

2026-11-29。范围：`ztheme upgrade --check` 与锁文件 v2。`upgrade --pr` 不在本刀内。

## 1. 要解决的问题

`check --lock` 只回答「变没变」：站点 digest 不同就报一句漂移，用户不知道**改了什么**、
**会不会把对比度弄坏**。批次 D 要让升级像依赖升级一样可审：先看到 token diff 与影响，
再决定跟不跟。

## 2. 命令

```
ztheme upgrade --check [--lock <path>] [--strict]
```

- `--lock` 缺省 `.ztheme/theme-lock.json`；锁文件缺失或不可解析 → 退出码 2。
- 不带 `--check` → 退出码 2，提示 `--pr` 尚未提供（不假装支持）。
- `--strict` 时有漂移 → 退出码 1；否则 0。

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
- 参数/锁文件错误为 2；不带 `--check` 不执行任何检查。

## 6. 未做

- `upgrade --pr`：生成本地 patch / 分支，附 diff 与影响，人审后合入。
- 锁文件 `schemaVersion`：先靠字段存在与否兼容。
- 令牌 diff 的语义分组（颜色 / 字体 / 圆角）：当前按令牌名字典序，够用再看。
