import lifecycleJson from "@/data/preset-lifecycle.json";

/**
 * 预设生命周期（切片 F）。
 *
 * 解决的问题：预设一旦改名或合并，旧 slug 会同时打断 registry 消费方、社区分享链接、
 * /r/themes/<id>/rules 的缓存与 CLI 的 ztheme check <slug>。这里只做两件事：
 * - aliases：旧 slug 重定向到主键（不复制令牌）
 * - status/replacedBy：弃用可被查询，且必须给出替代者或理由（由 check:lifecycle 拦）
 *
 * 表里没有条目的 slug 一律视为 active 主键，不需要逐套登记。
 */

export type PresetLifecycle = {
  status?: "active" | "deprecated";
  aliases?: string[];
  replacedBy?: string;
  reason?: string;
};

export const LIFECYCLE = (lifecycleJson as { presets?: Record<string, PresetLifecycle> }).presets ?? {};

/** 别名表。抽成纯函数是为了能用合成表测（当前真实表是空的）。 */
export function buildAliasMap(table: Record<string, PresetLifecycle>): Record<string, string> {
  const map: Record<string, string> = {};
  for (const [slug, entry] of Object.entries(table)) {
    for (const alias of entry.aliases ?? []) map[alias] = slug;
  }
  return map;
}

const ALIAS_TO_SLUG = buildAliasMap(LIFECYCLE);

/** 旧 slug 或主键 → 主键。未知输入原样返回（让下游照常 404）。 */
export function resolveSlug(input: string): string {
  if (LIFECYCLE[input]) return input;
  return ALIAS_TO_SLUG[input] ?? input;
}

export function lifecycleOf(slug: string): Required<Pick<PresetLifecycle, "status">> & PresetLifecycle {
  const entry = LIFECYCLE[slug] ?? {};
  return { status: "active", ...entry };
}

export function isDeprecated(slug: string): boolean {
  return lifecycleOf(slug).status === "deprecated";
}

/**
 * 校验生命周期表与现有主题文件是否自洽（check:lifecycle 与单测共用）。
 * 返回人类可读的问题列表；空数组表示通过。
 */
export function validatePresetLifecycle(
  table: Record<string, PresetLifecycle>,
  slugs: ReadonlySet<string>,
  options: { themeFile?: (slug: string) => string } = {}
): string[] {
  const themeFile = options.themeFile ?? ((slug: string) => slug + ".json");
  const hard: string[] = [];
  const kebab = /^[a-z0-9]+(-[a-z0-9]+)*$/;
  const seenAliases = new Map<string, string>();

  for (const [slug, entry] of Object.entries(table)) {
    if (!slugs.has(slug)) {
      hard.push(slug + "：登记了生命周期，但 " + themeFile(slug) + " 不存在");
    }
    if (entry.status && !["active", "deprecated"].includes(entry.status)) {
      hard.push(slug + "：status 非法 " + entry.status);
    }
    for (const alias of entry.aliases ?? []) {
      if (!kebab.test(alias)) hard.push(slug + "：alias 不是 kebab-case（" + alias + "）");
      if (slugs.has(alias)) hard.push(slug + "：alias " + alias + " 与现有主键冲突");
      if (seenAliases.has(alias)) {
        hard.push(slug + "：alias " + alias + " 与 " + seenAliases.get(alias) + " 重复");
      }
      seenAliases.set(alias, slug);
    }
    if (entry.status === "deprecated") {
      if (!entry.replacedBy && !entry.reason) {
        hard.push(slug + "：deprecated 必须给 replacedBy 或 reason");
      }
      if (entry.replacedBy) {
        if (!slugs.has(entry.replacedBy)) {
          hard.push(slug + "：replacedBy 指向不存在的 " + entry.replacedBy);
        }
        const target = table[entry.replacedBy];
        if (target && target.status === "deprecated") {
          hard.push(
            slug + "：replacedBy 指向的 " + entry.replacedBy + " 也是 deprecated（不做多级跳转）"
          );
        }
      }
    }
  }
  return hard;
}
