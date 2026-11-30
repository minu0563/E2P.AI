"use client";

import { useEffect, useState } from "react";
import type { Dictionary } from "@/lib/i18n/dictionaries/ko";
import { FEEDBACK_COMMENT_MAX, FEEDBACK_TAGS, RATINGS, type Rating } from "@/lib/feedback";

/** 이 탭에서 평가 없이 닫은 횟수. 두 번 닫으면 이 탭에서는 더 자동으로 띄우지 않는다 (결과 칸의 '평가하기'로는 언제든 열 수 있다) */
const SNOOZE_KEY = "feedback_dismissed";
export const feedbackSnoozed = () => {
  try {
    return Number(sessionStorage.getItem(SNOOZE_KEY) ?? 0) >= 2;
  } catch {
    return false;
  }
};
const snooze = () => {
  try {
    sessionStorage.setItem(SNOOZE_KEY, String(Number(sessionStorage.getItem(SNOOZE_KEY) ?? 0) + 1));
  } catch {
    /* 저장소를 못 쓰면 무시 */
  }
};

const MARK: Record<Rating, string> = { good: "◎", ok: "○", bad: "△" };

/**
 * 결과가 나오면 화면 오른쪽 아래에 뜨는 평가 카드.
 * 평가(마음에 들어요·보통이에요·아쉬워요) → 이유 고르기 + 평가 문장(선택) → 보내기. 생성 한 건에 한 번, 다시 보내면 덮어쓴다.
 */
export function FeedbackCard({
  requestId,
  t,
  onClose,
  onSent,
}: {
  requestId: string;
  t: Dictionary["result"]["feedback"];
  onClose: () => void;
  onSent: () => void;
}) {
  const [shown, setShown] = useState(false);
  const [rating, setRating] = useState<Rating | null>(null);
  const [tags, setTags] = useState<string[]>([]);
  const [comment, setComment] = useState("");
  const [state, setState] = useState<"idle" | "sending" | "done" | "error">("idle");

  // 결과를 먼저 보게 잠깐 뒤에 미끄러져 들어온다
  useEffect(() => {
    const id = setTimeout(() => setShown(true), 600);
    return () => clearTimeout(id);
  }, []);

  useEffect(() => {
    if (state !== "done") return;
    const id = setTimeout(onSent, 1800);
    return () => clearTimeout(id);
  }, [state, onSent]);

  function close() {
    if (state === "done") return onSent();
    if (!rating) snooze();
    onClose();
  }

  async function send() {
    if (!rating) return;
    setState("sending");
    try {
      const r = await fetch("/api/feedback", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ kind: "rate", requestId, rating, tags, comment }),
      });
      setState(r.ok ? "done" : "error");
    } catch {
      setState("error");
    }
  }

  return (
    <div
      role="dialog"
      aria-labelledby="fb-title"
      className={`fixed right-4 bottom-4 left-4 z-40 mx-auto max-w-sm transition-all duration-300 sm:left-auto ${
        shown ? "translate-y-0 opacity-100" : "pointer-events-none translate-y-4 opacity-0"
      }`}
    >
      <div className="rounded-lg border border-line bg-surface p-4 shadow-2xl shadow-black/40">
        {state === "done" ? (
          <div className="py-3 text-center">
            <p className="text-sm font-semibold">{t.thanks}</p>
            <p className="mt-1 text-xs text-muted">{t.thanksSub}</p>
          </div>
        ) : (
          <>
            <div className="flex items-start justify-between gap-3">
              <div>
                <p id="fb-title" className="text-sm font-semibold">
                  {t.title}
                </p>
                <p className="mt-0.5 text-xs text-muted">{t.sub}</p>
              </div>
              <button onClick={close} aria-label={t.close} className="-mt-1 -mr-1 rounded px-1.5 py-0.5 text-muted hover:bg-bg hover:text-text">
                ×
              </button>
            </div>

            <div role="radiogroup" aria-label={t.title} className="mt-3 grid grid-cols-3 gap-2">
              {RATINGS.map((r) => (
                <button
                  key={r}
                  role="radio"
                  aria-checked={rating === r}
                  onClick={() => {
                    setRating(r);
                    setTags([]);
                  }}
                  className={`flex flex-col items-center gap-1 rounded-md border px-2 py-2.5 text-xs transition ${
                    rating === r ? "border-line bg-text font-semibold text-bg" : "border-border text-muted hover:border-line hover:text-text"
                  }`}
                >
                  <span aria-hidden className="font-mono text-base leading-none">
                    {MARK[r]}
                  </span>
                  {t.ratings[r]}
                </button>
              ))}
            </div>

            {rating && (
              <div className="mt-3 space-y-3">
                <div>
                  <p className="mb-1.5 text-xs text-muted">{t.why}</p>
                  <div className="flex flex-wrap gap-1.5">
                    {FEEDBACK_TAGS[rating].map((tag) => {
                      const on = tags.includes(tag);
                      return (
                        <button
                          key={tag}
                          aria-pressed={on}
                          onClick={() => setTags((x) => (on ? x.filter((y) => y !== tag) : [...x, tag]))}
                          className={`rounded-full border px-2.5 py-1 text-[11px] transition ${
                            on ? "border-accent bg-accent-soft text-text" : "border-border text-muted hover:border-line hover:text-text"
                          }`}
                        >
                          {t.tags[tag] ?? tag}
                        </button>
                      );
                    })}
                  </div>
                </div>
                <textarea
                  value={comment}
                  onChange={(e) => setComment(e.target.value)}
                  maxLength={FEEDBACK_COMMENT_MAX}
                  rows={3}
                  placeholder={t.placeholder}
                  className="w-full resize-none rounded-md border border-border bg-bg px-3 py-2 text-sm outline-none transition focus:border-line"
                />
                {state === "error" && <p className="text-xs text-danger">{t.error}</p>}
                <div className="flex items-center justify-end gap-2">
                  <button onClick={close} className="btn btn-ghost px-3 py-1.5 text-xs">
                    {t.later}
                  </button>
                  <button onClick={send} disabled={state === "sending"} className="btn btn-primary px-3 py-1.5 text-xs disabled:opacity-50">
                    {t.send}
                  </button>
                </div>
              </div>
            )}
          </>
        )}
      </div>
    </div>
  );
}
