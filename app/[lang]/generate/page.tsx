import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { MODEL_COOKIE, isModelSlug } from "@/lib/profile";

/** /generate → 마지막으로 쓴 모델(쿠키), 없으면 H3. 기록 불러오기(?load=)는 그대로 넘긴다 */
export default async function GeneratePage({ searchParams }: PageProps<"/[lang]/generate">) {
  const last = (await cookies()).get(MODEL_COOKIE)?.value;
  const model = isModelSlug(last) ? last : "h3";
  const { load } = await searchParams;
  const id = typeof load === "string" && /^[\w-]{1,64}$/.test(load) ? load : null;
  redirect(`/generate/${model}${id ? `?load=${encodeURIComponent(id)}` : ""}`);
}
