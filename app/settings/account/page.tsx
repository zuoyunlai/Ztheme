import { auth } from "@/lib/auth";
import { db } from "@/db";
import { account as accountTable } from "@/db/schema";
import { eq } from "drizzle-orm";
import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { SettingsHeader } from "../components/settings-header";
import { DeleteAccountSection } from "./components/delete-account-section";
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
      <SessionsSection currentSessionId={session.session.id} />
      <DeleteAccountSection />
    </div>
  );
}
