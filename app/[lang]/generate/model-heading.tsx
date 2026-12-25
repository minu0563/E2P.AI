"use client";

import { usePathname } from "next/navigation";
import { usePageTitle } from "@/lib/use-page-title";

/** 생성기 큰 제목. 탭으로 모델을 바꾸면 주소만 바뀌므로(replaceState) 주소를 보고 모델 이름을 맞춘다 */
export function ModelHeading({ titles, initial }: { titles: Record<string, string>; initial: string }) {
  const slug = usePathname().split("/").pop() ?? "";
  const title = titles[slug] ?? titles[initial];
  usePageTitle(title);
  return <h1 className="text-4xl font-bold tracking-[-0.035em]">{title}</h1>;
}
