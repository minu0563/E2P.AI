"use client";

import { useEffect } from "react";
import { SITE } from "@/lib/site";

/** 화면 안에서 모델만 바꿀 때(페이지 이동 없음) 탭 제목을 맞춘다. */
export function usePageTitle(title: string) {
  useEffect(() => {
    document.title = `${title} | ${SITE.name}`;
  }, [title]);
}
