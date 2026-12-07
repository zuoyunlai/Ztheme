import { useQuery } from "@tanstack/react-query";

interface GitHubStarsResponse {
  stargazers_count: number;
}

/**
 * 仓库坐标必须显式配置（形如 "owner/repo"）。
 *
 * GitHub 对未登录访问私有仓库直接返回 404，浏览器控制台会把它记成
 * 「Failed to load resource: 404」，且每次挂载都刷一遍。因此没有配置就完全不发请求，
 * 星标数字保持 0（现有 UI 在 0 时本来就不渲染数字）。
 *
 * 用的是 NEXT_PUBLIC_ 前缀：该请求发生在浏览器端。
 */
const REPO = process.env.NEXT_PUBLIC_GITHUB_REPO;

async function fetchGithubStars(repo: string): Promise<GitHubStarsResponse> {
  const response = await fetch(`https://api.github.com/repos/${repo}`);
  if (!response.ok) {
    throw new Error("获取 Star 数失败");
  }
  return response.json();
}

export function useGithubStars() {
  const { data, isLoading, error } = useQuery({
    queryKey: ["github-stars", REPO],
    queryFn: () => {
      if (!REPO) throw new Error("未配置 NEXT_PUBLIC_GITHUB_REPO");
      return fetchGithubStars(REPO);
    },
    enabled: Boolean(REPO),
    staleTime: 60000, // Revalidate at most once per minute
    refetchOnWindowFocus: false,
  });

  return {
    stargazersCount: data?.stargazers_count ?? 0,
    isLoading,
    error: error as Error | null,
  };
}
