# 计划：批次 D（2026-11-29）

范围：锁文件 v2 + `ztheme upgrade --check` + `upgrade --pr`（本地分支）。

- [x] 写 `tests/upgrade.test.ts`（diff / summarize / contrastImpact / localDrift），先看它失败
- [x] 实现 `cli/upgrade.mjs`：纯函数，零依赖
- [x] 写 `tests/cli-upgrade.test.ts`（假站点：漂移 / 无漂移 / 旧锁 / 缺锁 / 缺 --check；--pr 的 dry-run / --force / --write / 无漂移）
- [x] `cli/ztheme.mjs` 接入 `upgrade --check` 与 `upgrade --pr`：读锁、拉站点、diff、按锁定断言重判；--pr --write 建分支并提交
- [x] `init` 锁文件增加 `tokens` 快照，站点返回验证结论时记录 `verifiedOk`/`verifiedAt`
- [x] 更新 `cli/README.md`（§6、命令表、退出码、变更记录 0.0.9 未发布、尚未做）
- [x] 写 `docs/specs/ztheme-upgrade.md`
- [x] `check:catalog` 重新生成并确认一致
- [x] 全量验证：tsc / ESLint / Prettier（新增文件）/ EOL / 文案 / i18n / 267 例测试

## 下一步

- 锁文件 `schemaVersion` 与迁移。
- 自动 push / 开 PR：涉及凭据与远端策略，交给用户。
