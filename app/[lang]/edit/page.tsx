import type { Metadata } from "next";
import { AdRail, AdSlot } from "@/components/ad-slot";
import appConfig from "@/config/app.json";
import creditConfig from "@/config/credits.json";
import { getDictionary, getLocale } from "@/lib/i18n";
import { PROFILES } from "@/lib/profile";
import { pageMeta } from "@/lib/seo";
import { Fitter } from "./fitter";

const META = {
  ko: {
    title: "영상 프롬프트 편집기 (MiniMax H3 · Wan 2.2)",
    description: "가지고 있는 영상 프롬프트와 사진을 넣으면 사진과 안 맞는 옷·배경·조명을 찾아 밑줄로 보여 줍니다. 원하는 부분만 고치고, 카메라나 동작은 한 줄로 요청해 바꿉니다.",
  },
  en: {
    title: "Video Prompt Editor (MiniMax H3 · Wan 2.2)",
    description: "Add a photo and a video prompt you already have. E2P.AI underlines the clothes, background and lighting that don't match the photo, so you change only what you want.",
  },
};

export async function generateMetadata(): Promise<Metadata> {
  return pageMeta("/edit", META);
}

/** 프롬프트 편집기(코드 이름 fit, 기획서의 "사진에 맞추기"): 사진 + 이미 있는 프롬프트 → 안 맞는 부분 밑줄, 자연어 수정 요청 */
export default async function FitPage() {
  const t = await getDictionary();
  const { limits } = appConfig;
  return (
    <main className="relative mx-auto w-full max-w-6xl px-4 py-10">
      <AdRail side="right" gap="1.5rem" />
      <div className="mb-8">
        <p className="label">{t.fit.eyebrow}</p>
        <h1 className="mt-2 text-4xl font-bold tracking-[-0.035em]">{t.fit.title}</h1>
        <p className="mt-3 max-w-2xl text-muted">{t.fit.lead}</p>
      </div>
      <Fitter
        locale={await getLocale()}
        limits={{ max_source_bytes: limits.max_source_bytes, max_image_side: limits.max_image_side, max_fit_chars: limits.max_fit_chars, max_request_chars: limits.max_request_chars }}
        credits={{ run: creditConfig.cost.fit, extra: creditConfig.cost.fit_extra, included: creditConfig.fit.edits_included, more: creditConfig.fit.edits_extra, freeCancels: creditConfig.cancel_fee.free_per_day }}
        profiles={Object.values(PROFILES).map((p) => p.profile)}
        t={t.fit}
        tg={t.generator}
        tr={t.result}
        te={t.errors}
      />
      <AdSlot placement="generate" media="narrow" className="mt-16 border-t border-border pt-6" />
    </main>
  );
}
