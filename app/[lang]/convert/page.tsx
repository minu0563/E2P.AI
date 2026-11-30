import type { Metadata } from "next";
import { AdRail, AdSlot } from "@/components/ad-slot";
import appConfig from "@/config/app.json";
import { getDictionary, getLocale } from "@/lib/i18n";
import { PROFILES } from "@/lib/profile";
import { pageMeta } from "@/lib/seo";
import { Converter } from "./converter";

const META = {
  ko: {
    title: "프롬프트 변환기 (MiniMax H3 ↔ Wan 2.2)",
    description: "만든 영상 프롬프트를 다른 모델 형식으로 바꿉니다. MiniMax H3와 Wan 2.2(이미지 → 영상) 사이에서 같은 내용을 그 모델에 맞는 형식으로 옮겨 줍니다.",
  },
  en: {
    title: "Prompt Converter (MiniMax H3 ↔ Wan 2.2)",
    description: "Convert a video prompt into another model's format. Moves the same content between MiniMax H3 and Wan 2.2 image-to-video prompts.",
  },
};

export async function generateMetadata(): Promise<Metadata> {
  return pageMeta("/convert", META);
}

/** 프롬프트 변환기. 생성기 결과의 "다른 모델로 변환"은 여기로 이동만 하고, 변환은 이 화면에서 버튼을 눌러야 실행된다 */
export default async function ConvertPage() {
  const t = await getDictionary();
  return (
    <main className="relative mx-auto w-full max-w-6xl px-4 py-10">
      <AdRail side="right" gap="1.5rem" />
      <div className="mb-8">
        <p className="label">{t.convert.eyebrow}</p>
        <h1 className="mt-2 text-4xl font-bold tracking-[-0.035em]">{t.convert.title}</h1>
        <p className="mt-2 text-sm text-muted">{t.convert.lead}</p>
      </div>
      <Converter
        locale={await getLocale()}
        maxFieldChars={appConfig.limits.max_field_chars}
        maxConvertChars={appConfig.limits.max_convert_chars}
        profileIds={Object.keys(PROFILES)}
        t={t.convert}
        tr={t.result}
        te={t.errors}
        models={t.generator.models}
        dialogueModes={t.generator.dialogueModes}
        ack={t.generator.ack}
      />
      <AdSlot placement="generate" media="narrow" className="mt-16 border-t border-border pt-6" />
    </main>
  );
}
