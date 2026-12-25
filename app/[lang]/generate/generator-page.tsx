import { AdRail, AdSlot } from "@/components/ad-slot";
import appConfig from "@/config/app.json";
import creditsConfig from "@/config/credits.json";
import { getDictionary, getLocale } from "@/lib/i18n";
import { MODEL_SLUGS, PROFILES, type ModelSlug } from "@/lib/profile";
import { GENERATOR_MODELS } from "@/lib/seo";
import { Generator } from "./generator";
import { ModelHeading } from "./model-heading";

/** /generate/h3 · /generate/wan 공통 화면. 탭으로 모델을 바꿔도 입력값은 그대로 (화면 안에서 바꾸고 주소만 바꾼다) */
export async function GeneratorPage({ model }: { model: ModelSlug }) {
  const t = await getDictionary();
  const profiles = Object.values(MODEL_SLUGS).map((id) => PROFILES[id]);
  const initial = MODEL_SLUGS[model];
  return (
    <main className="relative mx-auto w-full max-w-6xl px-4 py-10">
      {/* 큰 화면: 작업 영역 바깥 오른쪽 여백에 세로 광고 1칸 (결과·복사 버튼과 떨어뜨린다) */}
      <AdRail side="right" gap="1.5rem" />
      <div className="mb-8 flex flex-col gap-2 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <p className="label">{t.generator.eyebrow}</p>
          <ModelHeading initial={model} titles={Object.fromEntries(Object.entries(GENERATOR_MODELS).map(([slug, name]) => [slug, `${name} ${t.generator.title}`]))} />
        </div>
      </div>
      <Generator
        profiles={profiles}
        initialProfileId={initial}
        placeholderEnabled={appConfig.features.placeholder_mode}
        startEndEnabled={appConfig.features.start_end_frames}
        startEndCost={creditsConfig.cost.start_end}
        freeCancels={creditsConfig.cancel_fee.free_per_day}
        limits={appConfig.limits}
        locale={await getLocale()}
        outcomes={t.me.outcomes}
        t={t.generator}
        tr={t.result}
        te={t.errors}
      />
      {/* 작은 화면: 버튼·결과에서 떨어진 맨 아래 1칸 (큰 화면은 위의 오른쪽 세로 광고). 결제 도입 후 유료 사용자는 숨긴다 */}
      <AdSlot placement="generate" media="narrow" className="mt-16 border-t border-border pt-6" />
    </main>
  );
}
