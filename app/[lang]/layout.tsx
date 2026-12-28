import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { Geist, Geist_Mono } from "next/font/google";
import { AccountMenu } from "@/components/account-menu";
import { LangSwitch } from "@/components/lang-switch";
import { Logo } from "@/components/logo";
import { MobileMenu } from "@/components/mobile-menu";
import { getDictionary, getLocale } from "@/lib/i18n";
import { LOCALES } from "@/lib/i18n/config";
import ads from "@/config/ads.json";
import { HOME_META, localePath, openGraphBase, siteUrl } from "@/lib/seo";
import { FOOTER_LINKS, NAV_MORE, NAV_TOOLS, SITE } from "@/lib/site";
import "../globals.css";

const geistSans = Geist({ variable: "--font-geist-sans", subsets: ["latin"] });
const geistMono = Geist_Mono({ variable: "--font-geist-mono", subsets: ["latin"] });

export async function generateStaticParams() {
  return LOCALES.map((lang) => ({ lang }));
}

export async function generateMetadata(): Promise<Metadata> {
  const locale = await getLocale();
  const home = HOME_META[locale];
  const base = siteUrl();
  const google = process.env.GOOGLE_SITE_VERIFICATION;
  const naver = process.env.NAVER_SITE_VERIFICATION;
  return {
    ...(base && { metadataBase: new URL(base) }),
    title: { default: home.title, template: `%s | ${SITE.name}` },
    description: home.description,
    applicationName: SITE.name,
    openGraph: { ...openGraphBase(locale), title: home.title, description: home.description },
    twitter: { card: "summary_large_image", title: home.title, description: home.description, images: ["/og.png"] },
    // 검색 등록 확인 코드 (Google Search Console · 네이버 서치어드바이저). 공개값이라 vars에 둔다
    ...((google || naver) && {
      verification: { ...(google && { google }), ...(naver && { other: { "naver-site-verification": naver } }) },
    }),
    // 애드센스 사이트 소유 확인 (게시자 ID, 공개값). 광고 스크립트는 광고 칸이 있는 페이지에서만 따로 불러온다
    ...(ads.client && { other: { "google-adsense-account": ads.client } }),
  };
}

export default async function RootLayout({ children }: LayoutProps<"/[lang]">) {
  const locale = await getLocale();
  const t = await getDictionary();
  return (
    <html lang={locale} className={`${geistSans.variable} ${geistMono.variable} h-full antialiased`}>
      <body className="flex min-h-full flex-col">
        <header className="sticky top-0 z-30 border-b border-line bg-bg">
          <div className="mx-auto flex h-14 w-full max-w-6xl items-center gap-3 px-4 md:gap-10">
            <Link href={localePath(locale, "/")} aria-label={SITE.name} className="shrink-0">
              <Logo />
            </Link>
            <nav className="hidden gap-6 text-sm md:flex">
              {[...NAV_TOOLS, ...NAV_MORE.filter((n) => n.key !== "faq")].map((n) => (
                <Link key={n.href} href={localePath(locale, n.href)} className="whitespace-nowrap text-muted transition hover:text-text">
                  {t.nav[n.key]}
                </Link>
              ))}
            </nav>
            <div className="ml-auto shrink-0 whitespace-nowrap">
              <Suspense fallback={<span className="block h-8 w-16" />}>
                <AccountMenu t={t.account} />
              </Suspense>
            </div>
            <MobileMenu
              tools={NAV_TOOLS.map((n) => ({ href: localePath(locale, n.href), label: t.nav[n.key], desc: t.menu[n.key] }))}
              more={NAV_MORE.map((n) => ({ href: localePath(locale, n.href), label: t.nav[n.key] }))}
              locale={locale}
              t={{ open: t.menu.open, close: t.menu.close, language: t.footer.language }}
            />
          </div>
        </header>

        <div className="flex-1">{children}</div>

        <footer className="border-t border-line">
          <div className="mx-auto w-full max-w-6xl px-4 py-12 text-sm">
            <div className="grid gap-10 sm:grid-cols-[1.2fr_1fr_auto]">
              <div>
                <Logo />
                <p className="mt-3 max-w-xs text-muted">{SITE.slogan}</p>
              </div>
              <nav className="grid grid-cols-2 content-start gap-x-6 gap-y-2 text-muted">
                {FOOTER_LINKS.map((l) => (
                  <Link key={l.href} href={localePath(locale, l.href)} className="hover:text-text">
                    {t.footer[l.key]}
                  </Link>
                ))}
              </nav>
              <LangSwitch locale={locale} label={t.footer.language} />
            </div>
            <div className="mt-10 flex flex-col justify-between gap-2 border-t border-border pt-5 text-xs text-faint sm:flex-row">
              <p>{t.footer.tagline}</p>
              <p className="font-mono">© {SITE.name}</p>
            </div>
          </div>
        </footer>
      </body>
    </html>
  );
}
