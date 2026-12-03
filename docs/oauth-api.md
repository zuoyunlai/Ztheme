# OAuth 2.0 API

Ztheme exposes an OAuth 2.0 API so external apps can authenticate users and access their data.

> 示例中的 `ztheme.example.com` 代表你的部署地址，请按实际域名替换。

## Registering an app

Register an OAuth app via the CLI script:

```bash
npx tsx scripts/create-oauth-app.ts \
  --name "My App" \
  --redirect-uris "https://myapp.com/callback" \
  --scopes "themes:read,profile:read" \
  --description "Optional description"
```

This outputs a `client_id` and `client_secret`. The secret is shown once and cannot be retrieved later.

## Authorization flow

Standard OAuth 2.0 Authorization Code flow. PKCE is supported and, when used, must be `S256` (plain is rejected). Requested scopes must be a subset of the scopes registered for the app; a read-only client cannot escalate to `themes:write`. The authorization endpoint always renders a consent page — an authorization code is only issued after the signed-in user explicitly approves.

### 1. Redirect the user to authorize

```
GET https://ztheme.example.com/api/oauth/authorize
  ?client_id=CLIENT_ID
  &redirect_uri=https://myapp.com/callback
  &response_type=code
  &scope=themes:read profile:read
  &state=RANDOM_STRING
```

If the user is not signed in, they'll be shown a sign-in page. After signing in (or if already signed in), they'll see the app name and the requested permissions, and must click **授权** (Approve) before being redirected to your `redirect_uri`:

```
https://myapp.com/callback?code=AUTH_CODE&state=RANDOM_STRING
```

Clicking **拒绝** (Deny) redirects back with `error=access_denied` and the original `state`.

### 2. Exchange the code for tokens

```bash
curl -X POST https://ztheme.example.com/api/oauth/token \
  -d grant_type=authorization_code \
  -d client_id=CLIENT_ID \
  -d client_secret=CLIENT_SECRET \
  -d code=AUTH_CODE \
  -d redirect_uri=https://myapp.com/callback
```

Response:

```json
{
  "access_token": "...",
  "refresh_token": "...",
  "token_type": "Bearer",
  "expires_in": 3600,
  "scope": "themes:read profile:read"
}
```

### 3. Call the API

Pass the access token as a Bearer token:

```bash
curl https://ztheme.example.com/api/v1/themes \
  -H "Authorization: Bearer ACCESS_TOKEN"
```

### 4. Refresh tokens

Access tokens expire after 1 hour. Use the refresh token to get a new pair:

```bash
curl -X POST https://ztheme.example.com/api/oauth/token \
  -d grant_type=refresh_token \
  -d client_id=CLIENT_ID \
  -d client_secret=CLIENT_SECRET \
  -d refresh_token=REFRESH_TOKEN
```

### 5. Revoke tokens

Requires client authentication; only tokens issued to that client can be revoked.

```bash
curl -X POST https://ztheme.example.com/api/oauth/revoke \
  -d token=ACCESS_OR_REFRESH_TOKEN \
  -d client_id=CLIENT_ID \
  -d client_secret=CLIENT_SECRET
```

## Using with Better Auth's genericOAuth

Ztheme works as a provider with Better Auth's `genericOAuth` plugin:

```typescript
// server
import { genericOAuth } from "better-auth/plugins";

export const auth = betterAuth({
  plugins: [
    genericOAuth({
      config: [
        {
          providerId: "ztheme",
          clientId: process.env.ZTHEME_CLIENT_ID,
          clientSecret: process.env.ZTHEME_CLIENT_SECRET,
          authorizationUrl: "https://ztheme.example.com/api/oauth/authorize",
          tokenUrl: "https://ztheme.example.com/api/oauth/token",
          userInfoUrl: "https://ztheme.example.com/api/oauth/userinfo",
          scopes: ["themes:read", "profile:read"],
        },
      ],
    }),
  ],
});
```

```typescript
// client
import { genericOAuthClient } from "better-auth/client/plugins";

const authClient = createAuthClient({
  plugins: [genericOAuthClient()],
});

await authClient.signIn.oauth2({
  providerId: "ztheme",
  callbackURL: "/dashboard",
});
```

## API endpoints

All endpoints require `Authorization: Bearer <access_token>`.

### `GET /api/oauth/userinfo`

OIDC-compatible userinfo endpoint. Returns flat user fields. Requires `profile:read` scope.

```json
{
  "sub": "user_123",
  "name": "Jane Doe",
  "email": "jane@example.com",
  "email_verified": false,
  "picture": "https://..."
}
```

> **邮箱可信度**：当前版本未接入邮件验证，`email_verified` 恒为 `false`。
> 依赖方**不得**把 `email` 当作已验证身份，也不要用它做账号绑定或自动发信。

> 用户可以在 **设置 → 账号 → 已授权的应用** 中查看并撤销授权；
> 撤销后该应用在本账号下的 access/refresh token 立即失效（后台见 `actions/oauth-grants.ts`）。

### `GET /api/v1/me`

Returns the authenticated user's profile. Requires `profile:read` scope.

```json
{
  "data": {
    "id": "...",
    "name": "Jane Doe",
    "email": "jane@example.com",
    "emailVerified": false,
    "email_verified": false,
    "image": "https://..."
  }
}
```

> `email_verified` 与 userinfo 同口径，恒为 `false`（未接邮件验证）。

### `GET /api/v1/themes`

Returns themes owned by the authenticated user, newest updated first. Requires `themes:read` scope.

Query parameters:

| Param | Default | Range |
|---|---|---|
| `limit` | 20 | 1–100 |
| `offset` | 0 | ≥ 0 |

```json
{
  "data": [
    {
      "id": "...",
      "name": "My Theme",
      "styles": { ... },
      "createdAt": "2025-01-01T00:00:00.000Z",
      "updatedAt": "2025-01-01T00:00:00.000Z"
    }
  ],
  "pagination": { "limit": 20, "offset": 0, "total": 1 }
}
```

### `GET /api/v1/themes/:themeId`

Returns a single theme by ID. Only returns themes owned by the authenticated user. Requires `themes:read` scope.

### `POST /api/v1/themes`

Creates a theme for the authenticated user. Requires `themes:write`.

**Contrast gate**: the server runs the same contrast contract as the site gate
(`data/preset-checks.json`). A theme that fails is **not written** — the call returns
`422` with every failing pair, so an agent can read the detail and fix it:

```json
{
  "error": "contrast_failed",
  "message": "对比度不达标，未写入。请调整后重试。",
  "details": {
    "fails": ["light primary/primary-foreground=1.61 < 2.6"],
    "warns": [],
    "unknown": []
  }
}
```

On success: `201` with `{ "data": { "id", "name", "url" }, "contrast": { ... } }`.
Free-plan theme quota exceeded returns `402`.

### `PATCH /api/v1/themes/:themeId`

Updates name and/or styles. Requires `themes:write`. Same contrast gate when `styles` is
present; name-only updates skip it. Only the owner can update — other themes return `404`
(not `403`, so the endpoint cannot be used to probe for private theme ids).

### `GET /api/v1/themes/:themeId/versions`

Lists the version snapshots (newest first). Requires `themes:read`; owner only.

### `GET /api/v1/themes/:themeId/diff?from=1&to=2`

Token-level diff between two snapshots (`scope × token`, stable order). Requires
`themes:read`; owner only.

## Scopes

| Scope | Description |
|-------|-------------|
| `themes:read` | Read the user's saved themes |
| `themes:write` | Create and update the user's themes (write is gated by the contrast contract) |
| `profile:read` | Read the user's profile (name, email, avatar) |

## PKCE support

For public clients (e.g. SPAs, mobile apps), use PKCE by adding `code_challenge` and `code_challenge_method=S256` to the authorize request, then `code_verifier` when exchanging the code.

## Error responses

All error responses follow the OAuth 2.0 spec:

```json
{
  "error": "invalid_token",
  "error_description": "Invalid or expired access token"
}
```
