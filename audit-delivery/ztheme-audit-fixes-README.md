# Ztheme 审计修复补丁包说明

本目录提供审计修复分支 `trae/agent-fccc657219c79b88` 的 git bundle，用于在无法使用 GitHub 授权卡片时，通过本地仓库导入改动、推送并创建 PR。

## 文件

| 文件 | 说明 |
| --- | --- |
| `/workspace/ztheme-audit-fixes.bundle` | 分支补丁包（77 KB） |
| `ztheme-audit-fixes-README.md` | 本说明 |

- 分支引用：`refs/heads/trae/agent-fccc657219c79b88` → `027ee4a6cdef4e74ae97a705f4b82de61f61a5c9`
- 基线（prerequisite）：`c6978f92ac7dc9d4cad360454576c4e62a405f1f`（当前 `origin/main`）
- SHA-256：`8a8b3c13650a7bfb314990f818031d59761696b5d4a4dc552967ac7c8f5fe578`

提交链（基于当前 main）：

```text
c6978f9 chore(ai): 调整对比度修复注释用字   ← origin/main
0d6b577 feat: update workspace              ← 环境自动提交，bundle 必需
8de0150 feat: update workspace              ← 审计修复第一批
027ee4a fix: 完成审计剩余项 L4/L1/L11/M5     ← 本分支 HEAD
```

> bundle 使用 `main..分支` 生成，因此包含 `8de0150`、`027ee4a`，以及为了让分支从当前 main 连续可达所必需的中间提交 `0d6b577`。接收方本地必须已有 main 的 `c6978f9`（或其后代），否则先执行 `git fetch origin main`。

## 在本地仓库导入

以下命令在**本地 Ztheme 仓库根目录**执行。若本地是浅克隆，先补全历史，避免 bundle 的前置提交被当成浅克隆根：

```bash
# 0. 确保 main 基线存在（c6978f9 或其后代）
git fetch origin main
git cat-file -e c6978f92ac7dc9d4cad360454576c4e62a405f1f^{commit} && echo "baseline ok"
# 如果上一步失败且是浅克隆：
# git fetch --unshallow origin

# 1. 校验补丁包
git bundle verify /workspace/ztheme-audit-fixes.bundle
# 预期：包含 refs/heads/trae/agent-fccc657219c79b88，且需要 c6978f92...

# 2. 从 bundle 取回分支（先放到临时远端引用，避免覆盖同名本地分支）
git fetch /workspace/ztheme-audit-fixes.bundle \
  'refs/heads/*:refs/remotes/bundle/*'

# 3. 检出新分支（bundle 引用不是远端分支，不能用 --track；
#    后续 git push -u 会自动建立上游）
git switch -c trae/agent-fccc657219c79b88 \
  refs/remotes/bundle/trae/agent-fccc657219c79b88

# 如果本地已存在同名分支，可改用：
# git switch trae/agent-fccc657219c79b88
# git reset --hard refs/remotes/bundle/trae/agent-fccc657219c79b88

# 4. 确认提交链与改动
git log --oneline -4
# 027ee4a / 8de0150 / 0d6b577 / c6978f9
git diff --stat origin/main...HEAD
```

## 推送并创建 PR（不合并）

```bash
# 5. 推送分支
git push -u origin trae/agent-fccc657219c79b88

# 6. 创建以 main 为目标的 PR（不合并）
gh pr create \
  --base main \
  --head trae/agent-fccc657219c79b88 \
  --title "fix: 收敛审计 20 项问题（错误契约、迁移、门禁与 actions 分层）" \
  --body-file - <<'PR_BODY'
## 审计结论

审计共 20 项：1 高 / 6 中 / 13 低，均已修复或收敛；无法安全自动处理的项已在审计报告中说明原因与操作步骤。

## 主要修复（按优先级）

### 高

- 统一认证/签名密钥解析；生产运行时缺少密钥直接 fatal；修正 `.env.example` 与 `BETTER_AUTH_URL` 校验。

### 中

- 新增 `db:create-user` CLI；OAuth 登录按钮按运行时配置渲染。
- `BETTER_AUTH_URL` 派生与生产环境校验。
- v1、`/api/v1/me`、`/api/oauth/userinfo`、支付宝 notify 接入限流（429 + `Retry-After`）。
- real-pg 验证固定 PostgreSQL 15。
- actions 剩余只读查询下沉到 service/core，lint 禁止 actions 直接访问数据库。
- AI Provider 改为惰性构造，避免缺密钥时启动失败。

### 低

- 历史错误响应兼容收敛：新增 `legacyJsonError` 过渡期双写，保留 `error` 字段并补齐 `code/message/data/status`；错误契约白名单 20 → 2（仅 RFC 6749 OAuth）。
- billing 表列名 camelCase → snake_case 正式迁移（`0022`），同步 meta 快照，并在真实 PG15 上带数据验证改名不丢数据。
- `check:verified --require-source`、`check:eol --all` 接入 verify/CI，新增 `verify:release` 发版入口。
- 其余许可证、依赖、注释、构建类低风险项逐项处理。

## 门禁与测试

- `npm run verify:full`（Node 24.12.0）：通过（27 道 verify + `next build`）
- 测试：972 通过 / 0 失败
- `tsc --noEmit`：通过
- lint：0 error（1 个历史 warning）
- `next build`：成功
- `npm audit`（含 dev 与 `--omit=dev`）：0 vulnerabilities
- PG15 改名迁移验证（`verify:rename-migration`）：通过，覆盖数据保留、约束/索引重建、改名后新写入与唯一约束

## 上线注意事项

1. L4 列重命名是破坏性契约变更，需要维护窗口：备份 → 预检 → 单事务迁移 → 部署新版本 → 验证 → 恢复流量；回滚需先停新版本，再反向 `RENAME COLUMN` 并恢复约束/索引名。
2. 发版请在完整 git 历史的克隆或 CI（`fetch-depth: 0`）上运行 `npm run verify:release`（`verify:full` + `check:verified --require-source`）；浅克隆下严格模式会按设计失败。
3. OAuth 错误体按 RFC 6749 保持 `error` / `error_description` 原样，不纳入双写。
PR_BODY
```

如果机器上未登录 `gh`，可先执行 `gh auth login`，或在 GitHub 网页上手动创建 PR：源分支 `trae/agent-fccc657219c79b88`，目标分支 `main`，标题和描述使用上面的内容。**不要合并。**

## 注意

- 本补丁包只包含提交对象，不包含远端推送凭证；推送与创建 PR 仍需要接收方自己的 GitHub 权限。
- `0d6b577` 是环境自动提交，虽然不在最初的提交清单里，但它是 `8de0150` 的父提交，缺少它分支无法从当前 main 连续可达。
- bundle 是二进制交付物，不要编辑或重新打包；如校验值不符，请重新获取。
