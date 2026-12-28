"use client";

import { useEffect, useRef, useState } from "react";
import { CopyPrompt, tryHref } from "@/components/example-view";
import type { Dictionary } from "@/lib/i18n/dictionaries/ko";
import type { Locale } from "@/lib/i18n/config";
import type { ShowcaseItem } from "@/lib/showcase";

type T = Dictionary["home"]["showcase"];
type Props = { locale: Locale; trial: boolean; t: T };

/**
 * 예시 갤러리: 시작 이미지만 모아 두고, 누르면 팝업에 영상·요청·프롬프트를 보여준다.
 * 어떤 예시가 열렸는지는 주소의 #이름으로 기억한다 → 링크로 바로 열 수 있고, 휴대폰 뒤로 가기로 팝업이 닫힌다.
 */
export function ExampleGallery({ items, ...rest }: Props & { items: ShowcaseItem[] }) {
  const [openId, setOpenId] = useState<string | null>(null);
  const openedHere = useRef(false);

  useEffect(() => {
    const sync = () => setOpenId(window.location.hash.slice(1) || null);
    sync();
    window.addEventListener("hashchange", sync);
    return () => window.removeEventListener("hashchange", sync);
  }, []);

  function close() {
    if (openedHere.current) {
      openedHere.current = false;
      window.history.back(); // hashchange가 닫는다
    } else {
      window.history.replaceState(null, "", window.location.pathname);
      setOpenId(null);
    }
  }

  return (
    <>
      {/* 가로·세로 사진이 섞여도 한 줄의 높이가 같게: 너비를 비율대로 나눈다 */}
      <ul className="mt-10 flex flex-wrap gap-2 [--h:36vw] sm:gap-3 sm:[--h:200px] lg:[--h:260px]">
        {items.map((x) => {
          const r = x.wide ? 16 / 9 : 9 / 16;
          return (
            <li key={x.id} style={{ flex: `${r} 1 calc(var(--h) * ${r})`, maxWidth: `calc(var(--h) * ${r * 1.6})` }}>
              <a
                href={`#${x.id}`}
                onClick={() => (openedHere.current = true)}
                aria-haspopup="dialog"
                className="group relative block overflow-hidden rounded-lg bg-surface outline-offset-2"
                style={{ aspectRatio: r }}
              >
                {/* eslint-disable-next-line @next/next/no-img-element -- 정적 예시 이미지 */}
                <img src={x.image} alt={x.title[rest.locale]} loading="lazy" className="size-full object-cover transition duration-500 group-hover:scale-[1.03]" />
                <span aria-hidden className="absolute right-2 bottom-2 grid size-8 place-items-center rounded-full bg-black/60 pl-0.5 text-[11px] text-white transition group-hover:bg-accent sm:right-3 sm:bottom-3 sm:size-10 sm:text-sm">
                  ▶
                </span>
              </a>
            </li>
          );
        })}
        {/* 마지막 줄의 사진이 지나치게 커지지 않게 남는 자리를 채운다 */}
        <li aria-hidden className="grow-[999]" />
      </ul>
      {items.map((x) => (
        <ExampleDialog key={x.id} item={x} open={openId === x.id} onClose={close} {...rest} />
      ))}
    </>
  );
}

/** 넓은 화면: 영상이 대부분, 오른쪽에 요청·프롬프트. 좁은 화면: 영상 아래에 글, 버튼은 맨 아래 고정 */
function ExampleDialog({ item, open, onClose, locale, trial, t }: Props & { item: ShowcaseItem; open: boolean; onClose: () => void }) {
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const d = ref.current;
    if (!d || !open) return;
    d.showModal();
    document.body.style.overflow = "hidden";
    return () => {
      d.close();
      document.body.style.overflow = "";
    };
  }, [open]);

  const thumb = "h-14 rounded object-cover";
  return (
    <dialog
      ref={ref}
      aria-label={item.title[locale]}
      onCancel={(e) => {
        e.preventDefault(); // Esc도 주소를 되돌리며 닫는다
        onClose();
      }}
      onClick={(e) => e.target === e.currentTarget && onClose()}
      className="m-0 h-dvh max-h-none w-full max-w-none overflow-hidden bg-bg text-text backdrop:bg-black/75 lg:m-auto lg:h-fit lg:w-fit lg:rounded-xl"
    >
      <div className="flex h-full flex-col lg:h-auto lg:min-h-[440px] lg:flex-row">
        <div className="flex shrink-0 items-center justify-center bg-black">
          {/* 열렸을 때만 영상을 불러온다 */}
          {open && (
            <video
              src={item.video}
              poster={item.image}
              autoPlay
              muted
              loop
              controls
              playsInline
              aria-label={`${item.title[locale]} ${t.video}`}
              className={
                item.wide
                  ? "aspect-video w-full object-cover lg:w-[min(calc(96vw-360px),1000px,calc(84vh*16/9))]"
                  : "aspect-[9/16] h-[52dvh] object-cover lg:h-[min(84vh,800px)]"
              }
            />
          )}
        </div>

        <div className="relative min-h-0 flex-1 lg:w-[360px] lg:flex-none">
          <div className="flex h-full flex-col p-4 lg:absolute lg:inset-0 lg:p-5">
            <div className="flex items-start justify-between gap-3">
              <h2 className="text-lg font-bold tracking-tight">{item.title[locale]}</h2>
              <button type="button" onClick={onClose} aria-label={t.close} className="-mt-1.5 -mr-2 grid size-9 shrink-0 place-items-center rounded-full text-muted hover:bg-surface hover:text-text">
                ✕
              </button>
            </div>
            <div className="mt-2 min-h-0 flex-1 overflow-y-auto pr-1 [scrollbar-color:var(--faint)_transparent] [scrollbar-width:thin]">
              <div className="flex gap-2">
                {/* eslint-disable-next-line @next/next/no-img-element -- 정적 예시 이미지 */}
                <img src={item.image} alt={t.image} loading="lazy" className={thumb} />
                {/* eslint-disable-next-line @next/next/no-img-element -- 정적 예시 이미지 */}
                {item.imageEnd && <img src={item.imageEnd} alt={t.imageEnd} loading="lazy" className={thumb} />}
              </div>
              <h3 className="mt-4 text-xs text-muted">{t.request}</h3>
              <p className="mt-1 leading-snug font-semibold">{item.request[locale]}</p>
              <h3 className="mt-5 text-xs text-muted">{t.prompt}</h3>
              <pre className="mt-1.5 font-mono text-[11.5px] leading-relaxed whitespace-pre-wrap text-muted">{item.prompt}</pre>
            </div>
            <div className="mt-4 grid gap-2">
              <a href={tryHref(item, locale, trial)} className="btn justify-center bg-accent px-4 py-3 text-sm text-accent-fg hover:opacity-90">
                {t.try} <span aria-hidden>→</span>
              </a>
              <CopyPrompt prompt={item.prompt} t={t} className="btn justify-center border border-border px-4 py-2.5 text-sm hover:border-line" />
            </div>
          </div>
        </div>
      </div>
    </dialog>
  );
}
