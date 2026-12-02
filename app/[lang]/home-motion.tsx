"use client";

import { useEffect, useRef, useState } from "react";

/**
 * 스크롤 등장 애니메이션: [data-reveal] 요소가 화면에 들어오면 is-in을 붙인다(한 번만).
 * JS가 돌기 전·검색 로봇에게는 내용이 그대로 보인다(숨김은 html.reveal-on일 때만).
 */
export function ScrollReveal() {
  useEffect(() => {
    const root = document.documentElement;
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches || !("IntersectionObserver" in window)) return;
    const els = Array.from(document.querySelectorAll<HTMLElement>("[data-reveal]"));
    // 이미 화면 위쪽을 지난 요소는 숨기지 않는다 (뒤로 가기로 중간에 들어온 경우)
    for (const el of els) if (el.getBoundingClientRect().bottom < 0) el.classList.add("is-in");
    root.classList.add("reveal-on");
    const io = new IntersectionObserver(
      (entries) => {
        for (const e of entries) {
          if (!e.isIntersecting) continue;
          e.target.classList.add("is-in");
          io.unobserve(e.target);
        }
      },
      { rootMargin: "0px 0px -12% 0px", threshold: 0.12 },
    );
    els.forEach((el) => io.observe(el));
    // 빠르게 휙 넘기면 관찰 신호 없이 지나칠 수 있다: 화면 위로 지나간 요소는 스크롤 때 바로 보이게
    let raf = 0;
    const onScroll = () => {
      if (raf) return;
      raf = requestAnimationFrame(() => {
        raf = 0;
        for (const el of els) {
          if (!el.classList.contains("is-in") && el.getBoundingClientRect().top < window.innerHeight * 0.88) {
            el.classList.add("is-in");
            io.unobserve(el);
          }
        }
      });
    };
    window.addEventListener("scroll", onScroll, { passive: true });
    return () => {
      window.removeEventListener("scroll", onScroll);
      cancelAnimationFrame(raf);
      io.disconnect();
      root.classList.remove("reveal-on");
    };
  }, []);
  return null;
}

/** 첫 화면 데모: 요청을 한 글자씩 치고, 다 치면 프롬프트가 나타난다. 화면에 보일 때마다 다시 */
export function TypingDemo({ request, prompt, label }: { request: string; prompt: string; label: string }) {
  const [n, setN] = useState(request.length);
  const [done, setDone] = useState(true);
  const ref = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    let timer: ReturnType<typeof setTimeout> | undefined;
    const run = () => {
      clearTimeout(timer);
      setDone(false);
      setN(0);
      let i = 0;
      const tick = () => {
        i += 1;
        setN(i);
        if (i < request.length) timer = setTimeout(tick, 70);
        else timer = setTimeout(() => setDone(true), 350);
      };
      timer = setTimeout(tick, 500);
    };
    const io = new IntersectionObserver(([e]) => e.isIntersecting && run(), { threshold: 0.4 });
    if (ref.current) io.observe(ref.current);
    return () => {
      io.disconnect();
      clearTimeout(timer);
    };
  }, [request]);

  return (
    <div ref={ref} className="home-demo rounded-xl border border-line bg-surface/60 p-5 shadow-[0_30px_80px_-40px_rgba(0,0,0,0.45)]">
      <div className="flex items-center gap-1.5 pb-4">
        <span className="size-2.5 rounded-full bg-border" />
        <span className="size-2.5 rounded-full bg-border" />
        <span className="size-2.5 rounded-full bg-border" />
        <span className="ml-3 font-mono text-[11px] text-faint">{label}</span>
      </div>
      <p className="min-h-[2.25rem] text-2xl font-semibold tracking-tight">
        “{request.slice(0, n)}
        <span aria-hidden className={`home-caret ${done ? "opacity-0" : ""}`}>|</span>”
      </p>
      <p aria-hidden className="home-arrow my-3 font-mono text-accent">↓</p>
      <pre
        className={`border-l-2 border-accent pl-4 font-mono text-[12px] leading-relaxed whitespace-pre-wrap text-muted transition-all duration-700 ${
          done ? "translate-y-0 opacity-100" : "translate-y-2 opacity-0"
        }`}
      >
        {prompt}
      </pre>
    </div>
  );
}
