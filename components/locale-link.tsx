import Link from "next/link";
import type { ComponentProps } from "react";
import { getLocale } from "@/lib/i18n";
import { localePath } from "@/lib/seo";

/**
 * 공개 페이지 안의 링크: 언어 없는 경로("/guide")를 현재 언어 주소("/ko/guide")로 바꿔 건다.
 * 검색 엔진이 따라가는 내부 링크가 canonical(언어별 주소)과 같아야 한 페이지가 주소 여러 개로 보이지 않는다.
 * 서버 컴포넌트 전용 (클라이언트 화면은 검색 제외라 언어 없는 주소 그대로).
 */
export async function LocaleLink({ href, ...rest }: Omit<ComponentProps<typeof Link>, "href"> & { href: string }) {
  return <Link href={localePath(await getLocale(), href)} {...rest} />;
}
