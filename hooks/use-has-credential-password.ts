"use client";

import { useQuery } from "@tanstack/react-query";

import { getHasCredentialPassword } from "@/actions/account";

/** 账号是否设置了邮箱密码；只在菜单展开时查询，避免每次进页面都打一次库。 */
export function useHasCredentialPassword(enabled: boolean) {
  return useQuery({
    queryKey: ["account-has-credential-password"],
    queryFn: getHasCredentialPassword,
    enabled,
    staleTime: 5 * 60_000,
  });
}
