# Ztheme 可复算样例（M0，2026-12-27）

本目录放两个公开样例：一个能通过的主题、一个故意做坏的主题。任何人都可以按下面命令复算，不依赖账号。

> 来源：`public/r/themes/modern-minimal.json`（2026-12-27 的 `modern-minimal` 快照，线上 `/r/themes/modern-minimal` 可核对）。
> 负例只在正例基础上改一行：把 light `--foreground` 改成与 `--background` 同值（`oklch(1.0000 0 0)`），其余不动。
> CLI 自身不算对比度：`check` 会把令牌发给站点 `/r/check`（默认线上 `https://www.ztheme.com.cn`，可用 `ZTHEME_BASE` 指向自托管实例）。

## 正例：`modern-minimal.css`

```bash
npx ztheme-cli@0.0.18 check --file docs/samples/modern-minimal.css --strict
echo "exit=$?"
```

2026-12-27 实测：

```text
docs/samples/modern-minimal.css：检查 15 组配对（站点契约）
CJK 回退：2 条已就绪
对比度全部达标
exit=0
```

## 负例：`modern-minimal-broken-contrast.css`

```bash
npx ztheme-cli@0.0.18 check --file docs/samples/modern-minimal-broken-contrast.css --strict
echo "exit=$?"
```

2026-12-27 实测：

```text
docs/samples/modern-minimal-broken-contrast.css：检查 15 组配对（站点契约）
建议修 1 条：
  × light foreground/background=1.00 < 4.5（正文级）
CJK 回退：2 条已就绪
exit=1
```

要点：负例不是「报错崩掉」，而是按同一份判定明确列出 `light foreground/background=1.00` 不达标，并以 `exit 1` 让 `--strict` 在 CI 里拦住它。模板里本来就是右文字，token 值写错到与底色同色就必然被抓到。

## 仅存于库内的文件如何自行复算

```bash
node cli/ztheme.mjs check --file docs/samples/modern-minimal-broken-contrast.css --strict
```

（仓库根目录执行；与 npm 包同一份 CLI 源码。）

## 同批的可复算检查

- 根 README 的 CLI 版本与默认站点不再漂移：`node scripts/check-cli-version.mjs --strict`
- DSH 分享链接导入冒烟（需要本机装有 `dsh-zhuoer-theme ≥ 0.7.38` 且可访问线上站点）：`npm run check:dsh-import`（说明见 [`docs/deploy/dsh-import-smoke.md`](../deploy/dsh-import-smoke.md)）

> 本轮样例覆盖：主题令牌层的对比度 / CJK 声明回退正负用例。方案里提到的「渲染层 CJK / 主题回归 CI（M1/M2）」尚未实现，不在本目录冒充已交付。
