import type { Metadata } from "next";
import { getLocale } from "@/lib/i18n";
import { LOCALES, type Locale } from "@/lib/i18n/config";
import type { ExamplePage } from "@/lib/example-pages";
import type { ShowcaseItem } from "@/lib/showcase";
import { SITE } from "@/lib/site";

/**
 * 검색 엔진용 메타데이터.
 * - 언어별 주소: /ko/... · /en/... (검색 엔진이 언어마다 따로 색인). 언어 없는 주소(/guide)는 사람용 — 쿠키·브라우저 언어로 고른다.
 * - canonical은 항상 언어별 주소, x-default는 영어.
 * - 절대 주소는 APP_URL(배포 vars)로 만든다. 없으면(로컬) 상대 주소.
 */
export function siteUrl(): string | null {
  return process.env.APP_URL?.replace(/\/$/, "") || null;
}

export const localePath = (locale: Locale, path: string) => `/${locale}${path === "/" ? "" : path}`;

export function alternates(path: string, locale: Locale): Metadata["alternates"] {
  return {
    canonical: localePath(locale, path),
    languages: {
      ...Object.fromEntries(LOCALES.map((l) => [l, localePath(l, path)])),
      "x-default": localePath("en", path),
    },
  };
}

export const HOME_META = {
  // 제목은 "검색어 | E2P.AI" 형식(다른 페이지는 layout의 template). 설명은 한 문장 — 너무 짧으면 Google이 본문을 잘라 쓴다
  ko: {
    title: `AI 영상 프롬프트 생성기 | ${SITE.name}`,
    description:
      "사진 한 장과 한 줄 요청으로 MiniMax H3·Wan 2.2용 영상 프롬프트를 무료로 만드세요. 로그인 없이 바로 써 볼 수 있습니다.",
  },
  en: {
    title: `Image to Video Prompt Generator | ${SITE.name}`,
    description:
      "Turn one photo and a one-line request into a video prompt for MiniMax H3 or Wan 2.2. Free, and you can try it without signing in.",
  },
} as const;

/** 생성기 모델별 주소(/generate/<slug>): 검색에 공개하는 화면. lib/profile.ts MODEL_SLUGS와 같은 키 */
export const GENERATOR_MODELS = { h3: "MiniMax H3", wan: "Wan 2.2" } as const;
export const GENERATOR_PATHS = Object.keys(GENERATOR_MODELS).map((m) => `/generate/${m}`);

/** 생성기 화면 구조화 데이터: 이동 경로 + 웹 앱 정보 */
export function generatorJsonLd(locale: Locale, slug: keyof typeof GENERATOR_MODELS, description: string) {
  const base = siteUrl();
  if (!base) return null;
  const name = GENERATOR_MODELS[slug];
  const path = `/generate/${slug}`;
  return [
    breadcrumbJsonLd(locale, [
      [SITE.name, "/"],
      [locale === "ko" ? `${name} 프롬프트 생성기` : `${name} Prompt Generator`, path],
    ]),
    {
      "@context": "https://schema.org",
      "@type": "WebApplication",
      name: locale === "ko" ? `${SITE.name} ${name} 프롬프트 생성기` : `${SITE.name} ${name} Prompt Generator`,
      url: `${base}${localePath(locale, path)}`,
      description,
      applicationCategory: "MultimediaApplication",
      operatingSystem: "Web",
      inLanguage: locale,
      isAccessibleForFree: true,
      offers: { "@type": "Offer", price: "0", priceCurrency: "USD" },
      publisher: { "@type": "Organization", name: SITE.name, url: `${base}/` },
    },
  ];
}

/** 공유 카드 공통값 (자식 페이지의 openGraph는 부모 것을 통째로 덮으므로 매번 같이 넣는다) */
export function openGraphBase(locale: Locale): NonNullable<Metadata["openGraph"]> {
  return {
    type: "website",
    siteName: SITE.name,
    locale: locale === "ko" ? "ko_KR" : "en_US",
    alternateLocale: locale === "ko" ? "en_US" : "ko_KR",
    images: [{ url: "/og.png", width: 1200, height: 630, alt: SITE.name }],
  };
}

/** 공개 페이지 메타데이터: 제목·설명 + canonical·hreflang + 공유 카드 */
export async function pageMeta(
  path: string,
  m: Record<Locale, { title?: string; description?: string }>,
): Promise<Metadata> {
  const locale = await getLocale();
  const t = m[locale];
  const full = t.title?.endsWith(`| ${SITE.name}`); // 첫 화면 제목은 이미 완성된 형식
  const ogTitle = t.title ? (full ? t.title : `${t.title} | ${SITE.name}`) : HOME_META[locale].title;
  const description = t.description ?? HOME_META[locale].description;
  return {
    ...(t.title && { title: full ? { absolute: t.title } : t.title }),
    ...(t.description && { description: t.description }),
    alternates: alternates(path, locale),
    openGraph: { ...openGraphBase(locale), title: ogTitle, description, url: localePath(locale, path) },
    twitter: { card: "summary_large_image", title: ogTitle, description, images: ["/og.png"] },
  };
}

/** 이동 경로 구조화 데이터 (검색 결과에 "E2P.AI › 가이드 › MiniMax H3"처럼 표시). items: [이름, 경로] */
export function breadcrumbJsonLd(locale: Locale, items: [string, string][]) {
  const base = siteUrl();
  if (!base) return null;
  return {
    "@context": "https://schema.org",
    "@type": "BreadcrumbList",
    itemListElement: items.map(([name, path], i) => ({
      "@type": "ListItem",
      position: i + 1,
      name,
      item: `${base}${localePath(locale, path)}`,
    })),
  };
}

/** 예시 페이지의 영상 정보 (동영상 검색용). 절대 주소가 필요해서 APP_URL이 없으면 넣지 않는다 */
export function exampleVideoJsonLd(locale: Locale, item: ShowcaseItem, page: ExamplePage) {
  const base = siteUrl();
  if (!base) return null;
  return {
    "@context": "https://schema.org",
    "@type": "VideoObject",
    name: page.seo.title[locale],
    description: page.seo.description[locale],
    thumbnailUrl: [`${base}${item.image}`],
    contentUrl: `${base}${item.video}`,
    uploadDate: `${page.published}T00:00:00+09:00`,
    duration: `PT${page.seconds}S`,
    inLanguage: locale,
  };
}

/** 첫 화면 구조화 데이터 (검색 결과의 사이트 이름·로고). 절대 주소가 필요해서 APP_URL이 없으면 넣지 않는다 */
export function homeJsonLd(locale: Locale) {
  const base = siteUrl();
  if (!base) return null;
  const url = `${base}${localePath(locale, "/")}`;
  return [
    {
      "@context": "https://schema.org",
      "@type": "WebSite",
      name: SITE.name,
      alternateName: [SITE.short, SITE.expansion, "E2P AI"],
      url: `${base}/`,
      inLanguage: locale,
    },
    {
      "@context": "https://schema.org",
      "@type": "Organization",
      name: SITE.name,
      url: `${base}/`,
      logo: `${base}/icon.png`,
    },
    {
      "@context": "https://schema.org",
      "@type": "WebApplication",
      name: SITE.name,
      alternateName: SITE.short,
      url,
      description: HOME_META[locale].description,
      applicationCategory: "MultimediaApplication",
      operatingSystem: "Web",
      inLanguage: locale,
      offers: { "@type": "Offer", price: "0", priceCurrency: "USD" },
    },
  ];
}
