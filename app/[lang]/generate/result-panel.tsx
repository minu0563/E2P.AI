"use client";

import Link from "next/link";
import { useState } from "react";
import type { Dictionary } from "@/lib/i18n/dictionaries/ko";
import { fmt } from "@/lib/i18n/format";
import type { FieldKey } from "@/lib/profile";

export type Result =
  | {
      ok: true;
      requestId: string;
      prompt: string;
      /** 부정 프롬프트 (Wan 등). 따로 복사한다 */
      negativePrompt?: string;
      filled: Partial<Record<FieldKey, string>>;
      /** 안내 코드 (neutralized, dialogue_long). 모르는 코드는 표시하지 않는다 */
      notices: string[];
      meta: { shot_type: string; viewpoint: string };
      timings: { totalMs: number };
      debug?: string[];
      /** 기록에서 불러온 결과 */
      loaded?: boolean;
    }
  | {
      ok: false;
      requestId?: string;
      code: string;
      message: string;
      debug?: string[];
      /** 차단 크레딧 안내: 이번에 차감됨 / 다음부터 차감됨 */
      creditNotice?: "blockFee" | "blockWarn" | null;
      /** 연속 차단 안내: 경고 / 이번 차단으로 일시 제한됨 */
      abuseNotice?: "abuseWarn" | "abuseRestricted" | null;
    };

/** 큐 진행 상태 */
export type Progress = { status: "active"; stage: "analyzing" | "writing" };

const APPEALABLE = ["AGE_UNCERTAIN", "SEXUAL_IMAGE", "SEXUAL_REQUEST", "THIRD_PARTY_CLAIM", "MODE_RESTRICTED", "OUTPUT_FILTER", "RESTRICTED"];

/** 개발 모드에서만 서버가 debug를 보낸다 */
function DebugBox({ lines, title }: { lines?: string[]; title: string }) {
  if (!lines?.length) return null;
  return (
    <details open className="mt-3 border border-dashed border-border p-3 text-xs text-muted">
      <summary className="cursor-pointer font-medium">{title}</summary>
      <ul className="mt-2 space-y-0.5 font-mono">
        {lines.map((l, i) => (
          <li key={i}>{l}</li>
        ))}
      </ul>
    </details>
  );
}

function sendFeedback(requestId: string, kind: "copy" | "like" | "dislike") {
  fetch("/api/feedback", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ requestId, kind }),
  }).catch(() => {});
}

export function ResultPanel({
  result,
  loading,
  elapsed,
  progress,
  onRegenerate,
  canRegenerate,
  settings,
  t,
}: {
  result: Result | null;
  loading: boolean;
  elapsed: number;
  progress?: Progress | null;
  onRegenerate: () => void;
  canRegenerate: boolean;
  /** 생성할 때 고른 길이·비율 (H3에서 같게 맞추도록 안내) */
  settings?: { duration: number; aspectRatio: string; fps?: number } | null;
  t: Dictionary["result"];
}) {
  const [copied, setCopied] = useState(false);
  const [copiedNeg, setCopiedNeg] = useState(false);
  const [vote, setVote] = useState<"like" | "dislike" | null>(null);
  const [lastId, setLastId] = useState<string | undefined>();

  // 새 결과가 오면 상태 초기화
  if (result?.requestId !== lastId) {
    setLastId(result?.requestId);
    setCopied(false);
    setCopiedNeg(false);
    setVote(null);
  }

  const [appealBefore, appealAfter] = t.appeal.split("{link}");

  return (
    <section className="flex min-h-96 flex-col rounded-md bg-surface lg:sticky lg:top-20 lg:mt-11 lg:self-start">
      <div className="flex flex-1 flex-col p-5">
        {loading && (
          <div className="flex flex-1 flex-col justify-center gap-2 py-14 font-mono text-sm text-muted">
            <p>
              {progress?.stage === "writing" ? t.writing : progress?.stage === "analyzing" ? t.analyzing : t.sending}
              <span className="animate-pulse">▍</span>
            </p>
            <p className="text-xs text-faint tabular-nums">{elapsed}s</p>
          </div>
        )}

        {!loading && !result && (
          <div className="flex flex-1 items-center py-14 text-sm whitespace-pre-line text-faint">{t.empty}</div>
        )}

        {!loading && result && !result.ok && (
          <div className="border-l-2 border-danger bg-danger-soft p-4 text-sm text-danger">
            <p>{result.message}</p>
            {result.creditNotice && (
              <p className="mt-2 text-xs font-medium">{t[result.creditNotice]}</p>
            )}
            {result.abuseNotice && <p className="mt-2 text-xs font-semibold">{t[result.abuseNotice]}</p>}
            {result.code === "LOGIN_REQUIRED" && (
              <Link href="/login?next=/generate" className="btn btn-primary mt-3 px-3 py-1.5 text-xs">
                {t.loginCta}
              </Link>
            )}
            {APPEALABLE.includes(result.code) && (
              <p className="mt-2 text-xs opacity-80">
                {appealBefore}
                <Link href={result.requestId ? `/inquiry?id=${result.requestId}` : "/inquiry"} className="underline">
                  {t.appealLink}
                </Link>
                {appealAfter}
              </p>
            )}
            <DebugBox lines={result.debug} title={t.debug} />
          </div>
        )}

        {!loading && result?.ok && (
          <div className="flex flex-col gap-3">
            {result.notices
              .map((n) => (n === "neutralized" ? t.neutralized : n === "dialogue_long" ? t.dialogueLong : null))
              .filter(Boolean)
              .map((msg) => (
                <p key={msg} className="border-l-2 border-warn bg-warn-soft px-3 py-2 text-xs text-warn">
                  {msg}
                </p>
              ))}

            <pre className="max-h-[30rem] overflow-auto border-l-2 border-accent bg-bg p-4 font-mono text-[12.5px] leading-relaxed whitespace-pre-wrap">
              {result.prompt}
            </pre>

            <div className="flex flex-wrap items-center gap-2">
              <button
                onClick={async () => {
                  await navigator.clipboard.writeText(result.prompt);
                  setCopied(true);
                  sendFeedback(result.requestId, "copy");
                }}
                className="btn btn-primary"
              >
                {copied ? t.copied : t.copy}
              </button>
              <button onClick={onRegenerate} disabled={!canRegenerate} className="btn btn-ghost disabled:opacity-40">
                {t.regenerate}
              </button>
              {/* 변환기로 이동만 한다 (변환은 그 화면에서 버튼을 눌러야 실행) */}
              <Link href={`/convert?source=${encodeURIComponent(result.requestId)}`} className="btn btn-ghost">
                {t.convert}
              </Link>
              {!result.loaded && (
                <div className="ml-auto flex items-center gap-1 text-xs text-muted">
                  <span className="mr-1">{t.rate}</span>
                  {(["like", "dislike"] as const).map((k) => (
                    <button
                      key={k}
                      aria-pressed={vote === k}
                      aria-label={k === "like" ? t.like : t.dislike}
                      onClick={() => {
                        if (vote) return;
                        setVote(k);
                        sendFeedback(result.requestId, k);
                      }}
                      className={`rounded-md border px-2 py-1 ${
                        vote === k ? "border-line bg-text text-bg" : "border-border hover:border-line"
                      } ${vote && vote !== k ? "opacity-40" : ""}`}
                    >
                      {k === "like" ? "👍" : "👎"}
                    </button>
                  ))}
                </div>
              )}
            </div>

            {result.negativePrompt && (
              <div className="mt-1">
                <p className="mb-1.5 text-xs font-semibold text-muted">{t.negative}</p>
                <pre className="max-h-40 overflow-auto border-l-2 border-border bg-bg p-3 font-mono text-[12px] leading-relaxed whitespace-pre-wrap text-muted">
                  {result.negativePrompt}
                </pre>
                <div className="mt-2 flex flex-wrap items-center gap-3">
                  <button
                    onClick={async () => {
                      await navigator.clipboard.writeText(result.negativePrompt!);
                      setCopiedNeg(true);
                    }}
                    className="btn btn-ghost"
                  >
                    {copiedNeg ? t.copied : t.copyNegative}
                  </button>
                  <span className="text-[11px] leading-snug text-faint">{t.negativeHelp}</span>
                </div>
              </div>
            )}

            {settings && (
              <p className="text-xs text-muted">
                {t.settings}: {fmt(t.seconds, { n: settings.duration })}
                {settings.fps && ` · ${fmt(t.frames, { n: settings.duration * settings.fps + 1, fps: settings.fps })}`}
                {settings.aspectRatio && ` · ${settings.aspectRatio}`}
              </p>
            )}
            {!result.loaded && (
              <p className="font-mono text-[11px] text-faint">
                {t.analyzed}: {t.shot[result.meta.shot_type] ?? "-"} · {t.view[result.meta.viewpoint] ?? "-"} ·{" "}
                {(result.timings.totalMs / 1000).toFixed(1)}s
              </p>
            )}
            <DebugBox lines={result.debug} title={t.debug} />
          </div>
        )}
      </div>
    </section>
  );
}
