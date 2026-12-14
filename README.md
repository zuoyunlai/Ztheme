<div align="center">

# Ztheme

**中文可视化设计系统编辑器**：为任意 Tailwind + CSS 变量项目生成配色、排版与组件主题，并给出可复算的对比度、规则与 CJK 结论。

</div>

---

## 这是什么

Ztheme 是一个可自托管的设计系统编辑器与主题库：

- **42 套 shadcn/ui 兼容主题**：亮暗两套 CSS 变量、圆角、字体与图表色。
- **可视化编辑器**：调色、字体、圆角、间距、阴影，实时预览，导出 CSS / JSON / DTCG / 平台令牌。
- **可验证的结论**：WCAG 对比度、规则断言、CJK 回退、真机 a11y 结果同源发布，提供 `verified.json` 与可嵌入徽章。
- **给 agent 的 HTTP 面**：`/llms.txt`、`/llms-full.txt`、`/r/themes/*`，不安装 CLI、不依赖 MCP 也能读。
- **可选 CLI**：`ztheme-cli`，在本地或 CI 检查主题漂移、扫描硬编码颜色、生成 `AGENTS.md`。

## 快速开始

要求：Node.js **>= 24**（CLI 单独支持 Node >= 18）。

```bash
git clone https://github.com/zuoyunlai/Ztheme.git
cd Ztheme
npm install
cp .env.example .env.local   # 按需填写数据库、OAuth、支付等配置
npm run dev                  # http://localhost:3001
```

默认使用本地嵌入式数据库 PGlite，无需额外启动 Postgres。生产环境请把 `DATABASE_URL` 指向真实 PostgreSQL；生产环境禁止使用 PGlite（启动时会明确拒绝）。

### 生产部署清单

1. `DATABASE_URL` 指向 PostgreSQL 15+，并设置强随机 `BETTER_AUTH_SECRET`（`openssl rand -base64 32`）。
2. 设置 `NEXT_PUBLIC_SITE_URL`；`BETTER_AUTH_URL` 留空会自动跟随站点地址，不要保留 localhost。
3. 选择登录方式：配置 Google/GitHub OAuth，或设置 `AUTH_ALLOW_PASSWORD_SIGNUP=1` + 邮件 webhook。
4. 用 `npm run db:create-user <邮箱> <密码> [姓名]` 创建首个账号（生产默认关闭密码注册，OAuth 也未必配置）。
5. 生产环境密钥缺失、仍是示例值、或地址指向 localhost 时，进程会直接退出而不是带病启动。

```bash
npm run db:create-user admin@example.com 'change-me-please' Admin
```

### 常用命令

```bash
npm run verify          # 类型、lint、测试、契约、许可、AI 端点、a11y 冒烟等 27 道门禁（EOL 全量扫描）
npm run verify:full     # verify + 生产构建（发版前跑；verify 本身不含 build）
npm run verify:release  # verify:full + check:verified --require-source（发版前，需完整 git 历史）
npm run build           # 生产构建
npm run test            # node:test 单元/集成/组件测试
npm run check:a11y-smoke # Playwright + axe 冒烟（首次需 npx playwright install chromium）
npm run check:a11y-themes # 42 套主题 × 亮暗的严格矩阵（同上，需要浏览器）
npm run check:presets   # 42 套预设的对比度与结构门禁
npm run check:verified  # 校验已发布 verified.json 与现算结论一致
```

## CLI（可选）

```bash
# 挑主题、落进项目
npx ztheme-cli@0.0.16 list
npx ztheme-cli@0.0.16 init modern-minimal --dir .
npx ztheme-cli@0.0.16 check --file app/globals.css --rules modern-minimal --strict

# 扫描组件里的硬编码颜色 / 任意尺寸
npx ztheme-cli@0.0.16 audit . --json
```

CLI 默认连接 `http://localhost:3001`，用 `ZTHEME_BASE` 指向自托管实例。完整用法见 [cli/README.md](cli/README.md)。

## HTTP 入口

| 入口 | 用途 |
|---|---|
| `/llms.txt` | 给 agent 的轻量主题索引 |
| `/llms-full.txt` | 全量令牌文本 |
| `/r/themes/index.json` | 机器可读的轻量索引（< 8KB） |
| `/r/themes/<slug>` | 单套主题的完整 registry JSON |
| `/r/themes/<slug>/rules` | 规则、断言、APCA、a11y、面层关系 |
| `/r/themes/<slug>/verified` | 已发布的验证结论（schema `ztheme.verified/1`） |
| `/r/check` | 对任意 light/dark 令牌做即时对比度判定 |

## 仓库结构

```text
app/             Next.js App Router 页面与 API/公开端点
components/      编辑器、预览、审计页、UI 组件
utils/           主题、对比度、规则、导出、AI 等纯函数
data/            契约真源（preset-checks、rules、surface-ladder、许可与基线）
scripts/         门禁与生成器（registry、verified、catalog、字体等）
cli/             独立发布的 ztheme-cli（MIT）
tests/           node:test 单元/集成测试
tests-a11y/      Playwright + axe 真机审计
docs/            ADR、规格、预设指南与审计报告
drizzle/         数据库迁移
```

## 质量与验证

- 对比度、规则、CJK 判定都收口在 `utils/*`，CLI 通过 `/r/check` 复用，不复制算法。
- 42 套预设的结论由 `scripts/gen-verified.ts` 发布为 `public/r/verified/*.json`；
  `check:verified` 用完整指纹校验“发布面没有落后于判定管道”。
- `npm run verify` 覆盖类型、lint、测试、契约、许可、溯源、权益、AI 端点、字体、EOL、无障碍冒烟与 42 套主题矩阵等门禁（Playwright 需先 `npx playwright install chromium`）。
- 生产构建、真实 PostgreSQL 迁移与并发测试在 CI 中单独运行。

## 许可证与来源

- 仓库主体：**Apache-2.0**，见 [LICENSE](LICENSE)。
- `cli/` 目录：**MIT**，见 [cli/LICENSE](cli/LICENSE)。
- 本仓库 fork 自 [jnsahaj/tweakcn](https://github.com/jnsahaj/tweakcn)（作者 Sahaj Jain，Apache-2.0），
  并完成中文化、品牌改名、独立维护与本地嵌入式数据库等修改；来源声明见 [NOTICE](NOTICE)。
- 预设的许可与溯源登记在 `data/preset-licenses.json` 与 `data/upstream-palettes.json`。

## 参与贡献

请先读 [CONTRIBUTING.md](CONTRIBUTING.md)。新增或修改主题时，按
[docs/presets/ADDITION-CHECKLIST.md](docs/presets/ADDITION-CHECKLIST.md) 执行，
并确保 `npm run verify` 全绿。
