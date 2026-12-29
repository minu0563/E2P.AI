import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { CopyPrompt } from "@/components/example-view";
import { JsonLd } from "@/components/json-ld";
import { LocaleLink } from "@/components/locale-link";
import { EXAMPLE_PAGES } from "@/lib/example-pages";
import { getDictionary, getLocale } from "@/lib/i18n";
import { breadcrumbJsonLd, exampleVideoJsonLd, pageMeta } from "@/lib/seo";
import { SHOWCASE, examplePath, tryHref } from "@/lib/showcase";
import { trialVisible } from "@/lib/trial-visible";

type Props = { params: Promise<{ slug: string }> };

async function load(params: Props["params"]) {
  const { slug } = await params;
  const item = SHOWCASE.find((x) => x.slug === slug);
  const page = item && EXAMPLE_PAGES[item.id];
  if (!item || !page) notFound();
  return { item, page };
}

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { item, page } = await load(params);
  const { title, description } = page.seo;
  const meta = await pageMeta(examplePath(item), {
    ko: { title: title.ko, description: description.ko },
    en: { title: title.en, description: description.en },
  });
  // 공유 카드에는 이 예시의 시작 이미지
  return { ...meta, openGraph: { ...meta.openGraph, images: [{ url: item.image }] }, twitter: { ...meta.twitter, images: [item.image] } };
}

/** 예시 하나. 검색·공유 링크로 들어온 사람이 본다 (/examples에서 누르면 같은 내용이 팝업으로 열린다) */
export default async function ExamplePage({ params }: Props) {
  const { item, page } = await load(params);
  const locale = await getLocale();
  const t = (await getDictionary()).home.showcase;
  const trial = await trialVisible();
  const all = locale === "ko" ? "예시" : "Examples";
  const title = page.seo.title[locale];
  const thumb = "h-16 rounded object-cover";
  return (
    <main className="mx-auto w-full max-w-6xl px-4 py-8 md:py-12">
      <JsonLd data={breadcrumbJsonLd(locale, [["E2P.AI", "/"], [all, "/examples"], [title, examplePath(item)]])} />
      <JsonLd data={exampleVideoJsonLd(locale, item, page)} />
      <LocaleLink href="/examples" className="text-sm text-muted hover:text-text">
        <span aria-hidden>←</span> {all}
      </LocaleLink>
      <h1 className="mt-4 text-3xl font-bold tracking-[-0.035em] sm:text-4xl">{title}</h1>
      <p className="mt-3 text-sm text-muted">MiniMax H3 · {locale === "ko" ? `${page.seconds}초` : `${page.seconds} seconds`} · {item.wide ? "16:9" : "9:16"}</p>

      <div className="mt-7 grid gap-8 lg:grid-cols-[auto_minmax(0,1fr)]">
        <video
          src={item.video}
          poster={item.image}
          autoPlay
          muted
          loop
          controls
          playsInline
          aria-label={`${item.title[locale]} ${t.video}`}
          className={`rounded-lg bg-black object-cover ${item.wide ? "aspect-video w-full lg:w-[720px]" : "mx-auto aspect-[9/16] h-[62dvh] lg:h-[680px]"}`}
        />
        <div>
          <div className="flex gap-2">
            {/* eslint-disable-next-line @next/next/no-img-element -- 정적 예시 이미지 */}
            <img src={item.image} alt={`${item.title[locale]} ${t.image}`} className={thumb} />
            {/* eslint-disable-next-line @next/next/no-img-element -- 정적 예시 이미지 */}
            {item.imageEnd && <img src={item.imageEnd} alt={`${item.title[locale]} ${t.imageEnd}`} className={thumb} />}
          </div>
          <h2 className="mt-5 text-xs text-muted">{t.request}</h2>
          <p className="mt-1 text-lg leading-snug font-semibold">{item.request[locale]}</p>
          <div className="mt-5 grid gap-2">
            <a href={tryHref(item, locale, trial)} className="btn justify-center bg-accent px-4 py-3 text-sm text-accent-fg hover:opacity-90">
              {t.try} <span aria-hidden>→</span>
            </a>
            <CopyPrompt prompt={item.prompt} t={t} className="btn justify-center border border-border px-4 py-2.5 text-sm hover:border-line" />
          </div>
          <dl className="mt-7 grid gap-4 text-[15px] leading-relaxed">
            {([["notePrompt", page.notes.prompt], ["noteResult", page.notes.result], ["noteTip", page.notes.tip]] as const).map(([k, v]) => (
              <div key={k}>
                <dt className="text-xs text-muted">{t[k]}</dt>
                <dd className="mt-1">{v[locale]}</dd>
              </div>
            ))}
          </dl>
        </div>
      </div>

      <h2 className="mt-12 text-xl font-bold tracking-tight">{t.prompt}</h2>
      <pre className="mt-3 rounded-lg bg-surface p-4 font-mono text-[12.5px] leading-relaxed whitespace-pre-wrap text-muted sm:p-5">{item.prompt}</pre>
      <p className="mt-3 text-xs text-faint">{t.note}</p>

      <h2 className="mt-14 text-xl font-bold tracking-tight">{t.more}</h2>
      <ul className="mt-4 grid grid-cols-3 gap-3 sm:gap-4">
        {SHOWCASE.filter((x) => x !== item && EXAMPLE_PAGES[x.id])
          .slice(0, 3)
          .map((x) => (
            <li key={x.id}>
              <LocaleLink href={examplePath(x)} className="group block">
                {/* eslint-disable-next-line @next/next/no-img-element -- 정적 예시 이미지 */}
                <img src={x.image} alt="" loading="lazy" className="aspect-[4/3] w-full rounded-md object-cover transition group-hover:opacity-85" />
                <span className="mt-2 block text-sm leading-snug font-medium">{EXAMPLE_PAGES[x.id].seo.title[locale]}</span>
              </LocaleLink>
            </li>
          ))}
      </ul>
    </main>
  );
}
