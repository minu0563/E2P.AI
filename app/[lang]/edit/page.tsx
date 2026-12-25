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
    title: "AI 영상 프롬프트 편집기: 사진에 맞게 수정",
    description: "영상 프롬프트에서 사진과 안 맞는 옷·배경·조명을 찾아 고칩니다. 카메라나 동작도 한 줄 요청으로 바꾸거나 추가하세요. MiniMax H3·Wan 2.2 지원.",
  },
  en: {
    title: "AI Video Prompt Editor: Match Your Photo",
    description: "Find and fix the clothes, background and lighting in your video prompt that don't match your photo. Change or add camera and motion with a one-line request. For MiniMax H3 and Wan 2.2.",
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
