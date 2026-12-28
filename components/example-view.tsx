"use client";

import { useState } from "react";
import type { Dictionary } from "@/lib/i18n/dictionaries/ko";
import type { Locale } from "@/lib/i18n/config";
import type { ShowcaseItem } from "@/lib/showcase";

type T = Dictionary["home"]["showcase"];

/** 시작·끝 이미지 예시와 로그인한 사람은 생성기로, 나머지는 메인의 로그인 없는 체험으로 보낸다 */
const tryHref = (x: ShowcaseItem, locale: Locale, trial: boolean) =>
  trial && !x.imageEnd ? `/${locale}?example=${x.id}` : `/${locale}/generate/h3?example=${x.id}`;

/** 첫 화면: 예시 하나를 크게, 아래 썸네일로 바꾼다. 고른 예시의 영상만 불러온다 */
export function ExamplePicker({ items, locale, trial, t }: { items: ShowcaseItem[]; locale: Locale; trial: boolean; t: T }) {
  const [id, setId] = useState(items[0].id);
  const item = items.find((x) => x.id === id) ?? items[0];
  return (
    <div>
      <div role="group" aria-label={t.choose} className="mb-8 grid grid-cols-4 gap-2 sm:flex sm:gap-3">
        {items.map((x) => (
          <button
            key={x.id}
            type="button"
            aria-pressed={x.id === id}
            onClick={() => setId(x.id)}
            className="group flex flex-col gap-2 text-left sm:flex-row sm:items-center sm:rounded-lg sm:border sm:border-border sm:py-1.5 sm:pr-4 sm:pl-1.5 sm:aria-pressed:border-text"
          >
            {/* eslint-disable-next-line @next/next/no-img-element -- 작은 정적 썸네일 */}
            <img
              src={x.thumb}
              alt=""
              width={200}
              height={200}
              className="aspect-square w-full rounded-md border-2 border-transparent object-cover group-aria-pressed:border-accent sm:w-12 sm:border-0"
            />
            <span className="text-xs leading-snug text-muted group-aria-pressed:font-semibold group-aria-pressed:text-text sm:text-sm">{x.title[locale]}</span>
          </button>
        ))}
      </div>
      <ExampleView key={item.id} item={item} locale={locale} trial={trial} t={t} autoPlay />
    </div>
  );
}

/** 이미지, 프롬프트, 영상 한 벌. 세로 예시는 세 칸, 가로 예시는 이미지와 영상을 나란히 두고 프롬프트를 아래에 */
export function ExampleView({ item, locale, trial, t, autoPlay }: { item: ShowcaseItem; locale: Locale; trial: boolean; t: T; autoPlay?: boolean }) {
  const [copied, setCopied] = useState(false);
  const ratio = item.wide ? "aspect-video" : "aspect-[9/16]";
  const media = `relative overflow-hidden rounded-lg border border-border bg-surface ${ratio}`;
  const cell = item.wide ? "flex flex-col" : "mx-auto flex w-full max-w-[300px] flex-col lg:max-w-none";
  return (
    <div className={`grid items-stretch gap-6 ${item.wide ? "lg:grid-cols-2" : "lg:grid-cols-[1fr_1.35fr_1fr]"}`}>
      <figure className={cell}>
        <Label n={item.wide ? undefined : 1} text={t.image} />
        <div className={media}>
          {/* eslint-disable-next-line @next/next/no-img-element -- 정적 예시 이미지 */}
          <img src={item.image} alt={item.title[locale]} loading="lazy" className="size-full object-cover" />
          {item.imageEnd && (
            <span className="absolute right-3 bottom-3 w-[34%] overflow-hidden rounded-md border-2 border-bg shadow-lg">
              {/* eslint-disable-next-line @next/next/no-img-element -- 정적 예시 이미지 */}
              <img src={item.imageEnd} alt={t.imageEnd} loading="lazy" className="w-full" />
              <span className="absolute top-1 left-1 rounded bg-text/80 px-1.5 py-0.5 text-[10px] text-bg">{t.imageEnd}</span>
            </span>
          )}
        </div>
      </figure>

      <figure className={`flex min-w-0 flex-col ${item.wide ? "lg:order-last lg:col-span-2" : ""}`}>
        <Label n={item.wide ? undefined : 2} text={t.prompt} />
        <div className="flex flex-1 flex-col rounded-lg bg-text p-5 text-bg">
          <p className="font-mono text-[11px] opacity-50">{t.request}</p>
          <p className="mt-1 text-lg font-semibold tracking-tight">“{item.request[locale]}”</p>
          <div className="my-4 h-px bg-bg/15" />
          <pre
            tabIndex={0}
            className={`flex-1 overflow-y-auto pr-2 font-mono [scrollbar-color:var(--faint)_transparent] [scrollbar-width:thin] text-[11.5px] leading-relaxed whitespace-pre-wrap opacity-80 ${item.wide ? "max-h-56" : "max-h-72 lg:max-h-[26rem]"}`}
          >
            {item.prompt}
          </pre>
          <div className="mt-5 flex flex-wrap gap-2">
            <a href={tryHref(item, locale, trial)} className="btn bg-accent px-4 py-2.5 text-sm text-accent-fg hover:opacity-90">
              {t.try} <span aria-hidden>→</span>
            </a>
            <button
              type="button"
              onClick={async () => {
                try {
                  await navigator.clipboard.writeText(item.prompt);
                  setCopied(true);
                  setTimeout(() => setCopied(false), 1800);
                } catch {
                  /* 권한이 없으면 직접 골라 복사 */
                }
              }}
              className="btn border border-bg/25 px-4 py-2.5 text-sm text-bg hover:border-bg/60"
            >
              {copied ? t.copied : t.copy}
            </button>
          </div>
        </div>
      </figure>

      <figure className={cell}>
        <Label n={item.wide ? undefined : 3} text={t.video} />
        <div className={media}>
          <video
            src={item.video}
            poster={item.image}
            {...(autoPlay ? { autoPlay: true, muted: true, loop: true, preload: "metadata" } : { controls: true, loop: true, preload: "none" })}
            playsInline
            aria-label={`${item.title[locale]} ${t.video}`}
            className="size-full object-cover"
          />
        </div>
      </figure>
    </div>
  );
}

/** 가로 예시는 넓은 화면에서 영상이 프롬프트보다 먼저 와서 번호를 붙이지 않는다 */
function Label({ n, text }: { n?: number; text: string }) {
  return (
    <figcaption className="mb-3 flex items-baseline gap-2">
      {n && <span className="font-mono text-xs text-accent">0{n}</span>}
      <span className="font-semibold">{text}</span>
    </figcaption>
  );
}
