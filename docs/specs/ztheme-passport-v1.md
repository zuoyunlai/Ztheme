# Ztheme Theme Passport 规格（`ztheme.passport/1`，M3，2026-12-27）

> 依据：产品方案 §5.4 / 附录 D；**Q6 已拍板：不做密码学签名**，只做可复算档案（`digest` + `reproduce` + 引擎/来源信息）。未来有企业/市场客户明确要求签发方真实性时，再加可选分离式签名（v2）。

## 1. 命令

```bash
ztheme passport [slug] [--json] [--out FILE] [--lock FILE]
                [--origin preset|user|import|ai-assisted|site-registry]
                [--license SPDX-OR-TEXT] [--attribution TEXT]
                [--ai-model NAME] [--prompt-digest SHA]
```

- 读取本地 `.ztheme/theme-lock.json`（`ztheme init <slug>` 的产物；`--lock` 可改路径/`--dir` 不支持）。
- `slug` 若给出，必须与锁文件 `slug` 一致，否则报错。
- 输出默认写 `.ztheme/passport.json`（`--out` 可改）；`--json` 只打印 JSON（同时仍写文件）；不带 `--json` 打印人类摘要。
- 退出码：成功 0；锁文件缺失/不合法/主题不匹配等错误 → `die`（非零）。
- 只读本地锁文件，**不联网、不读数据库、不传任何数据到站点**。

## 2. 数据来源（如实）

| 字段 | 取自 | 备注 |
|---|---|---|
| `theme.slug` / `label` | lock.slug / lock.label | 缺 label 回落 slug |
| `theme.digest` | lock.themeDigest | 锁定时点主题摘要（不是当前站点的实时值） |
| `theme.lockedAt` | lock.lockedAt | ISO 时间 |
| `origin` | CLI 参数（`--origin`/`--license`/`--attribution`） | 缺省 `site-registry` / `unknown` / `null`：**不编造**许可或来源 |
| `provenance[]` | lock.lockedAt/lock.base → `theme-lock` 条目；`--ai-model`/`--prompt-digest` → 可选 `ai-assisted` 条目 | AI 参与为**用户自愿声明**，站方未验证；只存提示摘要（不存原文） |
| `verification` | lock.result（fails/unknown/assertionFails）、lock.verifiedOk/verifiedAt、lock.lockedAt | `source: "theme-lock-snapshot"`；**不是实时结论**；要最新请重跑 `ztheme verify <slug>` / `check --lock` |
| `digest` | `sha256(JSON.stringify(body))`（body 不含 digest 自身） | 只是内容摘要，**不是签名**；任何人都可重算 |
| `signed` | 固定 `false` | Q6 拍板 |
| `reproduce` | `npx ztheme-cli@0.0.18 verify <slug>` | 公开复算入口（取 CLI 包版本） |

## 3. 样例（字段）

```jsonc
{
  "schema": "ztheme.passport/1",
  "generatedAt": "2026-12-27T07:10:00.000Z",
  "theme": { "slug": "modern-minimal", "label": "留白", "digest": "0123456789abcdef", "lockedAt": "2026-12-27T06:00:00.000Z" },
  "origin": { "type": "site-registry", "upstream": { "license": "Apache-2.0", "attribution": null } },
  "provenance": [
    { "at": "2026-12-27T06:00:00.000Z", "tool": "ztheme-cli", "action": "theme-lock", "detail": "lock modern-minimal from https://www.ztheme.com.cn" },
    { "at": "2026-12-27T07:10:00.000Z", "tool": "ztheme-cli", "action": "ai-assisted", "model": "demo-model", "promptDigest": "sha256:demo", "note": "self-declared by user; not verified by ztheme" }
  ],
  "verification": {
    "source": "theme-lock-snapshot", "checkedAt": "2026-12-27T06:00:01.000Z", "verifiedOk": true,
    "contrast": { "ok": true, "fails": [], "unknown": [] },
    "rules": { "ok": true, "assertionFails": [] },
    "note": "快照来自 .ztheme/theme-lock.json；要最新可复算结论请重新运行 ztheme verify <slug> / ztheme check --lock"
  },
  "signed": false,
  "reproduce": "npx ztheme-cli@0.0.18 verify modern-minimal",
  "digest": "sha256:2409a0d0…"
}
```

## 4. 边界与不做

- 不含跨端移植保真/端口字段（DSH 部分已收窄，仅 M0 兼容口径与冒烟）。
- 不做签名/证书链/吊销；没有「官方认证」含义。
- 不做实时刷新：快照可能落后于站点；护照的 `checkedAt` 与 `source` 字段使这一点可被读懂，不冒充最新。
- 许可证/来源/归属信息由用户提供或写 `unknown`，不从主题内容自动推断。
- 后续接入上架/审核/团队报告时，以 `schema + digest` 为引用锚点（接口预留，不在本轮实现）。

## 5. 本轮验证（2026-12-27）

- 用 `.tmp/passport-fixture/theme-lock.json` 实跑：
  `node cli/ztheme.mjs passport modern-minimal --lock … --out .tmp/render-out/passport.json --license Apache-2.0 --ai-model demo-model --prompt-digest sha256:demo`
  → 生成 `ztheme.passport/1`：`signed:false`、`origin.type=site-registry`、`origin.upstream.license=Apache-2.0`、`provenance` 2 条（theme-lock + ai-assisted）、`verification.contrast.ok=true`、`rules.ok=true`、`verifiedOk=true`、digest `sha256:2409a0d0…`。
- 未做：签名（按 Q6 不做）；未把它接入任何对外页面。

## 6. 回归测试建议（后续补）

- 无锁文件 → 退出非零并提示 `ztheme init`；
- slug 不匹配 → 报错；
- 锁文件缺 result/verifiedOk → 字段仍输出、不崩；
- `--json` 输出可被 JSON.parse 且 `digest` 与重算一致。
