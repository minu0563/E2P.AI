import type { Metadata } from "next";
import { LocaleLink } from "@/components/locale-link";
import { AdRail, AdSlot } from "@/components/ad-slot";
import { JsonLd } from "@/components/json-ld";
import { getDictionary, getLocale } from "@/lib/i18n";
import { breadcrumbJsonLd, pageMeta } from "@/lib/seo";
import { MODELS } from "@/lib/showcase";

export async function generateMetadata(): Promise<Metadata> {
  return pageMeta("/guide", {
    ko: { title: "모델별 프롬프트 가이드", description: "생성 모델별 프롬프트 작성법과 예시." },
    en: { title: "Prompt Guides by Model", description: "How to write prompts for each generation model, with examples." },
  });
}

type L = { ko: string; en: string };

/** 가이드가 있는 모델의 카드 내용. 키 = MODELS의 guide slug */
const DETAIL: Record<string, { gen: string; points: L[]; shape: { k?: string; v: string }[] }> = {
  "minimax-h3": {
    gen: "h3",
    points: [
      { ko: "정렬 문장 + 세 칸 형식", en: "Alignment line + three fields" },
      { ko: "동작을 [0s-4s] 구간으로", en: "Motion split into [0s-4s] segments" },
      { ko: "소리·대사·음악까지", en: "Sound, dialogue and music included" },
    ],
    shape: [
      { v: "<Picture 1> is fully referenced." },
      { k: "integrated_multimodal_description", v: "[Shot 1] …" },
      { k: "overall_soundscape", v: "…" },
      { k: "non_diegetic_music", v: "…" },
    ],
  },
  "wan-2-2": {
    gen: "wan",
    points: [
      { ko: "영어 한 단락, 100단어 안쪽", en: "One English paragraph, under 100 words" },
      { ko: "움직임과 카메라 중심", en: "Motion and camera first" },
      { ko: "부정 프롬프트는 따로", en: "Separate negative prompt" },
    ],
    shape: [
      { v: "She turns her head slowly toward the camera … The camera pushes in gently …" },
      { k: "negative", v: "blurry, static, deformed hands, …" },
    ],
  },
};


/** 가이드 목록: 모델을 고르면 /guide/<slug>. 가이드가 없는 모델은 아래 "준비 중" 줄에 */
export default async function GuideIndexPage() {
  const locale = await getLocale();
  const ko = locale === "ko";
  const tr = (x: L) => (ko ? x.ko : x.en);
  const modes = (await getDictionary()).home.models.modes;
  const ready = MODELS.filter((m) => m.guide && DETAIL[m.guide]);
  const soon = MODELS.filter((m) => !m.guide);

  return (
    <main className="relative mx-auto w-full max-w-6xl px-4 py-12 md:py-16">
      <AdRail side="left" />
      <AdRail side="right" />
      <JsonLd data={breadcrumbJsonLd(locale, [["E2P.AI", "/"], [ko ? "프롬프트 가이드" : "Prompt guides", "/guide"]])} />

      <div className="mx-auto max-w-4xl">
        <h1 className=" text-4xl font-bold tracking-[-0.035em] sm:text-5xl">
          {ko ? "프롬프트 가이드" : "Prompt guides"}
        </h1>
        <p className="mt-4 max-w-2xl text-lg leading-relaxed text-muted">
          {ko ? "사용하는 모델을 선택하세요." : "Choose the model you use."}
        </p>

        <ul className="mt-10 grid gap-5 md:grid-cols-2">
          {ready.map((m) => {
            const d = DETAIL[m.guide!];
            return (
              <li key={m.name} className="relative flex min-w-0 flex-col rounded-xl border border-border bg-surface p-6 transition hover:border-line">
                <span className="label">{m.modes.map((x) => modes[x]).join(" · ")}</span>
                <h2 className="mt-3 text-3xl font-bold tracking-tight">{m.name}</h2>

                {/* 프롬프트 모양 미리보기 */}
                <div aria-hidden className="mt-5 flex min-h-[104px] flex-col justify-center rounded-lg border border-border bg-bg p-4 font-mono text-[11px] leading-relaxed">
                  {d.shape.map((s, i) => (
                    <p key={i} className="truncate">
                      {s.k && <span className="text-accent">{s.k}: </span>}
                      <span className="text-muted">{s.v}</span>
                    </p>
                  ))}
                </div>

                <ul className="mt-5 space-y-1.5 text-sm">
                  {d.points.map((p) => (
                    <li key={p.en} className="flex gap-2">
                      <span className="text-accent">—</span>
                      {tr(p)}
                    </li>
                  ))}
                </ul>

                <div className="mt-6 flex flex-wrap items-center gap-2 pt-1 md:mt-auto md:pt-6">
                  <LocaleLink href={`/guide/${m.guide}`} className="btn btn-primary no-underline">
                    {ko ? "가이드 읽기 →" : "Read the guide →"}
                  </LocaleLink>
                  <LocaleLink href={`/generate/${d.gen}`} className="btn btn-ghost no-underline">
                    {ko ? "바로 생성" : "Generate now"}
                  </LocaleLink>
                </div>
              </li>
            );
          })}
        </ul>

        {soon.length > 0 && (
          <section className="mt-14">
            <h2 className="text-xl font-bold tracking-tight">{ko ? "준비 중" : "Coming soon"}</h2>
            <ul className="mt-4 flex flex-wrap gap-2">
              {soon.map((m) => (
                <li key={m.name} className="rounded-full border border-dashed border-border px-3 py-1.5 text-sm text-muted">
                  {m.name}
                  <span className="ml-2 font-mono text-[11px] text-faint">{m.modes.map((x) => modes[x]).join(" · ")}</span>
                </li>
              ))}
            </ul>
          </section>
        )}

        <AdSlot placement="guide" media="narrow" />

        <p className="mt-10 text-xs text-faint">
          {ko
            ? "모델 이름은 각 권리자의 상표이며 설명 목적으로만 사용합니다. E2P.AI는 해당 모델 제공사와 제휴 관계가 아닙니다."
            : "Model names are trademarks of their respective owners and are used descriptively only. E2P.AI is not affiliated with the model providers."}
        </p>
      </div>
    </main>
  );
}
