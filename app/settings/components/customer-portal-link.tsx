import { auth } from "@/lib/auth";
import { polar } from "@/lib/polar";
import { cn } from "@/lib/utils";
import { headers } from "next/headers";
import Link from "next/link";

export async function CustomerPortalLink() {
  const session = await auth.api.getSession({ headers: await headers() });

  if (!session?.user.id) {
    return null;
  }

  // Polar 的顾客门户在境内不可访问，且未配置 Polar 时会抛错。
  // 这里一律指向站内的订阅页，保证菜单永远有内容可看。
  let href = "/settings/portal";
  try {
    const result = await polar.customerSessions.create({
      externalCustomerId: session.user.id,
    });
    if (result?.customerPortalUrl && process.env.NEXT_PUBLIC_USE_POLAR_PORTAL === "1") {
      href = result.customerPortalUrl;
    }
  } catch {
    // 忽略：走站内订阅页
  }

  return (
    <Link
      key="customer-portal"
      href={href}
      className={cn(
        "hover:bg-muted flex items-center gap-2 rounded-md px-3 py-2 text-sm font-medium transition-colors"
      )}
    >
      管理订阅
    </Link>
  );
}
