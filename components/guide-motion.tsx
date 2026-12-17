"use client";

import { useEffect, useRef, useState } from "react";

/**
 * 가이드 목차: 옆에 고정, 지금 읽는 섹션(h2 id)을 강조한다.
 */
export function GuideToc({ title, items }: { title: string; items: { id: string; label: string }[] }) {
  const [active, setActive] = useState(items[0]?.id);
  useEffect(() => {
    const els = items.map((i) => document.getElementById(i.id)).filter((e): e is HTMLElement => !!e);
    // 화면 위쪽 30%를 지난 마지막 제목이 지금 섹션 (빠르게 건너뛰어도 맞게 스크롤마다 계산)
    let raf = 0;
    const update = () => {
      raf = 0;
      const line = window.innerHeight * 0.3;
      let cur = els[0]?.id;
      for (const el of els) if (el.getBoundingClientRect().top <= line) cur = el.id;
      if (cur) setActive(cur);
    };
    const onScroll = () => {
      if (!raf) raf = requestAnimationFrame(update);
    };
    onScroll(); // 처음 열었을 때(중간 위치로 들어온 경우 포함)
    window.addEventListener("scroll", onScroll, { passive: true });
    return () => {
      window.removeEventListener("scroll", onScroll);
      cancelAnimationFrame(raf);
    };
  }, [items]);
  return (
    <nav aria-label={title} className="hidden md:block">
      <p className="label">{title}</p>
      <ol className="not-prose mt-4 space-y-2 border-l border-border text-sm">
        {items.map((i) => (
          <li key={i.id}>
            <a
              href={`#${i.id}`}
              className={`-ml-px block border-l-2 py-0.5 pl-3 transition-colors ${
                active === i.id ? "border-accent font-semibold text-text" : "border-transparent text-muted hover:text-text"
              }`}
            >
              {i.label}
            </a>
          </li>
        ))}
      </ol>
    </nav>
  );
}

/**
 * 프롬프트 해부도: 왼쪽 프롬프트는 따라오고, 오른쪽 설명을 스크롤하면 해당 부분이 강조된다.
 * parts[i].text를 이어 붙인 것이 실제 프롬프트다(줄바꿈 포함).
 */
export function PromptAnatomy({ parts, fullLabel }: { parts: { text: string; title: string; note: string }[]; /** 작은 화면에서 접힌 전체 프롬프트 제목 */ fullLabel: string }) {
  const [active, setActive] = useState(0);
  const refs = useRef<(HTMLLIElement | null)[]>([]);
  useEffect(() => {
    // 화면 가운데를 지난 마지막 설명이 지금 강조할 부분 (빠르게 건너뛰어도 맞게 스크롤마다 계산)
    let raf = 0;
    const update = () => {
      raf = 0;
      const line = window.innerHeight * 0.55;
      let cur = 0;
      refs.current.forEach((el, i) => {
        if (el && el.getBoundingClientRect().top <= line) cur = i;
      });
      setActive(cur);
    };
    const onScroll = () => {
      if (!raf) raf = requestAnimationFrame(update);
    };
    onScroll(); // 처음 열었을 때(중간 위치로 들어온 경우 포함)
    window.addEventListener("scroll", onScroll, { passive: true });
    return () => {
      window.removeEventListener("scroll", onScroll);
      cancelAnimationFrame(raf);
    };
  }, []);
  return (
    <div className="not-prose my-8 grid gap-6 lg:gap-8 lg:grid-cols-[1fr_260px]">
      {/* 작은 화면: 따라오는 프롬프트 대신 설명마다 해당 줄을 붙이고, 전체는 접어 둔다 */}
      <details className="group rounded-lg border border-border bg-surface lg:hidden">
        <summary className="flex cursor-pointer list-none items-center justify-between px-4 py-3 text-sm font-semibold">
          {fullLabel}
          <span className="font-mono text-xs text-muted transition group-open:rotate-180">▾</span>
        </summary>
        <pre className="border-t border-border p-4 font-mono text-[11px] leading-relaxed whitespace-pre-wrap break-words text-muted">
          {parts.map((p) => p.text).join("")}
        </pre>
      </details>
      <div className="hidden lg:sticky lg:top-24 lg:block lg:self-start">
        <pre className="rounded-lg border border-line bg-surface p-5 font-mono text-[12px] leading-relaxed whitespace-pre-wrap">
          {parts.map((p, i) => (
            <span
              key={i}
              className={`rounded-sm transition-all duration-500 ${
                i === active ? "bg-accent/20 text-text" : "text-faint"
              }`}
            >
              {p.text}
            </span>
          ))}
        </pre>
      </div>
      <ul className="not-prose space-y-8 lg:space-y-[30vh] lg:py-[10vh]">
        {parts.map((p, i) => (
          <li
            key={p.title}
            data-i={i}
            ref={(el) => {
              refs.current[i] = el;
            }}
          >
            {/* 문서 목록 스타일(li 왼쪽 여백 0)과 겹치지 않게 테두리·여백은 안쪽 칸에 */}
            <div className={`border-l-2 pl-4 transition-colors duration-500 ${i === active ? "border-accent" : "border-border"}`}>
              <p className="font-mono text-xs text-accent">0{i + 1}</p>
              <p className="mt-1 font-semibold text-text">{p.title}</p>
              <pre className="mt-3 rounded-md border border-border bg-surface px-3 py-2.5 font-mono text-[11px] leading-relaxed whitespace-pre-wrap break-words text-text lg:hidden">
                {p.text.trim()}
              </pre>
              <p className="mt-2 text-sm leading-relaxed text-muted">{p.note}</p>
            </div>
          </li>
        ))}
      </ul>
    </div>
  );
}
