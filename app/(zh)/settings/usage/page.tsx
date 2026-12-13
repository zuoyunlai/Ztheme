import { UsageStats } from "@/app/(zh)/settings/components/usage-stats";
import { getCurrentSession } from "@/lib/shared";
import { redirect } from "next/navigation";
import { SettingsHeader } from "../components/settings-header";

export default async function UsagePage() {
  const session = await getCurrentSession();

  if (!session) redirect("/editor/theme");

  return (
    <div>
      <SettingsHeader title="AI 用量" description="追踪你的 AI 主题生成请求" />
      <UsageStats />
    </div>
  );
}
