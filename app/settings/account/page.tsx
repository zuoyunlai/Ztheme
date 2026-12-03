import { auth } from "@/lib/auth";
import { db } from "@/db";
import { account as accountTable, session as sessionTable } from "@/db/schema";
import { and, desc, eq, gt } from "drizzle-orm";
import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { SettingsHeader } from "../components/settings-header";
import { DeleteAccountSection } from "./components/delete-account-section";
import { OauthGrantsCard } from "@/components/settings/oauth-grants-card";
import { getMyOauthGrants } from "@/actions/oauth-grants";
import { ProfileSection } from "./components/profile-section";
import { SecuritySection } from "./components/security-section";
import { SessionsSection } from "./components/sessions-section";

export default async function AccountPage() {
  const session = await auth.api.getSession({
    headers: await headers(),
  });

  if (!session) redirect("/editor/theme");

  // 只用来判断登录方式：password 哈希绝不往客户端传
  const accounts = await db
    .select({ providerId: accountTable.providerId, password: accountTable.password })
    .from(accountTable)
    .where(eq(accountTable.userId, session.user.id));

  const hasCredentialPassword = accounts.some(
    (row) => row.providerId === "credential" && !!row.password
  );
  const linkedProviders = accounts.map((row) => row.providerId);

  /**
   * 登录会话在这里服务端读，不走 better-auth 的 /list-sessions。
   *
   * 那个端点挂 freshSessionMiddleware：会话创建超过 24h 就返回 403
   * SESSION_NOT_FRESH，导致「账号页能打开、设备列表永远加载失败」。
   * 而撤销端点不查 freshAge，于是出现「能撤销却看不见」的组合。
   * 服务端直接查本用户的会话，顺便不把 token 下发给浏览器。
   */
  const grantsResult = await getMyOauthGrants();
  const oauthGrants = grantsResult.success ? grantsResult.data : [];

  const sessions = await db
    .select({
      id: sessionTable.id,
      createdAt: sessionTable.createdAt,
      expiresAt: sessionTable.expiresAt,
      ipAddress: sessionTable.ipAddress,
      userAgent: sessionTable.userAgent,
    })
    .from(sessionTable)
    .where(
      and(
        eq(sessionTable.userId, session.user.id),
        gt(sessionTable.expiresAt, new Date())
      )
    )
    .orderBy(desc(sessionTable.createdAt));

  return (
    <div className="space-y-6">
      <SettingsHeader title="账号" description="管理你的账号设置" />
      <ProfileSection
        initialName={session.user.name}
        initialImage={session.user.image ?? null}
        initialEmail={session.user.email}
      />
      <SecuritySection
        hasCredentialPassword={hasCredentialPassword}
        linkedProviders={linkedProviders}
      />
      <SessionsSection currentSessionId={session.session.id} sessions={sessions} />
      <OauthGrantsCard grants={oauthGrants} />
      <DeleteAccountSection />
    </div>
  );
}
