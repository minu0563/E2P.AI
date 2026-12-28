import type { Locale } from "@/lib/i18n/config";

type L = Record<Locale, string>;

export type NewsItem = {
  /** 공개한 달 (YYYY-MM) */
  month: string;
  kind: "web" | "extension";
  title: L;
  body: L;
  /** 자세한 글(/news/...) 또는 그 기능의 화면 */
  href: string;
  link: L;
};

/** 새 소식(/news). 새 업데이트는 맨 위에 추가한다. 사용자에게 보이는 변화만 적는다 */
export const NEWS: NewsItem[] = [
  {
    month: "2026-12",
    kind: "web",
    title: { ko: "프롬프트 편집기가 생겼습니다", en: "New: prompt editor" },
    body: {
      ko: "가지고 있던 프롬프트를 내 사진에 맞게 고칩니다. 안 맞는 곳에 밑줄이 생기고, 카메라나 동작은 한 줄로 수정을 요청할 수 있습니다.",
      en: "Adjust a prompt you already have to your own photo. Parts that don't match are underlined, and you can request camera or motion changes in one line.",
    },
    href: "/edit",
    link: { ko: "편집기 열기", en: "Open the editor" },
  },
  {
    month: "2026-12",
    kind: "web",
    title: { ko: "로그인 없이 써 볼 수 있습니다", en: "Try it without signing in" },
    body: {
      ko: "첫 화면에서 사진 한 장과 한 줄 요청으로 바로 만들어 볼 수 있습니다. 하루 정해진 횟수만큼 선착순으로 열립니다.",
      en: "Make a prompt right on the home page with one photo and one line. A set number of tries opens each day, first come, first served.",
    },
    href: "/",
    link: { ko: "첫 화면으로", en: "Go to the home page" },
  },
  {
    month: "2026-12",
    kind: "extension",
    title: { ko: "크롬 익스텐션을 공개했습니다", en: "The Chrome extension is out" },
    body: {
      ko: "보던 페이지를 떠나지 않고 크롬 옆 패널에서 프롬프트를 만듭니다. 왜 만들었는지, 무엇을 할 수 있는지 정리했습니다.",
      en: "Write prompts in Chrome's side panel without leaving the page you're on. Here's why we made it and what it does.",
    },
    href: "/news/chrome-extension",
    link: { ko: "자세히 보기", en: "Read more" },
  },
  {
    month: "2026-12",
    kind: "web",
    title: { ko: "모델별 가이드를 새로 썼습니다", en: "Rewritten model guides" },
    body: {
      ko: "MiniMax H3와 Wan 2.2 프롬프트를 직접 쓰는 방법을 구조부터 예시까지 설명합니다.",
      en: "How to write MiniMax H3 and Wan 2.2 prompts yourself, from structure to examples.",
    },
    href: "/guide",
    link: { ko: "가이드 보기", en: "See the guides" },
  },
  {
    month: "2026-11",
    kind: "web",
    title: { ko: "Wan 2.2 지원과 프롬프트 변환기", en: "Wan 2.2 support and the prompt converter" },
    body: {
      ko: "Wan 2.2용 프롬프트도 만들 수 있습니다. 이미 만든 프롬프트는 변환기에서 다른 모델 형식으로 바꿀 수 있습니다.",
      en: "You can now write prompts for Wan 2.2 too, and turn an existing prompt into another model's format with the converter.",
    },
    href: "/convert",
    link: { ko: "변환기 열기", en: "Open the converter" },
  },
  {
    month: "2026-11",
    kind: "web",
    title: { ko: "시작·끝 이미지", en: "Start and end frames" },
    body: {
      ko: "첫 장면과 마지막 장면 사진을 넣으면 그 사이의 움직임을 프롬프트로 씁니다. MiniMax H3에서 쓸 수 있습니다.",
      en: "Add a first and a last frame, and get a prompt for the motion between them. Available for MiniMax H3.",
    },
    href: "/generate/h3",
    link: { ko: "생성기 열기", en: "Open the generator" },
  },
];

export function monthLabel(month: string, locale: Locale) {
  const [y, m] = month.split("-").map(Number);
  return locale === "ko" ? `${y}년 ${m}월` : new Intl.DateTimeFormat("en", { month: "long", year: "numeric", timeZone: "UTC" }).format(Date.UTC(y, m - 1, 1));
}
