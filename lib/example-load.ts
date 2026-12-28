import { SHOWCASE } from "@/lib/showcase";

/** 예시의 이미지와 요청을 입력칸에 넣을 수 있게 불러온다 (브라우저 전용). 목록에 있는 예시만 */
export async function loadExample(id: string, locale: string): Promise<{ image: File; imageEnd?: File; request: string } | null> {
  const ex = SHOWCASE.find((s) => s.id === id);
  if (!ex) return null;
  const file = async (src: string) => {
    const res = await fetch(src);
    if (!res.ok) throw new Error(`example ${res.status}`);
    return new File([await res.blob()], src.split("/").pop()!, { type: "image/jpeg" });
  };
  try {
    return {
      image: await file(ex.image),
      ...(ex.imageEnd && { imageEnd: await file(ex.imageEnd) }),
      request: locale === "ko" ? ex.request.ko : ex.request.en,
    };
  } catch {
    return null;
  }
}
