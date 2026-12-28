import type { Metadata } from "next";
import { JsonLd } from "@/components/json-ld";
import { LocaleLink } from "@/components/locale-link";
import { getLocale } from "@/lib/i18n";
import { breadcrumbJsonLd, pageMeta } from "@/lib/seo";
import { extensionUrl } from "@/lib/site";

export async function generateMetadata(): Promise<Metadata> {
  return pageMeta("/news/chrome-extension", {
    ko: { title: "크롬 익스텐션", description: "크롬 옆 패널에서 사진 한 장과 한 줄 요청으로 MiniMax H3·Wan 2.2 영상 프롬프트를 만드는 익스텐션입니다." },
    en: { title: "Chrome Extension for Video Prompts", description: "Write MiniMax H3 and Wan 2.2 video prompts in Chrome's side panel from one photo and a one-line request." },
  });
}

const KO = {
  back: "새 소식",
  date: "2026년 12월 18일",
  title: "크롬 익스텐션을 공개했습니다",
  lead: "사진 한 장과 한 줄 요청으로 영상 프롬프트를 만드는 E2P.AI를 크롬 옆 패널에서 쓸 수 있습니다.",
  cta: "크롬에 추가하기",
  note: "PC용 크롬 · 무료 설치",
  whyTitle: "왜 만들었나요",
  why: [
    "영상을 만들 때는 사진을 찾는 탭, 프롬프트를 쓰는 탭, 영상을 만드는 탭을 계속 오가게 됩니다.",
    "익스텐션은 그중 프롬프트 쓰는 일을 옆 패널로 옮긴 것입니다. 영상 도구를 열어 둔 채로 프롬프트를 만들고 바로 붙여 넣을 수 있습니다.",
  ],
  featTitle: "할 수 있는 것",
  feats: [
    ["사진 넣기", "파일을 고르거나, 끌어다 놓거나, 붙여 넣습니다."],
    ["모델 고르기", "MiniMax H3와 Wan 2.2 중에서 고르면 그 모델의 형식에 맞춰 씁니다."],
    ["바로 복사", "결과를 한 번에 복사합니다. Wan 2.2는 부정 프롬프트도 따로 드립니다."],
    ["웹에서 이어 하기", "넣은 사진과 요청을 그대로 웹으로 옮겨 카메라, 길이, 항목별 내용을 정할 수 있습니다."],
  ],
  howTitle: "쓰는 방법",
  how: ["익스텐션을 설치하고 툴바의 E2P 아이콘을 누릅니다.", "E2P.AI 계정을 연결합니다.", "사진을 넣고 원하는 움직임을 한 줄로 적습니다.", "만들어진 프롬프트를 복사해 영상 도구에 붙여 넣습니다."],
  knowTitle: "알아 두세요",
  know: ["웹과 같은 계정과 크레딧을 씁니다. 한 번 만들 때 1크레딧입니다.", "익스텐션은 e2pai.app에서만 동작합니다. 다른 사이트의 내용이나 방문 기록을 읽지 않습니다.", "변환기, 편집기, 시작·끝 이미지는 웹에서 쓸 수 있습니다."],
  alt1: "익스텐션에 사진과 요청을 넣은 화면",
  alt2: "익스텐션에서 만들어진 프롬프트 화면",
};

const EN: typeof KO = {
  back: "What's new",
  date: "December 18, 2026",
  title: "The Chrome extension is out",
  lead: "E2P.AI, which turns one photo and a one-line request into a video prompt, now works in Chrome's side panel.",
  cta: "Add to Chrome",
  note: "Chrome on desktop · Free to install",
  whyTitle: "Why we made it",
  why: [
    "Making a video means jumping between tabs: one for the photo, one for the prompt, one for the video tool.",
    "The extension moves the prompt part into the side panel. Keep your video tool open, write the prompt next to it, and paste it in.",
  ],
  featTitle: "What it does",
  feats: [
    ["Add a photo", "Choose a file, drag it in, or paste it."],
    ["Pick a model", "Choose MiniMax H3 or Wan 2.2 and the prompt follows that model's format."],
    ["Copy right away", "Copy the result in one click. Wan 2.2 also comes with a separate negative prompt."],
    ["Continue on the web", "Carry your photo and request over to the website to set camera, length and individual fields."],
  ],
  howTitle: "How to use it",
  how: ["Install the extension and click the E2P icon in the toolbar.", "Connect your E2P.AI account.", "Add a photo and describe the motion in one line.", "Copy the prompt and paste it into your video tool."],
  knowTitle: "Good to know",
  know: ["It uses the same account and credits as the website. Each prompt costs 1 credit.", "The extension runs only on e2pai.app. It doesn't read other sites or your browsing history.", "The converter, editor and start/end frames are on the website."],
  alt1: "The extension with a photo and a request filled in",
  alt2: "A finished prompt in the extension",
};

function Install({ t }: { t: typeof KO }) {
  return (
    <div className="flex flex-wrap items-center gap-x-4 gap-y-3">
      <a href={extensionUrl("news")} target="_blank" rel="noopener noreferrer" className="btn btn-primary px-5 py-3">
        {t.cta} <span aria-hidden>↗</span>
      </a>
      <p className="text-xs text-faint">{t.note}</p>
    </div>
  );
}

const H2 = "text-2xl font-bold tracking-tight";

export default async function ExtensionNewsPage() {
  const locale = await getLocale();
  const t = locale === "ko" ? KO : EN;
  return (
    <main className="mx-auto w-full max-w-4xl px-4 py-12 md:py-16">
      <JsonLd data={breadcrumbJsonLd(locale, [["E2P.AI", "/"], [t.back, "/news"], [t.title, "/news/chrome-extension"]])} />
      <LocaleLink href="/news" className="text-sm text-muted hover:text-text">
        <span aria-hidden>←</span> {t.back}
      </LocaleLink>
      <p className="mt-8 font-mono text-xs text-muted">{t.date}</p>
      <h1 className="mt-3 text-4xl font-bold tracking-[-0.035em] sm:text-5xl">{t.title}</h1>
      <p className="mt-5 max-w-2xl text-lg leading-relaxed text-muted">{t.lead}</p>
      <div className="mt-7">
        <Install t={t} />
      </div>

      <div className="mt-12 grid grid-cols-2 gap-3 rounded-xl border border-border bg-surface p-3 sm:gap-8 sm:px-12 sm:py-10">
        {[`extension-${locale}`, `extension-result-${locale}`].map((f, i) => (
          // eslint-disable-next-line @next/next/no-img-element -- 정적 화면 이미지
          <img key={f} src={`/showcase/${f}.webp`} alt={i ? t.alt2 : t.alt1} width={398} height={698} className="h-auto w-full rounded-lg border border-border" />
        ))}
      </div>

      <section className="mt-16 max-w-2xl">
        <h2 className={H2}>{t.whyTitle}</h2>
        {t.why.map((p) => (
          <p key={p} className="mt-4 leading-relaxed text-muted">
            {p}
          </p>
        ))}
      </section>

      <section className="mt-16">
        <h2 className={H2}>{t.featTitle}</h2>
        <dl className="mt-6 grid border-t border-line sm:grid-cols-2 sm:gap-x-10">
          {t.feats.map(([k, v]) => (
            <div key={k} className="border-b border-border py-5">
              <dt className="font-semibold">{k}</dt>
              <dd className="mt-1.5 text-sm leading-relaxed text-muted">{v}</dd>
            </div>
          ))}
        </dl>
      </section>

      <section className="mt-16 max-w-2xl">
        <h2 className={H2}>{t.howTitle}</h2>
        <ol className="mt-5 space-y-3">
          {t.how.map((s, i) => (
            <li key={s} className="flex gap-3 leading-relaxed">
              <span aria-hidden className="font-mono text-accent">{i + 1}</span>
              {s}
            </li>
          ))}
        </ol>
      </section>

      <section className="mt-16 max-w-2xl">
        <h2 className={H2}>{t.knowTitle}</h2>
        <ul className="mt-5 space-y-3 text-muted">
          {t.know.map((s) => (
            <li key={s} className="flex gap-3 leading-relaxed">
              <span aria-hidden className="text-accent">—</span>
              {s}
            </li>
          ))}
        </ul>
      </section>

      <div className="mt-14 border-t border-line pt-8">
        <Install t={t} />
      </div>
    </main>
  );
}
