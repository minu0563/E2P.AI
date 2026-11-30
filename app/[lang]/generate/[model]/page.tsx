import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { JsonLd } from "@/components/json-ld";
import { getLocale } from "@/lib/i18n";
import { GENERATOR_MODELS, generatorJsonLd, pageMeta } from "@/lib/seo";
import { isModelSlug, type ModelSlug } from "@/lib/profile";
import { GeneratorPage } from "../generator-page";

/** 검색용 제목·설명 (모델별) */
const META: Record<ModelSlug, Record<"ko" | "en", { title: string; description: string }>> = {
  h3: {
    ko: {
      title: "MiniMax H3 프롬프트 생성기",
      description: "이미지 한 장과 원하는 동작을 적으면 MiniMax H3(i2v) 공식 형식에 맞는 영상 프롬프트를 무료로 만들어 줍니다. 카메라·대사·시작·끝 이미지 지원.",
    },
    en: {
      title: "MiniMax H3 Prompt Generator",
      description: "Upload one image and describe the motion to get a free MiniMax H3 image-to-video prompt in the official format, with camera, dialogue and start/end frame options.",
    },
  },
  wan: {
    ko: {
      title: "Wan 2.2 프롬프트 생성기",
      description: "이미지 한 장과 원하는 동작을 적으면 Wan 2.2 이미지→영상(i2v)용 프롬프트와 부정 프롬프트를 무료로 만들어 줍니다. ComfyUI에 바로 붙여 넣기.",
    },
    en: {
      title: "Wan 2.2 Prompt Generator",
      description: "Upload one image and describe the motion to get a free Wan 2.2 image-to-video prompt plus a negative prompt, ready to paste into ComfyUI.",
    },
  },
};

export async function generateMetadata({ params }: PageProps<"/[lang]/generate/[model]">): Promise<Metadata> {
  const { model } = await params;
  if (!isModelSlug(model)) return {};
  return pageMeta(`/generate/${model}`, META[model]);
}

export default async function GenerateModelPage({ params }: PageProps<"/[lang]/generate/[model]">) {
  const { model } = await params;
  if (!isModelSlug(model)) notFound();
  const locale = await getLocale();
  return (
    <>
      <JsonLd data={generatorJsonLd(locale, model, META[model][locale].description)} />
      <GeneratorPage model={model} />
    </>
  );
}

// GENERATOR_MODELS와 MODEL_SLUGS 키가 어긋나면 타입 오류로 알린다
const _sameKeys: Record<ModelSlug, string> = GENERATOR_MODELS;
void _sameKeys;
