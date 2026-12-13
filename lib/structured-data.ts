import { SITE_NAME, SITE_REPO, SITE_URL, absoluteUrl } from "@/lib/site";
import type { SiteLocale } from "@/lib/locale-routes";

const ORGANIZATION_ID = `${SITE_URL}/#organization`;

export function organizationJsonLd() {
  return {
    "@context": "https://schema.org",
    "@type": "Organization",
    "@id": ORGANIZATION_ID,
    name: SITE_NAME,
    url: SITE_URL,
    logo: absoluteUrl("/favicon-512.png"),
    sameAs: [SITE_REPO],
  };
}

export function websiteJsonLd(language: SiteLocale = "zh-CN") {
  return {
    "@context": "https://schema.org",
    "@type": "WebSite",
    name: SITE_NAME,
    url: SITE_URL,
    inLanguage: language,
    publisher: {
      "@type": "Organization",
      "@id": ORGANIZATION_ID,
      name: SITE_NAME,
      url: SITE_URL,
    },
  };
}

export function breadcrumbJsonLd(items: readonly { name: string; path: string }[]) {
  return {
    "@context": "https://schema.org",
    "@type": "BreadcrumbList",
    itemListElement: items.map((item, index) => ({
      "@type": "ListItem",
      position: index + 1,
      name: item.name,
      item: absoluteUrl(item.path),
    })),
  };
}

export function themeCreativeWorkJsonLd(input: {
  name: string;
  path: string;
  author?: string | null;
  datePublished?: string | null;
  image?: string;
  language?: SiteLocale;
}) {
  const author = input.author?.trim();
  return {
    "@context": "https://schema.org",
    "@type": "CreativeWork",
    name: input.name,
    url: absoluteUrl(input.path),
    inLanguage: input.language ?? "zh-CN",
    author: author
      ? { "@type": "Person", name: author }
      : { "@type": "Organization", name: SITE_NAME },
    ...(input.datePublished ? { datePublished: input.datePublished } : {}),
    ...(input.image ? { image: input.image } : {}),
  };
}
