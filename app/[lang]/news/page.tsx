import type { Metadata } from "next";
import { JsonLd } from "@/components/json-ld";
import { LocaleLink } from "@/components/locale-link";
import { getLocale } from "@/lib/i18n";
import { NEWS, monthLabel } from "@/lib/news";
import { breadcrumbJsonLd, pageMeta } from "@/lib/seo";

export async function generateMetadata(): Promise<Metadata> {
  return pageMeta("/news", {
    ko: { title: "새 소식", description: "E2P.AI 웹과 크롬 익스텐션에 새로 생긴 기능과 바뀐 점." },
    en: { title: "What's New", description: "New features and changes in the E2P.AI website and Chrome extension." },
  });
}

export default async function NewsPage() {
  const locale = await getLocale();
  const ko = locale === "ko";
  const months = [...new Set(NEWS.map((n) => n.month))];
  const kind = { web: ko ? "웹" : "Web", extension: ko ? "익스텐션" : "Extension" };
  return (
    <main className="mx-auto w-full max-w-4xl px-4 py-12 md:py-16">
      <JsonLd data={breadcrumbJsonLd(locale, [["E2P.AI", "/"], [ko ? "새 소식" : "What's new", "/news"]])} />
      <h1 className="text-4xl font-bold tracking-[-0.035em] sm:text-5xl">{ko ? "새 소식" : "What's new"}</h1>
      <p className="mt-4 text-lg text-muted">{ko ? "웹과 익스텐션에서 달라진 점입니다." : "Changes to the website and the extension."}</p>

      {months.map((m) => (
        <section key={m} className="mt-12 grid gap-x-10 border-t border-line pt-6 md:grid-cols-[150px_1fr]">
          <h2 className="font-mono text-sm text-muted md:sticky md:top-20 md:self-start">{monthLabel(m, locale)}</h2>
          <ul className="mt-2 md:-mt-6">
            {NEWS.filter((n) => n.month === m).map((n) => (
              <li key={n.title.en} className="border-b border-border py-6 last:border-0">
                <span className={`rounded-full border px-2 py-0.5 text-xs ${n.kind === "extension" ? "border-accent text-accent" : "border-border text-muted"}`}>
                  {kind[n.kind]}
                </span>
                <h3 className="mt-3 text-xl font-bold tracking-tight">{n.title[locale]}</h3>
                <p className="mt-2 leading-relaxed text-muted">{n.body[locale]}</p>
                <LocaleLink href={n.href} className="mt-3 inline-block text-sm font-medium underline decoration-border underline-offset-4 hover:decoration-accent">
                  {n.link[locale]} <span aria-hidden>→</span>
                </LocaleLink>
              </li>
            ))}
          </ul>
        </section>
      ))}
    </main>
  );
}
