import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { pageMeta } from "@/lib/seo";
import { isModelSlug } from "@/lib/profile";
import { GeneratorPage } from "../generator-page";

const NAMES = { h3: "MiniMax H3", wan: "Wan 2.2" } as const;

export async function generateMetadata({ params }: PageProps<"/[lang]/generate/[model]">): Promise<Metadata> {
  const { model } = await params;
  if (!isModelSlug(model)) return {};
  const name = NAMES[model];
  return pageMeta(`/generate/${model}`, {
    ko: { title: `${name} 프롬프트 생성기`, description: `이미지를 올리고 원하는 동작을 적으면 ${name}용 영상 프롬프트를 만들어 줍니다.` },
    en: { title: `${name} Prompt Generator`, description: `Upload an image, describe the motion, and get a video prompt for ${name}.` },
  });
}

export default async function GenerateModelPage({ params }: PageProps<"/[lang]/generate/[model]">) {
  const { model } = await params;
  if (!isModelSlug(model)) notFound();
  return <GeneratorPage model={model} />;
}
