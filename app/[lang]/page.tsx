import type { Metadata } from "next";
import { LocaleLink } from "@/components/locale-link";
import { JsonLd } from "@/components/json-ld";
import { getDictionary, getLocale } from "@/lib/i18n";
import { HOME_META, homeJsonLd, pageMeta } from "@/lib/seo";
import { MODELS, SHOWCASE } from "@/lib/showcase";
import { extensionUrl, SITE } from "@/lib/site";
import appConfig from "@/config/app.json";
import credits from "@/config/credits.json";
import { hasSessionCookie } from "@/lib/auth";
import { GUEST, guestTrialEnabled } from "@/lib/guest";
import { MODEL_SLUGS } from "@/lib/profile";
import { turnstileSiteKey } from "@/lib/turnstile";
import { TrialCard } from "./trial-card";
import { ScrollReveal, TypingDemo } from "./home-motion";
import "./home.css";

const SAMPLE = `For the target video, at 0.00 seconds into the target video, <Picture 1> (from [Shot 1]) is fully referenced.

integrated_multimodal_description: [Shot 1] Live-action, the woman in <Picture 1> with long wavy brown hair wears a white linen shirt. A sandy beach at sunset. The camera stays static. [0s-4s] She takes a breath and starts jogging along the wet sand, arms swinging loosely. [4s-8s] She slows to a stop and turns her head back over her shoulder.

overall_soundscape: Waves rolling onto the shore and a light wind.

non_diegetic_music: N/A`;

/** 01 섹션: 같은 요청을 두 모델 형식으로 (예시 출력, 영어라 두 언어 공용) */
const COMPARE = [
  {
    model: "MiniMax H3",
    tag: { ko: "시간 구간 · 소리", en: "Timed segments · Sound" },
    prompt: `integrated_multimodal_description: [Shot 1] Live-action, the woman in <Picture 1> with long wavy brown hair wears a white linen shirt. A sandy beach at sunset. The camera stays static. [0s-4s] She starts jogging along the wet sand, arms swinging loosely. [4s-8s] She slows to a stop and looks back over her shoulder.

overall_soundscape: Waves rolling onto the shore and a light wind.`,
  },
  {
    model: "Wan 2.2",
    tag: { ko: "한 단락 · 부정 프롬프트", en: "One paragraph · Negative prompt" },
    prompt: `The woman in the white linen shirt jogs slowly along the wet sand, arms swinging loosely, then slows to a stop and looks back over her shoulder. The camera stays fixed.

Negative prompt: blurry, flickering, distorted hands, extra limbs, static frame`,
  },
];

export async function generateMetadata(): Promise<Metadata> {
  return pageMeta("/", HOME_META);
}

function Heading({ label, title, children }: { label: string; title: string; children?: React.ReactNode }) {
  return (
    <div data-reveal className="mb-12 flex flex-col gap-3 md:flex-row md:items-end md:justify-between">
      <div>
        <p className="label">{label}</p>
        <h2 className="mt-3 text-3xl font-bold tracking-[-0.03em] sm:text-[2.6rem]">{title}</h2>
        <span aria-hidden className="home-rule" />
      </div>
      {children}
    </div>
  );
}

/** 등장 순서 지연 (0.12초 간격) */
const delay = (i: number) => ({ "--d": `${i * 0.12}s` }) as React.CSSProperties;

export default async function Home() {
  const dict = await getDictionary();
  const locale = await getLocale();
  const t = dict.home;
  const show = SHOWCASE[0];
  const request = show.request[locale];
  // 로그인한 사람은 생성기를 쓰면 되므로 체험 대신 소개 애니메이션을 보여 준다. 봇 확인이 없으면 운영에서는 열지 않는다
  const siteKey = turnstileSiteKey();
  const trial = guestTrialEnabled() && (!!siteKey || process.env.NODE_ENV !== "production") && !(await hasSessionCookie());
  return (
    <main>
      <JsonLd data={homeJsonLd(locale)} />
      <ScrollReveal />
      <div aria-hidden className="home-progress" />
      {/* Hero */}
      <section className="home-glow">
        <div
          className={`mx-auto grid w-full max-w-6xl px-4 pb-20 lg:grid-cols-[minmax(0,1fr)_480px] ${
            trial ? "gap-10 pt-12 md:pt-16 lg:items-start" : "gap-14 pt-16 md:pt-24 lg:items-center"
          }`}
        >
          <div className={trial ? "lg:pt-16" : ""}>
            <p className="label home-rise">{t.badge}</p>
            <h1 className="home-rise mt-6 font-bold" style={delay(1)}>
              <span className="block text-xl tracking-tight text-accent sm:text-2xl">{SITE.name}</span>
              <span className="mt-2 block text-[3rem] leading-[0.98] tracking-[-0.045em] sm:text-[4.6rem]">
                {SITE.expansion.split(" ")[0]}{" "}
                <br />
                {SITE.expansion.split(" ").slice(1).join(" ")}
                <span className="text-accent">.</span>
              </span>
            </h1>
            <p className="home-rise mt-7 max-w-xl text-lg text-muted" style={delay(2)}>
              {t.lead}
            </p>
            <div className="home-rise mt-8 flex items-center gap-5" style={delay(3)}>
              <LocaleLink href="/generate" className="btn btn-primary px-5 py-3">
                {t.cta} <span aria-hidden>→</span>
              </LocaleLink>
              <LocaleLink href="/guide" className="text-sm font-medium underline decoration-border underline-offset-4 hover:decoration-accent">
                {t.secondary}
              </LocaleLink>
            </div>
            <p className="home-rise mt-6 font-mono text-xs text-faint" style={delay(4)}>
              {t.heroModels}
            </p>
          </div>

          {/* 로그인 없는 체험. 로그인했거나 꺼져 있으면 요청 한 줄 → 프롬프트 타자 애니메이션 */}
          <div className="home-rise" style={delay(2)}>
            {trial ? (
              <TrialCard
                siteKey={siteKey}
                models={Object.values(MODEL_SLUGS).map((id) => ({ id, name: dict.generator.models[id] ?? id }))}
                limits={appConfig.limits}
                total={GUEST.daily_total}
                perDay={GUEST.per_visitor_daily}
                credits={{ signup: credits.signup.amount, daily: credits.daily.amount }}
                t={t.trial}
                tr={dict.result}
                te={dict.errors}
                imageErrors={{ type: dict.generator.errType, size: dict.generator.errTooBig, read: dict.generator.errRead }}
              />
            ) : (
              <TypingDemo request={t.demoRequest} prompt={SAMPLE} label={`${SITE.name} · MiniMax H3`} />
            )}
          </div>
        </div>
      </section>

      {/* 01 E2P.AI란? 같은 요청이 모델마다 다른 프롬프트가 된다 */}
      <section className="border-t border-line">
        <div className="mx-auto w-full max-w-6xl px-4 py-24">
          <div data-reveal className="max-w-3xl">
            <p className="label">01 · {t.about.label}</p>
            <h2 className="mt-3 text-3xl font-bold tracking-[-0.03em] sm:text-[2.6rem]">{t.about.title}</h2>
            <span aria-hidden className="home-rule" />
            <p className="mt-6 text-lg leading-relaxed text-muted">{t.about.body}</p>
          </div>

          <div className="mt-16">
            <p data-reveal className="font-mono text-xs text-faint">
              {t.about.sameRequest}
            </p>
            <p data-reveal className="mt-2 text-2xl font-semibold tracking-tight sm:text-3xl">
              “{t.demoRequest}”
            </p>
            <div className="mt-8 grid gap-10 md:grid-cols-2 md:gap-0">
              {COMPARE.map((c, i) => (
                <div key={c.model} data-reveal style={delay(i + 1)} className={`border-t-2 border-text pt-5 ${i === 0 ? "md:pr-10" : "md:border-l md:border-l-line md:pl-10"}`}>
                  <p className="flex items-baseline justify-between">
                    <span className="text-xl font-bold tracking-tight">{c.model}</span>
                    <span className="font-mono text-xs text-accent">{c.tag[locale]}</span>
                  </p>
                  <pre className="mt-5 font-mono text-[12px] leading-relaxed whitespace-pre-wrap text-muted">{c.prompt}</pre>
                </div>
              ))}
            </div>
            <p data-reveal className="mt-10 text-sm text-faint">
              {t.about.note}
            </p>
          </div>
        </div>
      </section>

      {/* 02 사용 방법 */}
      <section className="border-t border-line bg-surface">
        <div className="mx-auto w-full max-w-6xl px-4 py-24">
          <Heading label={`02 · ${t.stepsLabel}`} title={t.stepsTitle} />
          {/* 단계: 상자 없이 한 줄 위에 점으로 이어진 흐름 */}
          <ol className="relative grid gap-10 md:grid-cols-3 md:gap-8">
            <span aria-hidden className="absolute top-[7px] right-0 left-0 hidden h-px bg-line md:block" />
            {t.steps.map((st, i) => (
              <li key={st.title} data-reveal style={delay(i)} className="relative">
                <span aria-hidden className="relative block size-[15px] rounded-full border-2 border-accent bg-surface" />
                <p className="mt-6 font-mono text-xs text-accent">0{i + 1}</p>
                <h3 className="mt-2 text-2xl font-bold tracking-tight">{st.title}</h3>
                <p className="mt-3 max-w-xs leading-relaxed text-muted">{st.body}</p>
              </li>
            ))}
          </ol>
        </div>
      </section>

      {/* 03 이미지 → 프롬프트 → 영상 */}
      <section className="border-t border-line">
        <div className="mx-auto w-full max-w-6xl px-4 py-24">
          <Heading label={`03 · ${t.showcase.label}`} title={t.showcase.title} />

          <div className="grid items-stretch gap-4 lg:grid-cols-[1fr_auto_1.25fr_auto_1fr] lg:gap-3">
            {/* 이미지 */}
            <figure data-reveal style={delay(0)} className="mx-auto flex w-full max-w-[300px] flex-col lg:max-w-none">
              <StageLabel n={1} text={t.showcase.image} />
              <div className="relative aspect-[9/16] overflow-hidden rounded-lg border border-border bg-surface">
                {show.image ? (
                  // eslint-disable-next-line @next/next/no-img-element -- 운영자가 넣는 정적 예시 이미지
                  <img src={show.image} alt="" className="size-full object-cover" />
                ) : (
                  <Slot text={t.showcase.imageSlot} hint="public/showcase/1-image.jpg → lib/showcase.ts" />
                )}
              </div>
            </figure>

            <Arrow />

            {/* 프롬프트 */}
            <figure data-reveal style={delay(2)} className="flex flex-col">
              <StageLabel n={2} text={t.showcase.prompt} />
              <div className="flex flex-1 flex-col rounded-lg bg-text p-5 text-bg">
                <p className="font-mono text-[11px] opacity-50">
                  {t.showcase.request}
                </p>
                <p className="mt-1 text-lg font-semibold tracking-tight">“{request}”</p>
                <div className="my-4 h-px bg-bg/15" />
                <pre className="flex-1 font-mono text-[11.5px] leading-relaxed whitespace-pre-wrap opacity-80">
                  {show.prompt}
                </pre>
              </div>
            </figure>

            <Arrow />

            {/* 영상 */}
            <figure data-reveal style={delay(4)} className="mx-auto flex w-full max-w-[300px] flex-col lg:max-w-none">
              <StageLabel n={3} text={t.showcase.video} />
              <div className="relative aspect-[9/16] overflow-hidden rounded-lg border border-border bg-surface">
                {show.video ? (
                  <video src={show.video} poster={show.image ?? undefined} autoPlay muted loop playsInline preload="metadata" className="size-full object-cover" />
                ) : (
                  <Slot text={t.showcase.videoSlot} hint="public/showcase/1-video.mp4 → lib/showcase.ts" play />
                )}
              </div>
            </figure>
          </div>

          <p className="mt-6 text-xs text-faint">{t.showcase.note}</p>
        </div>
      </section>

      {/* 04 프롬프트 변환기: H3 프롬프트가 Wan 2.2 형식으로 바뀌는 모습 */}
      <section className="border-t border-line">
        <div className="mx-auto grid w-full max-w-6xl gap-14 px-4 py-24 lg:grid-cols-[1fr_520px] lg:items-center">
          <div data-reveal="left">
            <p className="label">04 · {t.convert.label}</p>
            <h2 className="mt-3 text-3xl font-bold tracking-[-0.03em] sm:text-[2.6rem]">{t.convert.title}</h2>
            <span aria-hidden className="home-rule" />
            <p className="mt-6 max-w-lg text-lg leading-relaxed text-muted">{t.convert.body}</p>
            <LocaleLink href="/convert" className="btn btn-primary mt-8 inline-flex px-5 py-3">
              {t.convert.cta} <span aria-hidden>→</span>
            </LocaleLink>
          </div>

          <div data-reveal className="home-convert rounded-xl border border-line bg-surface/60 p-6">
            <p className="font-mono text-xs text-faint">{COMPARE[0].model}</p>
            <pre className="home-convert-src mt-3 max-h-[9.5rem] overflow-hidden font-mono text-[11.5px] leading-relaxed whitespace-pre-wrap text-faint">
              {COMPARE[0].prompt}
            </pre>
            <div className="my-5 flex items-center gap-3">
              <span aria-hidden className="h-px flex-1 bg-line" />
              <span className="home-convert-btn rounded-full bg-accent px-4 py-1.5 text-sm font-semibold text-accent-fg">
                {t.convert.button} ↓
              </span>
              <span aria-hidden className="h-px flex-1 bg-line" />
            </div>
            <p className="font-mono text-xs text-accent">{COMPARE[1].model}</p>
            <pre className="home-convert-out mt-3 font-mono text-[12px] leading-relaxed whitespace-pre-wrap text-text">
              {COMPARE[1].prompt}
            </pre>
            <p className="home-convert-chip mt-4 inline-block rounded-full border border-line px-3 py-1 font-mono text-[11px] text-muted">
              {t.convert.excluded}
            </p>
          </div>
        </div>
      </section>

      {/* 05 크롬 익스텐션 */}
      <section className="border-t border-line">
        <div className="mx-auto grid w-full max-w-6xl gap-14 px-4 py-24 lg:grid-cols-[1fr_520px] lg:items-center">
          <div data-reveal="left">
            <p className="label">05 · {t.extension.label}</p>
            <h2 className="mt-3 text-3xl font-bold tracking-[-0.03em] sm:text-[2.6rem]">{t.extension.title}</h2>
            <span aria-hidden className="home-rule" />
            <p className="mt-6 max-w-lg text-lg leading-relaxed text-muted">{t.extension.body}</p>
            <a href={extensionUrl("home")} target="_blank" rel="noopener noreferrer" className="btn btn-primary mt-8 inline-flex px-5 py-3">
              {t.extension.cta} <span aria-hidden>↗</span>
            </a>
            <p className="mt-4 text-xs text-faint">{t.extension.note}</p>
          </div>
          <div data-reveal className="flex justify-center rounded-xl border border-line bg-surface/60 p-6 sm:p-10">
            {/* eslint-disable-next-line @next/next/no-img-element -- 정적 화면 이미지 */}
            <img
              src={`/showcase/extension-${locale}.webp`}
              alt={t.extension.alt}
              width={398}
              height={698}
              loading="lazy"
              className="h-auto w-full max-w-[320px] rounded-xl border border-line shadow-lg"
            />
          </div>
        </div>
      </section>

      {/* 06 지원 모델 */}
      <section className="border-t border-border bg-surface">
        <div className="mx-auto w-full max-w-6xl px-4 py-24">
          <Heading label={`06 · ${t.models.label}`} title={t.models.title}>
            <p className="max-w-xs text-sm text-muted md:text-right">{t.models.body}</p>
          </Heading>
          <ul className="border-t border-line">
            {MODELS.map((m, i) => (
              <li
                key={m.name}
                data-reveal="left"
                style={delay(i)}
                className="home-model grid grid-cols-[1fr_auto] items-center gap-x-6 gap-y-2 border-b border-border py-6 sm:grid-cols-[1fr_auto_120px]"
              >
                <span
                  className={`text-4xl font-bold tracking-[-0.04em] sm:text-6xl ${m.live ? "text-text" : "text-faint"}`}
                >
                  {m.guide ? (
                    <LocaleLink href={`/guide/${m.guide}`} className="hover:text-accent">
                      {m.name}
                      <span aria-hidden className="home-model-arrow ml-3 text-accent">→</span>
                    </LocaleLink>
                  ) : (
                    m.name
                  )}
                </span>
                <span className="col-start-1 row-start-2 flex flex-wrap gap-1.5 sm:col-start-auto sm:row-start-auto">
                  {m.modes.map((mode) => (
                    <span
                      key={mode}
                      className={`rounded-full border px-2.5 py-0.5 text-xs ${
                        m.live ? "border-line text-text" : "border-border text-muted"
                      }`}
                    >
                      {t.models.modes[mode]}
                    </span>
                  ))}
                </span>
                <span
                  className={`row-span-2 text-right font-mono text-xs sm:row-span-1 ${m.live ? "text-accent" : "text-faint"}`}
                >
                  {m.live ? `● ${t.models.live}` : `○ ${t.models.soon}`}
                </span>
              </li>
            ))}
            <li className="py-6 text-2xl font-semibold tracking-tight text-faint sm:text-3xl">
              + {t.models.more}
            </li>
          </ul>
        </div>
      </section>

      {/* 07 자주 묻는 질문 */}
      <section className="border-t border-line">
        <div className="mx-auto w-full max-w-6xl px-4 py-24">
          <Heading label={`07 · ${t.faq.label}`} title={t.faq.title}>
            <LocaleLink href="/faq" className="text-sm font-medium underline decoration-border underline-offset-4 hover:decoration-accent">
              {t.faq.more} →
            </LocaleLink>
          </Heading>
          <dl className="border-t border-line">
            {t.faq.items.map((f, i) => (
              <div
                key={f.q}
                data-reveal
                style={delay(i)}
                className="grid gap-2 border-b border-border py-7 md:grid-cols-[minmax(0,1fr)_minmax(0,1.4fr)] md:gap-10"
              >
                <dt className="text-xl font-bold tracking-tight">{f.q}</dt>
                <dd className="leading-relaxed text-muted">{f.a}</dd>
              </div>
            ))}
          </dl>
        </div>
      </section>

      {/* 마무리 */}
      <section className="overflow-hidden bg-text text-bg">
        <div className="mx-auto w-full max-w-6xl px-4 pt-20 pb-14">
          <p aria-hidden data-reveal="scale" className="text-[26vw] leading-[0.85] font-bold tracking-[-0.06em] sm:text-[13rem]">
            <span className="home-flow inline-block pr-[0.1em] pb-[0.05em]">E2P</span>
            <span className="-ml-[0.1em] text-accent">.</span>
          </p>
          <div className="mt-10 flex flex-col gap-6 border-t border-bg/15 pt-8 sm:flex-row sm:items-end sm:justify-between">
            <div>
              <h2 className="text-2xl font-bold tracking-tight">{t.finalTitle}</h2>
            </div>
            <LocaleLink href="/generate" className="btn shrink-0 bg-bg px-6 py-3 text-text hover:bg-accent hover:text-accent-fg">
              {t.cta} <span aria-hidden>→</span>
            </LocaleLink>
          </div>
        </div>
      </section>
    </main>
  );
}

function StageLabel({ n, text }: { n: number; text: string }) {
  return (
    <figcaption className="mb-3 flex items-baseline gap-2">
      <span className="font-mono text-xs text-accent">0{n}</span>
      <span className="font-semibold">{text}</span>
    </figcaption>
  );
}

function Arrow() {
  return (
    <span aria-hidden className="home-arrow-x grid place-items-center py-1 font-mono text-xl text-accent lg:pt-8">
      <span className="lg:hidden">↓</span>
      <span className="hidden lg:inline">→</span>
    </span>
  );
}

/** 파일을 넣기 전 자리 표시 */
function Slot({ text, hint, play }: { text: string; hint: string; play?: boolean }) {
  return (
    <div className="home-hatch flex size-full flex-col items-center justify-center gap-3 p-4 text-center">
      {play && (
        <span className="grid size-12 place-items-center rounded-full border border-line bg-bg text-sm">▶</span>
      )}
      <span className="rounded bg-bg px-2 py-0.5 text-sm font-medium">{text}</span>
      <span className="rounded bg-bg px-2 py-0.5 font-mono text-[10px] text-faint">{hint}</span>
    </div>
  );
}
