"use client";

import { useEffect, useLayoutEffect, useRef, useState } from "react";

export type Mark = { id: string; kind: "fit" | "done" | "warn"; start: number; length: number };

const markCls = {
  fit: "border-b-2 border-accent bg-accent-soft/60 hover:bg-accent-soft",
  done: "border-b-2 border-ok/60 hover:bg-surface-2",
  warn: "border-b-2 border-dotted border-warn hover:bg-warn-soft",
};

/**
 * 프롬프트 본문 + 밑줄. 밑줄을 누르면 바로 아래에 설명 카드가 뜬다.
 * 본문 안에는 원문 글자만 둔다 — 고른 부분의 위치를 화면 글자 수로 세기 때문.
 */
export function PromptText({
  text,
  marks,
  active,
  onActive,
  onSelect,
  labels,
  card,
}: {
  text: string;
  marks: Mark[];
  active: string | null;
  onActive: (id: string | null) => void;
  /** 글자를 드래그해 고르면 그 범위를 알린다 */
  onSelect?: (r: { start: number; end: number }) => void;
  labels: Record<Mark["kind"], string>;
  card: (id: string) => React.ReactNode;
}) {
  const wrap = useRef<HTMLDivElement>(null);
  const root = useRef<HTMLDivElement>(null);
  const [at, setAt] = useState<{ top: number; left: number } | null>(null);

  const parts: { text: string; mark?: Mark }[] = [];
  let pos = 0;
  for (const m of [...marks].sort((a, b) => a.start - b.start || b.length - a.length)) {
    if (m.start < pos) continue; // 겹치면 앞의 것만
    if (m.start > pos) parts.push({ text: text.slice(pos, m.start) });
    parts.push({ text: text.slice(m.start, m.start + m.length), mark: m });
    pos = m.start + m.length;
  }
  if (pos < text.length) parts.push({ text: text.slice(pos) });

  // 카드 위치: 누른 밑줄 바로 아래, 화면 밖으로 나가지 않게
  useLayoutEffect(() => {
    const place = () => {
      const el = active ? root.current?.querySelector<HTMLElement>(`[data-mark="${active}"]`) : null;
      if (!el || !wrap.current) return setAt(null);
      const rects = el.getClientRects();
      const r = rects[rects.length - 1];
      const box = wrap.current.getBoundingClientRect();
      const width = Math.min(320, box.width);
      setAt({ top: r.bottom - box.top + 6, left: Math.max(0, Math.min(r.left - box.left, box.width - width)) });
    };
    place();
    window.addEventListener("resize", place);
    return () => window.removeEventListener("resize", place);
  }, [active, text]);

  // 목록에서 골랐을 때 밑줄이 화면 밖이면 보이게
  useEffect(() => {
    if (active) root.current?.querySelector(`[data-mark="${active}"]`)?.scrollIntoView({ block: "nearest", behavior: "smooth" });
  }, [active]);

  useEffect(() => {
    if (!active) return;
    const close = (e: Event) => {
      if (e instanceof KeyboardEvent ? e.key === "Escape" : !wrap.current?.contains(e.target as Node)) onActive(null);
    };
    document.addEventListener("mousedown", close);
    document.addEventListener("keydown", close);
    return () => {
      document.removeEventListener("mousedown", close);
      document.removeEventListener("keydown", close);
    };
  }, [active, onActive]);

  // 고르기: 마우스·키보드·모바일 손잡이 모두 selectionchange로 잡는다 (멈춘 뒤 한 번)
  useEffect(() => {
    if (!onSelect) return;
    let timer: ReturnType<typeof setTimeout>;
    const read = () => {
      const sel = document.getSelection();
      const el = root.current;
      if (!sel || !el || sel.isCollapsed || !sel.rangeCount) return;
      const r = sel.getRangeAt(0);
      if (!el.contains(r.startContainer) || !el.contains(r.endContainer)) return;
      const before = document.createRange();
      before.selectNodeContents(el);
      before.setEnd(r.startContainer, r.startOffset);
      const raw = r.toString();
      const start = before.toString().length + (raw.length - raw.trimStart().length);
      const end = start + raw.trim().length;
      if (end > start) onSelect({ start, end });
    };
    const later = () => {
      clearTimeout(timer);
      timer = setTimeout(read, 250);
    };
    document.addEventListener("selectionchange", later);
    return () => {
      clearTimeout(timer);
      document.removeEventListener("selectionchange", later);
    };
  }, [onSelect]);

  return (
    <div ref={wrap} className="relative">
      <div ref={root} className="border-l-2 border-accent bg-surface p-4 font-mono text-[13px] leading-[1.9] break-words whitespace-pre-wrap">
        {parts.map((p, i) =>
          p.mark ? (
            <span
              key={i}
              role="button"
              tabIndex={0}
              data-mark={p.mark.id}
              title={labels[p.mark.kind]}
              aria-expanded={active === p.mark.id}
              onClick={() => {
                // 드래그로 고르는 중이면 카드를 열지 않는다
                if (document.getSelection()?.isCollapsed !== false) onActive(active === p.mark!.id ? null : p.mark!.id);
              }}
              onKeyDown={(e) => {
                if (e.key !== "Enter" && e.key !== " ") return;
                e.preventDefault();
                onActive(active === p.mark!.id ? null : p.mark!.id);
              }}
              className={`cursor-pointer transition ${markCls[p.mark.kind]} ${active === p.mark.id ? "bg-accent-soft" : ""}`}
            >
              {p.text}
            </span>
          ) : (
            <span key={i}>{p.text}</span>
          ),
        )}
      </div>
      {active && at && (
        <div role="dialog" style={{ top: at.top, left: at.left }} className="absolute z-10 w-80 max-w-full rounded-md border border-line bg-surface p-4 shadow-lg shadow-black/10">
          {card(active)}
        </div>
      )}
    </div>
  );
}
