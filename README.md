<div align="center">

# Ztheme

**AI 编程时代可验证的主题层**：设计时生成，提交前验收，升级时不跑偏。为任意 Tailwind + CSS 变量项目生成配色、排版与组件主题，并给出可复算的对比度、规则与 CJK 结论。

</div>

---

## 这是什么

Ztheme 是可自托管的设计系统编辑器与主题库，定位是**可验证的主题层**：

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

### 生产部署必读

生产环境启动时会执行配置体检，缺少必需项会直接退出（日志出现 `[fatal]`），避免带病上线：

| 变量 | 要求 | 说明 |
|---|---|---|
| `DATABASE_URL` | 必须 | 真实 PostgreSQL（`postgres://…`）；生产禁止 PGlite |
| `AUTH_SECRET` / `BETTER_AUTH_SECRET` | 必须 | ≥ 32 字符且不能是示例占位值；用于会话、私有主题令牌与短时链接 |
| `NEXT_PUBLIC_SITE_URL`（或 `BASE_URL`） | 必须 | 对外 HTTPS 地址；sitemap、OG、OAuth 绝对链接与支付宝异步通知都用它 |
| `TRUSTED_PROXY_HOPS` + `TRUSTED_PROXY_CIDRS` | 反代部署必须 | 前面有反代时按层数设置 `Hops`，并用 `CIDRS` 声明可信反代网段；直连部署保持 `0` |
| `UPSTASH_REDIS_REST_URL` + `UPSTASH_REDIS_REST_TOKEN`（兼容 `KV_REST_API_URL` + `KV_REST_API_TOKEN`） | 多实例必须 | Upstash Redis；未配置时限流退化为进程内固定窗口，多实例各自计数 |

### 常用命令

```bash
npm run verify          # 类型、lint、测试（含覆盖率）、契约、许可、AI 端点、a11y 冒烟等 28 道门禁
npm run build           # 生产构建
npm run test            # node:test 单元/集成/组件测试（快速迭代，不带覆盖率门禁）
npm run check:coverage  # 测试 + lib/utils 覆盖率基线门禁（verify 与 CI 使用）
npm run check:a11y-smoke # Playwright + axe 冒烟（首次需 npx playwright install chromium）
npm run check:a11y-themes # 42 套主题 × 亮暗的严格矩阵（同上，需要浏览器）
npm run check:presets   # 42 套预设的对比度与结构门禁
npm run check:verified  # 校验已发布 verified.json 与现算结论一致
```

## CLI（可选）

```bash
# 挑主题、落进项目
npx ztheme-cli@0.0.18 list
npx ztheme-cli@0.0.18 init modern-minimal --dir .
npx ztheme-cli@0.0.18 check --file app/globals.css --rules modern-minimal --strict

# 扫描组件里的硬编码颜色 / 任意尺寸
npx ztheme-cli@0.0.18 audit . --json
```

CLI 默认连接线上站点 `https://www.ztheme.com.cn`；本地开发或自托管部署时用 `ZTHEME_BASE` 覆盖。完整用法见 [cli/README.md](cli/README.md)。

## 在 DSH 里使用 ztheme 主题

已安装 `dsh-zhuoer-theme` 插件时，把 ztheme 主题分享链接粘贴到插件管理面板的输入框，DSH 即可使用这套主题。导入是**单向、只读、免登录**的：插件只抓取 ztheme 的公开 registry 与分享页标题，不会写回 ztheme，也没有账号打通。

版本要求：导入自插件 **0.7.34** 起可用；**当前要求 `dsh-zhuoer-theme ≥ 0.7.38`**（0.7.36 / 0.7.37 的 npm 包缺 `themes.mjs`，安装后插件无法加载，issue #9）。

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

## 主题令牌：边框粗细（Tailwind v4 消费方）

主题除了颜色、圆角、字体、间距与阴影，还带一个公共令牌 **`--border-width`**（默认 `1px`，范围建议 `0–4px`）。它按套写入主题：

- 粗野宣言（neo-brutalism）、焰芯像素（pixel-hellfire）：`3px`
- 泡泡糖（bubblegum）、街机复古（retro-arcade）：`2px`
- 其余预设缺省 `1px`；旧主题 / 旧导出没有这个键时回退 `1px`

它会随 CSS 导出（`:root` 的 `--border-width`）、registry（`cssVars.theme`）、v0 globals 与 DTCG（`dimension`）一起输出。**但 Tailwind v4 没有 `--border-width-*` 主题命名空间**：原生 `border` / `border-2` 是固定像素，不会自动读这个变量，必须在消费方组件里显式引用：

```html
<!-- 跟随主题的基础边框（0.5rem 等主题档位同理；方向边框用 border-t-/border-b-…） -->
<div class="border-[length:var(--border-width)]">…</div>
<div class="border-t-[length:var(--border-width)]">…</div>
<!-- 更粗的强调边框（≥2px）：仅站点提供该派生变量，导出主题可自行定义 -->
<div class="border-[length:var(--border-width-strong)]">…</div>
```

- v4 简写 `border-(length:--border-width)` 等价可用；`border-[var(--border-width)]` 会被编译成 **border-color**，不要这样写。
- `tailwind-merge` 能正确合并任意值写法，`cn()` 里可以直接覆盖 `border` / `border-2`；自定义的 `@utility border-theme` 不被它识别，若用作覆盖请改用任意值写法。
- 生成的 Tailwind v4 主题 CSS 在 `@theme inline` 之后附带了一个便捷 utility：`@utility border-theme { border-width: var(--border-width); }`。
- 站点自身的 `--radius-cta`、`--border-width-strong` 是站点语义扩展（`app/globals.css`），不属于主题必需令牌；你的项目按需定义。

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
