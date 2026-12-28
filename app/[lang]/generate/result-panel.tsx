"use client";

import Link from "next/link";
import { useState } from "react";
import type { Dictionary } from "@/lib/i18n/dictionaries/ko";
import { fmt } from "@/lib/i18n/format";
import { UseGuide } from "@/components/use-guide";
import { FeedbackCard, feedbackSnoozed } from "./feedback-card";
import type { FieldKey } from "@/lib/profile";
import { extensionUrl } from "@/lib/site";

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
      /** 미리 만들어 둔 샘플 (AI 호출·기록 없음): 복사만 되고 다시 생성·변환·평가는 숨긴다 */
      sample?: { image: string; request: string };
      /** 순화해 생성한 요청이 반복된 경우의 안내 */
      abuseNotice?: "abuseWarn" | "abuseRestricted" | null;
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

function sendCopied(requestId: string) {
  fetch("/api/feedback", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ requestId, kind: "copy" }),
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
  target,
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
  /** 결과의 대상 모델 (사용처 안내) */
  target: { id: string; name: string };
  t: Dictionary["result"];
}) {
  const [copied, setCopied] = useState(false);
  const [copiedNeg, setCopiedNeg] = useState(false);
  const [feedbackOpen, setFeedbackOpen] = useState(false);
  const [rated, setRated] = useState(false);
  const [lastId, setLastId] = useState<string | undefined>();

  // 새 결과가 오면 상태 초기화
  if (result?.requestId !== lastId) {
    setLastId(result?.requestId);
    setCopied(false);
    setCopiedNeg(false);
    setRated(false);
    // 새로 만든 결과가 나오면 평가 카드를 띄운다 (기록에서 연 결과·이 탭에서 두 번 닫은 뒤에는 자동으로 띄우지 않음)
    setFeedbackOpen(!!result?.ok && !result.loaded && !feedbackSnoozed());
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

            {result.abuseNotice && (
              <p role="alert" className="border-l-2 border-danger bg-danger-soft px-3 py-2 text-xs font-semibold text-danger">
                {t[result.abuseNotice]}
              </p>
            )}

            {result.sample && (
              <div className="flex gap-3 border-l-2 border-border bg-bg p-3 text-xs">
                {/* eslint-disable-next-line @next/next/no-img-element -- 작은 미리보기 */}
                <img src={result.sample.image} alt="" className="h-20 w-auto shrink-0 rounded object-cover" />
                <div className="min-w-0">
                  <p className="font-semibold">{t.sampleTitle}</p>
                  <p className="mt-1 text-muted">
                    {t.sampleRequest}: “{result.sample.request}”
                  </p>
                  <p className="mt-1 text-faint">{t.sampleNote}</p>
                </div>
              </div>
            )}

            <pre className="max-h-[30rem] overflow-auto border-l-2 border-accent bg-bg p-4 font-mono text-[12.5px] leading-relaxed whitespace-pre-wrap">
              {result.prompt}
            </pre>

            <div className="flex flex-wrap items-center gap-2">
              <button
                onClick={async () => {
                  await navigator.clipboard.writeText(result.prompt);
                  setCopied(true);
                  if (!result.sample) sendCopied(result.requestId);
                }}
                className="btn btn-primary"
              >
                {copied ? t.copied : t.copy}
              </button>
              {!result.sample && (
                <>
                  <button onClick={onRegenerate} disabled={!canRegenerate} className="btn btn-ghost disabled:opacity-40">
                    {t.regenerate}
                  </button>
                  {/* 변환기로 이동만 한다 (변환은 그 화면에서 버튼을 눌러야 실행) */}
                  <Link href={`/convert?source=${encodeURIComponent(result.requestId)}`} className="btn btn-ghost">
                    {t.convert}
                  </Link>
                </>
              )}
              {!result.loaded && (
                <button
                  onClick={() => !rated && setFeedbackOpen(true)}
                  disabled={rated}
                  className="ml-auto text-xs text-muted underline decoration-border underline-offset-4 hover:text-text disabled:no-underline"
                >
                  {rated ? t.rated : t.rateCta}
                </button>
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

            {settings && !result.sample && (
              <p className="text-xs text-muted">
                {t.settings}: {fmt(t.seconds, { n: settings.duration })}
                {settings.fps && ` · ${fmt(t.frames, { n: settings.duration * settings.fps + 1, fps: settings.fps })}`}
                {settings.aspectRatio && ` · ${settings.aspectRatio}`}
              </p>
            )}
            <UseGuide key={target.id} profileId={target.id} model={target.name} t={t.useGuide} open={copied} />
            {/* 크롬 익스텐션 안내: 휴대폰에서는 설치할 수 없어 숨긴다 */}
            <a
              href={extensionUrl("result")}
              target="_blank"
              rel="noopener noreferrer"
              className="hidden items-center justify-between gap-3 border-t border-border pt-4 text-[13px] text-muted transition hover:text-text md:flex"
            >
              <span>{t.extension}</span>
              <span className="shrink-0 font-mono text-xs text-accent">{t.extensionCta} ↗</span>
            </a>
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
      {feedbackOpen && result?.ok && (
        <FeedbackCard
          key={result.requestId}
          requestId={result.requestId}
          t={t.feedback}
          onClose={() => setFeedbackOpen(false)}
          onSent={() => {
            setFeedbackOpen(false);
            setRated(true);
          }}
        />
      )}
    </section>
  );
}
