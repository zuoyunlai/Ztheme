# Ztheme 全面审计报告

- **审计对象**：`/workspace/Ztheme-z313lbaq`（Ztheme，Next.js 16 App Router + React 19 + TypeScript + Drizzle）
- **审计提交**：`c6978f9`（工作树干净）
- **审计日期**：2026-12-14（Asia/Shanghai）
- **审计性质**：只读评估；除新增本报告外，未修改任何受版本控制的代码或配置
- **运行环境**：Node.js `v22.23.4`、npm `10.9.9`、Linux；仓库 `engines.node >= 24`，CI/Docker 使用 Node 24

## 结论摘要

| 严重程度 | 数量 | 主要方向 |
| --- | --- | --- |
| 高 | 1 | 生产签名密钥守卫与 better-auth 密钥解析分叉 |
| 中 | 6 | 自托管首用户、Auth 地址、认证面限流、PG 版本、分层、AI 配置加载 |
| 低 | 13 | 错误契约、文档漂移、命名一致性、依赖与门禁覆盖 |

整体评价：代码质量与安全基线在同规模项目中属于较高水平——`app/` 无直连数据库、全仓 `app|lib|actions|utils|hooks|db` 无 `any`、无空 `catch`、无 TODO/FIXME，AI/支付/OAuth/SSRF/主题值注入等高风险面都有专门实现与测试。主要风险不在业务代码漏洞，而在**生产部署的密钥/地址/首用户配置**，以及若干门禁覆盖边界。

---

## 1. 架构与目录职责

| 目录 | 文件数 | 代码行数（ts/tsx） | 职责评估 |
| --- | --- | --- | --- |
| `app/` | 125 | 11,267 | 路由/页面/协议层，43 个 route handler、29 个页面；**未发现 `@/db` 直接导入**，分层清晰 |
| `lib/` | 68 | 6,938 | 领域服务、认证、OAuth、支付、AI、限流、环境体检；边界明确 |
| `db/` | 4 | 685 | `index.ts`（懒加载 Proxy）、`schema.ts`、`pglite.ts`、`postgres.ts`，职责单一 |
| `actions/` | 6 | 1,683 | Server Actions；部分函数仍直接写库（见 M5） |
| `utils/` | 99 | 10,920 | 对比度、DTCG、registry、字体、主题校验；体量接近 `lib/`，与 `lib/` 的边界略模糊 |
| `components/` | 263 | 30,217 | UI 与编辑器主体，体量最大，但不属于本次后端审计重点 |
| `tests/` | 224 | — | 单元测试 966 例，覆盖支付、OAuth、AI 配额、并发点赞等 |

架构结论：`app/` 只做协议与展示、数据访问下沉到 `lib/*-service` 的目标基本达成；`db/index.ts` 用 Proxy 统一 PGlite / node-postgres 两种驱动，避免了把 wasm 或 `node:net` 带入 Edge。主要结构性缺口在 `actions/` 未被分层规则覆盖。

---

## 2. 质量门禁实测

`npm run verify` 由 27 条 `npm run` 命令 + `tsc --noEmit` 组成。本次没有一次性执行整条链，而是**逐条执行了全部 27 条组成命令**（与整链等价），并额外执行了类型检查、Lint、测试、生产构建与依赖审计。

| 门禁 | 结果 | 备注 |
| --- | --- | --- |
| `tsc --noEmit` | 通过 | 严格模式 + `noUncheckedIndexedAccess` |
| `npm run lint` | 通过 | 1 条历史 warning（`components/root-shell.tsx:33` 的 `<head>`），0 error |
| `npm run test` | 通过 | 966 例全绿 |
| `check:text` / `i18n:scan:strict` | 通过 | 612 / 388 文件，0 问题 |
| `check:presets` / `check:verified` | 通过 | `check:verified` 在浅克隆下跳过 `source.commit` 可达性校验 |
| `check:error-contract` | 通过 | 依赖 20 个存量裸错误响应白名单（见 L1） |
| `check:surface` / `check:scenes` / `check:parity` / `check:aesthetics` | 通过 | — |
| `check:rules` / `check:ai-eval` / `check:catalog` | 通过 | — |
| `check:licenses` / `check:provenance` | 通过 | 42 套预设许可齐全；2 条高相似命中均已登记 |
| `check:lifecycle` / `check:entitlements` / `check:ai-endpoints` | 通过 | — |
| `check:cli-version` / `check:fonts -- --strict` / `check:cjk-font` | 通过 | — |
| `check:publish-readiness` | 通过 | 仅校验根 LICENSE/NOTICE/README（见 L7） |
| `check:verify-parity` / `check:eol` | 通过 | 27 条清单一致；EOL 只检查变更文件 |
| `check:a11y-smoke` | 通过 | 4 例 |
| `check:a11y-themes` | 通过 | 42 例（每例覆盖亮/暗） |
| `npm run build` | 通过 | Turbopack 生产构建 + `postbuild` 压缩 live-preview |
| `npm audit --omit=dev` | 0 漏洞 | 使用 npmjs registry（镜像不支持 audit） |
| `npm audit`（含 dev） | 3 moderate | 仅 `@svgr/webpack → svgo → css-select → css-what` 开发链（见 L6） |

环境差异与替代说明：

- `npm ci` 在 Node 22 下成功，但输出 `EBADENGINE`（仓库要求 Node ≥ 24）。全部门禁与生产构建在 Node 22 下仍通过；CI 使用 Node 24，因此不据此判定仓库不可用，但**本次结果不代表官方支持环境**。
- Playwright 托管 Chromium 下载在本环境停滞，改用系统 Chrome 157（`channel: "chrome"`）执行同一套 `tests-a11y` 规格；`check:a11y-themes` 以 `A11Y_STRICT=1` 运行。测试代码与断言未改动，但浏览器二进制与 CI 不完全一致。

---

## 3. 发现清单

### 高

#### H1. 生产可带着“示例签名密钥”启动，且 better-auth 与主题令牌使用了不同的密钥优先级

**位置**

- `lib/auth.ts:120-126`（`betterAuth({...})` 未显式传 `secret`）
- `lib/signing-secret.ts:20-25`（`AUTH_SECRET ?? BETTER_AUTH_SECRET`，拒绝占位值）
- `lib/env.ts:45-54`（密钥不可用只记 `error`，不阻断启动）
- `instrumentation.ts:29-32`（`reportEnv()` 只打印，不退出；对比 `:63-71` 的 pglite 守卫会退出）
- `.env.example:66-69`（默认值 `YOUR_BETTER_AUTH_SECRET`，且说明 AUTH_SECRET 可回落到它）

**现状**

两个组件对“用哪个密钥”的判断相反：

```ts
// lib/signing-secret.ts —— 体检与私有主题令牌
const raw = env.AUTH_SECRET ?? env.BETTER_AUTH_SECRET;

// better-auth 内部（node_modules/better-auth/dist/context/create-context.mjs）
const legacySecret = options.secret || env.BETTER_AUTH_SECRET || env.AUTH_SECRET || "";
```

由此产生两条可触发路径：

1. 按 `.env.example` 部署且未替换 `YOUR_BETTER_AUTH_SECRET`（23 字符、公开可猜）。`inspectEnv` 记录一条 error 但进程继续；better-auth 对非默认密钥只打“长度不足”warning，不抛错（仅内置 `DEFAULT_SECRET` 在 production 抛错），于是会话用该占位值签名。
2. 部署者设置强 `AUTH_SECRET`、保留占位 `BETTER_AUTH_SECRET`。体检读到 `AUTH_SECRET` 判定通过、**没有任何 error**；better-auth 却优先使用占位 `BETTER_AUTH_SECRET` 签会话。

**影响**

better-auth 在无状态存储时默认启用 JWE `cookieCache`（`create-context.mjs:48-54`），会话 token 的签名 cookie 与缓存载荷共用同一 secret。密钥已知/可猜时，可构造签名 cookie 与缓存载荷，冒充任意 `userId`，等价于账号接管；邮箱验证、OAuth state 等同样以该 secret 为信任根。私有主题令牌因 `requireSigningSecret` 拒绝占位值而报 500（可用性故障），不构成伪造。

**修复建议**

- `betterAuth({ secret: requireSigningSecret(), ... })`，让会话与令牌只有一套密钥解析。
- 生产环境把 `reportEnv()` 的 error 升级为 fatal（复用 `exitWithFatal`），与 pglite/站点地址守卫一致；至少对“密钥不可用”单独 fatal。
- `.env.example` 不再提供可直接运行的占位值（留空并注释 `openssl rand -base64 32`），避免“复制即部署”。
- 增加启动测试：生产 + 占位密钥必须退出非 0。
- 可选：显式 `session.cookieCache.enabled=false` 缩小爆炸半径，但不能替代强密钥。

---

### 中

#### M1. 全新生产部署没有“首个用户”创建路径，且 OAuth 按钮无条件显示

**位置**：`lib/auth-signup.ts:36-38`、`lib/auth.ts:173-182`、`app/(auth)/components/auth-dialog.tsx:268-291,316`、`scripts/reset-password.ts:47-51`、`README.md`（无生产部署与首用户章节）

**现状**

- 生产默认 `AUTH_ALLOW_PASSWORD_SIGNUP` 关闭；开启还要求 `AUTH_EMAIL_WEBHOOK_URL` 与邮箱验证。
- Google/GitHub 在 `socialProviders` 中始终注册（空 `clientId`/`clientSecret`），登录弹窗也始终渲染这两个按钮，并在页脚提示“请使用 Google 或 GitHub 登录”。
- 没有创建用户的 CLI；`reset-password` 只支持 PGlite 且只改已存在账号。

**影响**

若部署者未配置 OAuth，也没有邮件 webhook，全新实例**无法注册也无法登录**，自托管首启即锁死；配置缺失时点击社交按钮直接报错。登录弹窗实测每次请求触发 4 条 `Social provider google is missing clientId or clientSecret` 警告（本地 dev 日志），生产同样会污染日志。

**修复建议**

- 提供 `npm run db:create-user`（邮箱 + 初始密码，Postgres/PGlite 均可）或“用户表为空时允许首个注册”的例外。
- 服务端读取 OAuth 配置后把 `providers` 传给登录弹窗，未配置则不渲染按钮。
- `socialProviders` 仅在对应 env 齐全时注册。
- README 增加“生产部署：域名、密钥、OAuth/邮件、首个用户”清单。

#### M2. `BETTER_AUTH_URL` 未纳入环境体检，也不会回退到站点地址

**位置**：`lib/auth.ts:15-16`、`lib/env.ts:56-67`、`lib/site.ts:5-8`、`.env.example:44-45`

**现状**

`baseURL` 只认 `BETTER_AUTH_URL ?? BASE_URL ?? http://localhost:3001`；而生产体检只检查 `NEXT_PUBLIC_SITE_URL`/`BASE_URL`，并且不校验 `BETTER_AUTH_URL` 是否为 localhost、是否与站点同源。

**影响**

部署者按推荐只设置 `NEXT_PUBLIC_SITE_URL=https://…`、忘记改示例里的 `BETTER_AUTH_URL=http://localhost:3001` 时：站点地址守卫通过、进程正常启动，但 better-auth 仍以 localhost 做 Origin 校验与回调拼装，登录报 `Invalid origin`、OAuth 回调指向 localhost。

**修复建议**

- `baseURL` 回退链加入 `NEXT_PUBLIC_SITE_URL`。
- 生产环境把 localhost 的 `BETTER_AUTH_URL` 视为 fatal，或与 `SITE_URL` 不同源时给出 error。
- 文档明确三者关系（推荐只配站点地址，Auth 地址自动派生）。

#### M3. 认证后的 API 面缺少限流，写接口与支付回调可被放大利用

**位置**：`app/api/v1/themes/route.ts:18-49,61-125`、`app/api/v1/themes/[themeId]/route.ts:15-28,36-100`、`app/api/v1/themes/[themeId]/versions/route.ts:11-21`、`app/api/v1/themes/[themeId]/diff/route.ts:9-24`、`app/api/v1/me/route.ts:4-21`、`app/api/oauth/userinfo/route.ts:9-34`、`app/api/payments/alipay/notify/route.ts:38-60`

**现状**

限流只覆盖 AI、OAuth token、注册/登录、发布、上传、主题授权码等少数端点。v1 主题 CRUD、版本列表/对比、`/v1/me`、`/oauth/userinfo`、支付宝异步通知都没有自定义限流。

**影响**

- 泄露或滥用的 OAuth Token（Pro 用户无主题上限）可无限创建主题与版本快照，造成存储与 CPU 消耗；`POST /api/v1/themes` 还会在落库前做整套对比度计算。
- `userinfo`/`me` 可被高频调用打满数据库。
- `alipay notify` 在验签前就要读最多 64KB 请求体并做 RSA 校验，匿名请求即可消耗 CPU（虽然不能伪造授权）。

**修复建议**

- 统一接入 `lib/rate-limit.ts`：按 `userId`/token 维度，写操作更严格（如 30/min），读操作宽松（如 120/min）。
- `notify` 增加 IP/全局桶与“验签失败计数”；失败响应保持简洁。
- 在 `check:ai-endpoints` 同类门禁中登记“所有认证/回调端点必须显式限流或说明豁免”。

#### M4. 三套 PostgreSQL 大版本并存：PGlite、CI 的 PG 19 beta、生产的 PG 15

**位置**：`package.json:145`（`@electric-sql/pglite ^0.6.0`）、`package.json:166`（`embedded-postgres ^19.0.0-beta.20`）、`docker-compose.yml:32`（`postgres:15-alpine`）、`.github/workflows/ci.yml:178-198`（`verify:real-pg`）

**现状**

本地/测试默认 PGlite 0.6.x（内置 Postgres 版本与 15 不同）；真实 PG 测试使用 `embedded-postgres` 19.0.0-beta.20；生产 compose 固定 PG 15。

**影响**

事务隔离、锁等待、执行计划、排序规则等差异只会在生产暴露；`verify:real-pg` 验证的是 beta 版 PG，而不是生产版本；“真实 PG 通过”不能直接推导出“PG 15 通过”。beta 依赖本身也带来升级/供应链风险。

**修复建议**

- CI 的 real-pg 任务改为 `services: postgres:15`，或把 `embedded-postgres` 锁定到 15.x。
- 在文档中标注 PGlite 内置 major 与生产差异，升级生产大版本前做双版本回归。
- 长期可考虑在 `verify:real-pg` 矩阵中跑 15 + 目标升级版本。

#### M5. `actions/` 仍直接写库，分层门禁只覆盖 `app/`

**位置**：`eslint.config.mjs:107-129`（规则 `files: ["app/**/*.{ts,tsx}"]`）、`actions/themes.ts:232`、`actions/community-themes.ts:390-408,691`、`actions/account.ts:77`

**现状**

`app/` 已做到零 `@/db` 导入；但 `actions/` 中仍有直接 `insert/delete/transaction`，社区发布（主题行 + 标签行 + 失败回滚）、fork、账号清理等业务事务写在 action 内。仓库同时存在 `lib/theme-service.ts`、`payment-service.ts` 等服务层，形成两套数据访问风格。

**影响**

分页、可见性、配额、错误口径可能在 action 与 service 之间分叉；服务层测试覆盖不到 action 内的事务细节；后续若增加 v1/CLI 复用，需要复制逻辑。

**修复建议**

- 把社区发布/取消发布、fork、账号清理下沉到 `lib/*-service.ts`，action 只做鉴权与结果映射。
- 或把 `no-restricted-imports` 扩展到 `actions/**`，对确需直连的文件做显式白名单并注释原因。
- 为下沉后的服务补并发/回滚测试。

#### M6. 国产 AI Provider 在模块加载期抛错，与“避免阻断构建”的注释不一致

**位置**：`lib/ai/providers.ts:98-123`（`buildDomesticModels()` 在 `:103-107`、`:121-123` 抛错；`:108-111` 注释称不在模块加载期抛错）

**现状**

缺 `AI_API_KEY` 只告警；缺 `AI_BASE_URL` 或模型名则在模块加载期直接 `throw`。`myProvider` 在模块顶层构造，Next 在生产构建/进程加载路由模块时会执行到这里。

**影响**

`AI_PROVIDER=custom`（或 `doubao` 等）配置不全时，表现为 `next build` 失败或进程加载失败，而不是仅 AI 路由返回 500；自托管者看到的是构建/启动错误，排查成本高。与注释声明的行为不一致。

**修复建议**

- 改为惰性工厂：首次请求时构造并抛出可读错误，或把校验集中到 `lib/env.ts` 的启动体检并 fatal。
- 保留“缺 key 可启动、AI 功能不可用”的降级语义。
- 增加“缺少 AI_BASE_URL 时构建仍成功”的回归测试。

---

### 低

#### L1. 统一错误契约仍存在纯文本 500 与 20 个裸错误白名单

**位置**：`lib/error-response.ts:59-60`、`scripts/check-error-contract.mjs:29-53`

**影响**：4xx 返回 JSON `{ error, message, status }`，未预期异常返回纯文本“服务器内部错误”；v1/支付/registry 等 20 个文件仍直接 `Response.json({ error })`。Agent/CLI 客户端无法用同一套解析处理所有错误。

**建议**：500 也返回 JSON 错误体；把白名单收敛为“版本化错误格式”并给出迁移期；门禁只允许减少不允许新增（现规则已如此）。

#### L2. `NEXT_PUBLIC_SITE_URL` 为空字符串时分享链接会变成相对路径

**位置**：`app/(zh)/settings/components/theme-card.tsx:117-121`

**影响**：Docker 构建参数默认空串时，`process.env.NEXT_PUBLIC_SITE_URL` 被内联为 `""`，`??` 不会回退到 `window.location.origin`，复制出的链接是 `/themes/...`，脱离当前站点后不可用。同一仓库其他位置使用 `||`，行为不一致。

**建议**：改为 `process.env.NEXT_PUBLIC_SITE_URL || window.location.origin`，或构建时剥离空值。

#### L3. 注释与实现漂移

**位置**：`db/schema.ts:117-121`（仍称免费额度计数器是 `user.ai_requests_used`，该列已在迁移 0018 删除）、`lib/entitlements.ts:17-18`（正确说法：`user.ai_requests_used` 只记历史，不参与判定）、`app/api/theme-access/route.ts:57`（注释写“每次 GET”，实际是 POST）

**影响**：新维护者按注释查列会扑空，配额逻辑理解成本上升。

**建议**：删除/改写过期注释，并在 schema 变更 PR 中同步检查引用。

#### L4. `subscription`/`paymentOrder` 的列名混用 camelCase 与 snake_case

**位置**：`db/schema.ts:170,194,226,234,243,256`

**影响**：其余表统一 snake_case，这两张表为 camelCase（Drizzle 会加引号）。手写 SQL、导出、对账脚本必须精确引用 `"createdAt"`/`"userId"`，容易出错；跨库迁移/重命名成本更高。

**建议**：在一次性迁移中统一为 snake_case；或在 schema 注释中明确“此二表为历史命名，禁止手写未加引号的 SQL”。

#### L5. `cuid` 已废弃，ID 生成依赖非加密随机

**位置**：`package.json:109`、`npm ci` 输出的 deprecation warning

**影响**：`cuid@3` 官方建议迁移 `@paralleldrive/cuid2`；主题/版本/用量 ID 可预测。当前所有读写都带 `userId` 归属校验，未构成越权，但属于供应链与长期维护风险。

**建议**：迁移到 `cuid2`/`crypto.randomUUID()`；若保留，需在安全评审中说明“ID 非机密”。

#### L6. 开发依赖存在 3 个 moderate 漏洞（生产依赖为 0）

**位置**：`package.json:152`（`@svgr/webpack ^8.1.0`）、`next.config.ts:82-88`（webpack SVG 规则）；`npm audit` 链路 `@svgr/webpack → svgo → css-select → css-what`

**影响**：仅构建期处理 SVG 时可达，运行时不加载；但 CI/开发机处理不可信 SVG 时仍有风险。

**建议**：升级 `@svgr/webpack`/`svgo` 到修复版本；CI 增加 `npm audit --omit=dev` 作为硬门禁，完整 audit 作为告警。

#### L7. 许可证门禁未覆盖 `cli/` 的 MIT 边界

**位置**：`scripts/check-publish-readiness.mjs:137-171`（仅根 `LICENSE`、`NOTICE`、README 来源声明）、`scripts/check-preset-licenses.mjs`（仅主题预设）、`cli/LICENSE`、`cli/package.json`

**现状（人工核验）**：根 `LICENSE` 为 Apache-2.0，`cli/LICENSE` 为 MIT，`cli/package.json` `"license": "MIT"`，根 `NOTICE` 保留上游 tweakcn 来源与修改声明，字体 OFL 文件与 `docs/legal/` 齐全——**未发现实际违规**。

**影响**：目前“根 Apache-2.0 + cli MIT 不混改”只靠约定，门禁不校验；若有人把 Apache 头文件复制进 `cli/` 或误改 `cli/LICENSE`，不会失败。

**建议**：扩展 `check:publish-readiness`：断言 `cli/LICENSE` 含 MIT、`cli/package.json` license=MIT、`cli/**` 不含 Apache 许可头；并在 `NOTICE`/README 中明确 cli 独立许可范围。

#### L8. AI 请求 schema 仍保留多处 `passthrough()`

**位置**：`lib/ai/request-schema.ts:46,72,86,89`

**影响**：未知字段会原样保留并进入后续转换链；当前消费方只读已知字段，风险有限，但与“输入白名单”目标不一致，未来新增转换器时可能意外放大。

**建议**：除确实需要透传的 provider metadata 外，改为 strict/strip；对保留项写明理由。

#### L9. OAuth 授权端点的 CSRF 可信来源包含请求自身 Host

**位置**：`app/api/oauth/authorize/route.ts:102-113`

**影响**：可信集合包含 `req.nextUrl.origin`。浏览器 Origin 不可伪造，实际利用门槛高；但若反向代理未清洗 Host，防御纵深弱于固定 `SITE_URL`。

**建议**：可信来源只取配置的站点地址 + 显式 `AUTH_TRUSTED_ORIGINS`；Host 派生值仅用于开发环境。

#### L10. 长期令牌数量检查非原子

**位置**：`app/api/theme-access/route.ts:54-70`、`lib/theme-access-db-token.ts:34-42`

**影响**：并发请求可同时通过“有效令牌 < 20”检查，短暂超过上限。令牌本身随机且可吊销，影响限于配额与表体积。

**建议**：在插入事务内用 `select count(*) ... for update` 或数据库约束/唯一序号控制。

#### L11. 门禁覆盖边界：`verify` 不含生产构建，部分检查在浅克隆/增量场景降级

**位置**：`package.json:26`、`.github/workflows/ci.yml:126-151`（独立 build job）、`scripts/check-verified.ts`（浅克隆跳过 `source.commit`）、`scripts/check-eol.mjs`（只查变更文件）

**影响**：本地 `verify` 全绿不等于 `next build` 通过；本次实测构建通过，但历史上曾有“类型/门禁全绿、构建失败”的类别。浅克隆下来源校验被跳过，证据链弱于 CI。

**建议**：本地提供 `verify:full = verify + build`（pre-push 已可用）；文档明确“发版前必须跑构建”；CI 保持 fetch-depth 0。

#### L12. `.env.example` 的 AI 段存在损坏行与未使用变量

**位置**：`.env.example:82-87`

**影响**：`# AI_THINKING="on""YOUR_GOOGLE_API_KEY"` 是明显的拼接错误；`GROQ_API_KEY` 在代码中无任何引用（全仓 grep 无消费方），会误导部署者。另 `:42-43` 的 “If ommited, the default will be used” 与 better-auth 生产抛错行为不符。

**建议**：修正为 `# AI_THINKING=on`，删除 `GROQ_API_KEY` 或实现支持；改写密钥注释为“缺失时生产启动失败”。

#### L13. v1 主题写入在 schema 校验前先做对比度计算

**位置**：`app/api/v1/themes/route.ts:78-98`（`:84` 直接 `as ThemeStyles`）

**影响**：未经 Zod 校验的对象先进入 `summarizeThemeContrast`；畸形样式可能得到 422“对比度不达标”而不是 400“结构非法”，也可能触发未预期异常变成 500。CPU 消耗在 64KB 体积上限内可控。

**建议**：先跑 `themeStylesSchema` 得到 400，再做对比度判定；对比度失败保持 422 语义。

---

## 4. 优先处理清单

| 优先级 | 项 | 理由 | 建议动作 |
| --- | --- | --- | --- |
| P0 | H1 | 生产可能用公开占位密钥签会话，存在账号接管路径 | `betterAuth` 显式 `secret` + 生产 fatal + 去掉示例占位值 + 启动测试 |
| P1 | M2 | 最常见自托管误配，直接导致登录/OAuth 不可用 | 派生 `baseURL` + 生产校验 localhost 并 fatal |
| P1 | M1 | 全新生产实例可能无任何登录途径 | 首用户 CLI/例外 + 条件渲染 OAuth 按钮 + 部署文档 |
| P1 | M3 | 认证后的写接口与支付回调可被放大利用 | v1/userinfo/notify 接入限流并纳入门禁 |
| P2 | M4 | “真实 PG 通过”验证的不是生产 PG 15 | CI real-pg 固定 15.x；文档标注 PGlite major |
| P2 | M5 | 分层规则存在盲区，业务事务散落 action | 下沉服务或扩展 lint 规则 |
| P2 | M6 | 配置缺失导致构建/启动失败而非局部降级 | 惰性 provider + 启动体检 |
| P2 | L2 | 分享链接在 Docker 默认配置下不可用 | `??` 改 `||` |
| P2 | L7 | 许可证边界只靠约定 | 扩展 publish-readiness 校验 |
| P3 | L1/L3/L4/L5/L6/L8/L9/L10/L11/L12/L13 | 可维护性、依赖与门禁覆盖 | 纳入常规迭代或专项清理 |

---

## 5. 已确认的良好实践

- `app/` 零 `@/db` 直连；`db/` 只有 4 个文件，PGlite 与 Postgres 边界清晰。
- 全仓 `app|lib|actions|utils|hooks|db` 无 `any`、无空 `catch`、无 TODO/FIXME；`tsc` 严格模式通过。
- SSRF 防护（`lib/safe-fetch.ts`）包含协议白名单、DNS 解析后公网地址校验、连接固定 IP、逐跳重定向校验。
- 主题值注入防护（`utils/theme-value-guard.ts`）拒绝 `; { } < > \ @ url( expression(`，a11y 页面与 registry 导出共用。
- 支付授予订阅使用用户级 advisory lock + 订单行锁，金额由服务端订单计算并逐单校验；退款有确定性请求号与状态条件更新。
- OAuth 授权码/令牌只存哈希、客户端密钥 bcrypt、PKCE 使用 `timingSafeEqual`、redirect_uri 精确匹配。
- 限流后端不可用时对 AI/OAuth fail-closed、对其他端点 fail-open，有明确区分。
- 42 套预设许可台账、来源审计、字体 OFL、根 LICENSE/NOTICE 均通过门禁与人工核验。

---

## 6. 审计限制与副作用说明

1. 本环境 Node 为 22，仓库要求 ≥ 24；门禁与构建虽全部通过，但结论不等同于官方 Node 24 环境。
2. Playwright 托管 Chromium 下载失败，a11y 两门改用系统 Chrome 157 执行同一规格；浏览器二进制与 CI 不一致。
3. `npm run verify` 未作为单条命令执行，而是逐条执行其 27 个组成命令；另单独执行了 `tsc`、`lint`、`test`、`build`。
4. 为运行门禁执行了 `npm ci`、`generate-theme-registry` 与 `build`，生成物（`node_modules/`、`.next/`、`public/r/themes`、`reports/`、`.pglite/`）均被 `.gitignore` 忽略；`npm ci` 的 `prepare` 曾写入 `core.hooksPath=.githooks`，已在审计结束前恢复为未设置。
5. 本报告为静态审计 + 门禁实测，未做渗透测试、未连接生产数据库、未触发真实支付。
