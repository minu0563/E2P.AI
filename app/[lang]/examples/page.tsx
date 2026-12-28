import type { Metadata } from "next";
import { ExampleGallery } from "@/components/example-gallery";
import { JsonLd } from "@/components/json-ld";
import { getDictionary, getLocale } from "@/lib/i18n";
import { breadcrumbJsonLd, pageMeta } from "@/lib/seo";
import { SHOWCASE } from "@/lib/showcase";
import { trialVisible } from "@/lib/trial-visible";

export async function generateMetadata(): Promise<Metadata> {
  return pageMeta("/examples", {
    ko: { title: "AI 영상 프롬프트 예시", description: "이미지 한 장과 한 줄 요청으로 만든 MiniMax H3 프롬프트 전문과 그 프롬프트로 만든 영상을 함께 보세요. 프롬프트는 바로 복사할 수 있습니다." },
    en: { title: "Image to Video Prompt Examples", description: "See full MiniMax H3 prompts next to the image, the one-line request and the video each one produced. Copy any prompt and try it yourself." },
  });
}

/** 예시 모음. 추가는 lib/showcase.ts SHOWCASE에 한 칸 더하면 된다 */
export default async function ExamplesPage() {
  const locale = await getLocale();
  const ko = locale === "ko";
  const t = (await getDictionary()).home.showcase;
  const trial = await trialVisible();
  return (
    <main className="mx-auto w-full max-w-6xl px-4 py-12 md:py-16">
      <JsonLd data={breadcrumbJsonLd(locale, [["E2P.AI", "/"], [ko ? "예시" : "Examples", "/examples"]])} />
      <h1 className="text-4xl font-bold tracking-[-0.035em] sm:text-5xl">{ko ? "예시" : "Examples"}</h1>
      <p className="mt-4 max-w-2xl text-lg text-muted">
        {ko ? "사진을 누르면 영상과 프롬프트가 나옵니다." : "Pick a photo to see its video and prompt."}
      </p>

      <ExampleGallery items={SHOWCASE} locale={locale} trial={trial} t={t} />
      <p className="mt-8 text-xs text-faint">{t.note}</p>
    </main>
  );
}
