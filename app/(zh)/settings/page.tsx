import { getCurrentSession } from "@/lib/shared";
import { redirect } from "next/navigation";

export default async function SettingsIndex() {
  const session = await getCurrentSession();

  if (!session) redirect("/editor/theme");

  redirect("/settings/themes");
}
