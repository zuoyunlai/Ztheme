# 邮箱密码注册与验证

## 行为

| 环境 | 邮箱密码注册 | 邮箱验证 | 说明 |
|---|---|---|---|
| 开发 | 默认开启 | 默认关闭 | 本地无邮件服务也能注册 |
| 生产 | **默认关闭** | — | 已有密码账号仍可正常登录 |
| 生产 + `AUTH_ALLOW_PASSWORD_SIGNUP=1` + 邮件 webhook | 开启 | **强制** | 未验证不能建立会话 |
| 生产 + `AUTH_ALLOW_PASSWORD_SIGNUP=1` 但无邮件 webhook | 关闭 | — | 启动日志会明确告警，fail closed |

Google / GitHub OAuth 不受影响；它们的邮箱由 provider 验证。

## 环境变量

```bash
# 生产显式开启邮箱密码注册（默认关闭）
AUTH_ALLOW_PASSWORD_SIGNUP="1"

# 邮件发送 webhook：POST JSON，返回 2xx 即视为成功
AUTH_EMAIL_WEBHOOK_URL="https://mailer.example.com/send"
AUTH_EMAIL_WEBHOOK_TOKEN=""                 # 可选，作为 Bearer token
AUTH_EMAIL_FROM="Ztheme <no-reply@example.com>"

# 开发期可选：显式要求邮箱验证（需要同时配置 webhook）
AUTH_REQUIRE_EMAIL_VERIFICATION="0"
```

## Webhook 协议

Ztheme 向 `AUTH_EMAIL_WEBHOOK_URL` 发送：

```json
{
  "from": "Ztheme <no-reply@example.com>",
  "to": "user@example.com",
  "subject": "验证你的 Ztheme 邮箱",
  "text": "点击链接验证邮箱（1 小时内有效）：\nhttps://...",
  "html": "<p>点击下面的链接验证邮箱（1 小时内有效）：</p>..."
}
```

- 请求头：`content-type: application/json`；配置 token 时带 `authorization: Bearer <token>`。
- 超时：10 秒；非 2xx 或超时会让注册失败并提示“验证邮件发送失败”。
- 部署方把这个 webhook 接到自己的 SMTP / 邮件 API 即可，不引入额外 SDK。

## CAPTCHA（可选）

邮箱密码注册可以叠加 Cloudflare Turnstile 或 hCaptcha。服务端与客户端要同时配置：

```bash
# 服务端
AUTH_CAPTCHA_PROVIDER="turnstile"          # turnstile | hcaptcha
AUTH_CAPTCHA_SECRET_KEY=""
AUTH_CAPTCHA_ALLOWED_HOSTNAMES="ztheme.example.com"  # Turnstile 建议配

# 客户端（注册弹窗）
NEXT_PUBLIC_AUTH_CAPTCHA_PROVIDER="turnstile"
NEXT_PUBLIC_AUTH_CAPTCHA_SITE_KEY=""
```

- 只保护 `/sign-up/email`；Google/GitHub OAuth 不走 CAPTCHA。
- 未配置时完全不加载第三方脚本，注册行为与之前一致。
- Turnstile 会校验 `action=signup`；建议同时配 `AUTH_CAPTCHA_ALLOWED_HOSTNAMES`。
- 服务端配置了但客户端缺 `NEXT_PUBLIC_*`，注册会因缺 `x-captcha-response` 被拒；两套要一起配。

## 邀请制（可选）

配置邀请码后，邮箱密码注册必须在请求 body 里带 `inviteCode`：

```bash
# 服务端：逗号分隔，可复用；改这个值即轮换
AUTH_SIGNUP_INVITE_CODES="ztheme-2026-a,ztheme-2026-b"

# 客户端：显示邀请码输入框
NEXT_PUBLIC_AUTH_INVITE_REQUIRED="1"
```

- 校验在 better-auth `hooks.before` 的 `/sign-up/email` 里完成；失败返回 403，不创建用户。
- 邀请码不会写进用户记录。
- 当前是环境变量白名单，可复用；需要一次性/可撤销邀请码时再迁数据库。
- 服务端配置了但客户端没设 `NEXT_PUBLIC_AUTH_INVITE_REQUIRED`，注册会因缺少邀请码被拒；两边要一起配。

## 限流

- 注册：每 IP **5 次/分钟**（better-auth `rateLimit.customRules`，生产启用）。
- 登录/改密等仍走 better-auth 默认限流。
- CAPTCHA 可选；未配置时仍有邮箱验证 + 每 IP 5 次/分钟限流。

## 相关实现

- 策略：`lib/auth-signup.ts`
- 邮件适配：`lib/email.ts`
- better-auth 接线：`lib/auth.ts`
- 注册弹窗提示：`app/(auth)/components/auth-dialog.tsx`
- 错误中文映射：`lib/auth-messages.ts`
- 测试：`tests/auth-signup.test.ts`、`tests/email.test.ts`
