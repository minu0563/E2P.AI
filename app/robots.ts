import type { MetadataRoute } from "next";
import { LOCALES } from "@/lib/i18n/config";
import { GENERATOR_PATHS, siteUrl } from "@/lib/seo";

// 주소(APP_URL)는 배포 환경 변수라 요청 때 만든다
export const dynamic = "force-dynamic";

/** 로그인 뒤 화면 (언어 없는 주소와 /ko/..., /en/... 모두) */
const PRIVATE = ["/me", "/generate", "/inquiry", "/login", "/ext"];

/** 검색 엔진: 공개 페이지만. 로그인 뒤 화면·API·관리자는 막는다.
 * 생성기 모델 화면(/ko/generate/h3 등)은 로그인 없이 볼 수 있어 공개한다(더 긴 Allow 규칙이 Disallow /generate보다 우선).
 * /generate(마지막 모델로 이동)와 기록 불러오기(?load=)·변환기 원본·내역(?source=·?view=)은 계속 막는다 */
export default function robots(): MetadataRoute.Robots {
  const base = siteUrl();
  const disallow = ["/admin", "/api/", "/auth/", "/*?load=", "/*?source=", "/*?view=", "/*?from=", ...PRIVATE, ...LOCALES.flatMap((l) => PRIVATE.map((p) => `/${l}${p}`))];
  const allow = ["/", ...LOCALES.flatMap((l) => GENERATOR_PATHS.map((p) => `/${l}${p}$`))];
  return {
    rules: { userAgent: "*", allow, disallow },
    ...(base && { sitemap: `${base}/sitemap.xml` }),
  };
}
