"use client";

import Link from "next/link";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Turnstile } from "@/components/turnstile";
import { UseGuide } from "@/components/use-guide";
import { resizeForUpload } from "@/lib/client-image";
import { loadExample } from "@/lib/example-load";
import type { Dictionary } from "@/lib/i18n/dictionaries/ko";
import { fmt } from "@/lib/i18n/format";
import { readStream } from "@/lib/read-stream";
import type { Result } from "./generate/result-panel";

const TYPES = ["image/jpeg", "image/png", "image/webp"];
const LOGIN = "/login?next=/generate";
/** 이 사유면 더 시도해도 소용없으므로 로그인 안내로 바꾼다 */
const CLOSED = ["GUEST_TOTAL", "GUEST_LIMIT"];
/** 정책 판정: 잘못 거절됐을 때의 문의 안내를 붙인다 */
const POLICY = ["AGE_UNCERTAIN", "SEXUAL_IMAGE", "SEXUAL_REQUEST", "THIRD_PARTY_CLAIM", "OUTPUT_FILTER"];

type T = Dictionary["home"]["trial"];

/** 메인 첫 화면의 로그인 없는 체험. 검사와 횟수 제한은 모두 서버(app/api/trial)가 한다 */
export function TrialCard({
  siteKey,
  models,
  limits,
  total,
  perDay,
  credits,
  t,
  tr,
  te,
  imageErrors,
}: {
  siteKey: string | null;
  models: { id: string; name: string }[];
  limits: { max_source_bytes: number; max_image_side: number; max_request_chars: number };
  total: number;
  perDay: number;
  credits: { signup: number; daily: number };
  t: T;
  tr: Dictionary["result"];
  te: Dictionary["errors"];
  imageErrors: { type: string; size: string; read: string };
}) {
  const [model, setModel] = useState(models[0].id);
  const [file, setFile] = useState<File | null>(null);
  const [request, setRequest] = useState("");
  const [agree, setAgree] = useState(false);
  const [drag, setDrag] = useState(false);
  const [error, setError] = useState<{ code: string; message: string } | null>(null);
  const [left, setLeft] = useState<number | null>(null);
  const [closed, setClosed] = useState<string | null>(null);
  const [stage, setStage] = useState<"sending" | "analyzing" | "writing" | null>(null);
  const [result, setResult] = useState<Extract<Result, { ok: true }> | null>(null);
  // 봇 확인값은 한 번만 쓸 수 있어, 보낼 때마다 번호를 올려 새로 받는다
  const [token, setToken] = useState<string | null>(null);
  const [round, setRound] = useState(0);
  const inputRef = useRef<HTMLInputElement>(null);
  const cardRef = useRef<HTMLDivElement>(null);
  const abortRef = useRef<AbortController | null>(null);

  const preview = useMemo(() => (file ? URL.createObjectURL(file) : null), [file]);
  useEffect(() => () => void (preview && URL.revokeObjectURL(preview)), [preview]);
  const modelName = models.find((m) => m.id === model)?.name ?? model;
  const mb = Math.round(limits.max_source_bytes / 1048576);

  useEffect(() => {
    fetch("/api/trial")
      .then((r) => r.json())
      .then((d: { open?: boolean; left?: number }) => {
        if (typeof d.left === "number") setLeft(d.left);
        if (d.open === false) setClosed("GUEST_TOTAL");
      })
      .catch(() => {});
    return () => abortRef.current?.abort();
  }, []);

  const pick = useCallback(
    async (f: File | null | undefined) => {
      if (!f) return;
      const bad = (message: string) => setError({ code: "INVALID_INPUT", message });
      if (!TYPES.includes(f.type)) return bad(imageErrors.type);
      if (f.size > limits.max_source_bytes) return bad(fmt(imageErrors.size, { mb }));
      try {
        setFile(await resizeForUpload(f, limits.max_image_side));
        setError(null);
      } catch {
        bad(imageErrors.read);
      }
    },
    [imageErrors, limits, mb],
  );

  // 예시의 "이 이미지로 해 보기"(/?example=chef): 이미지와 요청을 채워 둔다. 동의와 만들기는 직접 누른다
  useEffect(() => {
    const id = new URLSearchParams(window.location.search).get("example");
    if (!id) return;
    void loadExample(id, document.documentElement.lang).then((ex) => {
      if (!ex) return;
      setRequest(ex.request);
      void pick(ex.image);
      // 휴대폰에서는 카드가 화면 아래에 있어, 채워진 카드가 보이게 내린다
      const el = cardRef.current;
      if (el && el.getBoundingClientRect().top > window.innerHeight / 2) el.scrollIntoView({ block: "start" });
      window.history.replaceState(null, "", window.location.pathname);
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps -- 처음 한 번만
  }, []);

  const editing = !stage && !result && !closed;
  useEffect(() => {
    if (!editing) return;
    const onPaste = (e: ClipboardEvent) => {
      const f = Array.from(e.clipboardData?.files ?? []).find((x) => x.type.startsWith("image/"));
      if (!f) return; // 글 붙여넣기는 그대로 둔다
      e.preventDefault();
      void pick(f);
    };
    window.addEventListener("paste", onPaste);
    return () => window.removeEventListener("paste", onPaste);
  }, [editing, pick]);

  // 단계가 바뀌면 카드 높이가 크게 달라진다: 카드 위쪽이 화면 밖이면 보이게 올린다
  const phase = closed ? "closed" : result ? "result" : stage ? "busy" : "form";
  const lastPhase = useRef(phase);
  useEffect(() => {
    if (lastPhase.current === phase) return;
    lastPhase.current = phase;
    const el = cardRef.current;
    if (el && el.getBoundingClientRect().top < 56) el.scrollIntoView({ block: "start" });
  }, [phase]);

  const waitingBot = !!siteKey && !token;
  const ready = !!file && !!request.trim() && agree;

  async function submit() {
    if (!file || !ready || waitingBot || stage) return;
    setError(null);
    setStage("sending");
    const form = new FormData();
    form.set("image", file);
    form.set("profile", model);
    form.set("request", request.trim());
    form.set("consent", "1");
    const ac = new AbortController();
    abortRef.current = ac;
    try {
      const res = await fetch("/api/trial", {
        method: "POST",
        body: form,
        signal: ac.signal,
        headers: token ? { "x-turnstile-token": token } : {},
      });
      const data =
        res.headers.get("content-type")?.includes("application/x-ndjson") && res.body
          ? await readStream(res.body, (p) => setStage(p.stage))
          : ((await res.json()) as Result);
      if (!data || ("code" in data && data.code === "CANCELLED")) return;
      if (data.ok) {
        setResult(data as Extract<Result, { ok: true }>);
        setLeft((n) => (n === null ? n : Math.max(0, n - 1)));
      } else if (CLOSED.includes(data.code)) {
        setClosed(data.code);
      } else {
        // INVALID_INPUT은 서버가 구체적인 이유를 주지만 한국어뿐이라, 화면 언어의 문구를 쓴다
        setError({ code: data.code, message: te[data.code] ?? te.SYSTEM_ERROR });
      }
    } catch (e) {
      if ((e as Error).name !== "AbortError") setError({ code: "SYSTEM_ERROR", message: te.SYSTEM_ERROR });
    } finally {
      setStage(null);
      setToken(null);
      setRound((n) => n + 1);
    }
  }

  const shell = "scroll-mt-20 overflow-hidden rounded-xl border border-line bg-surface shadow-[0_30px_80px_-40px_rgba(0,0,0,0.45)]";

  if (closed) {
    const mine = closed === "GUEST_LIMIT";
    return (
      <div ref={cardRef} className={`${shell} trial-in p-6 sm:p-8`}>
        <p aria-hidden className="font-mono text-sm text-accent">{mine ? `${perDay}/${perDay}` : `${total}/${total}`}</p>
        <h2 className="mt-3 text-2xl font-bold tracking-tight">{mine ? t.loginTitle : t.closedTitle}</h2>
        <p className="mt-3 leading-relaxed text-muted">{mine ? te.GUEST_LIMIT : fmt(t.closedBody, { total })}</p>
        <p className="mt-2 text-sm leading-relaxed text-muted">{fmt(t.loginBody, credits)}</p>
        <div className="mt-6 flex flex-wrap items-center gap-4">
          <Link href={LOGIN} className="btn btn-primary px-5 py-3">
            {t.login} <span aria-hidden>→</span>
          </Link>
          {mine && (
            <button
              onClick={() => setClosed(null)}
              className="text-sm text-muted underline decoration-border underline-offset-4 hover:text-text"
            >
              {t.back}
            </button>
          )}
        </div>
      </div>
    );
  }

  return (
    <div ref={cardRef} className={shell}>
      <div className="flex items-baseline justify-between gap-3 px-5 pt-5 pb-3">
        <h2 className="font-semibold tracking-tight">{t.title}</h2>
        <p className="shrink-0 text-xs text-muted tabular-nums">{fmt(t.perDay, { n: perDay })}</p>
      </div>
      {/* 남은 선착순 횟수 */}
      <div className="px-5">
        <div className="h-[3px] overflow-hidden rounded-full bg-surface-2">
          <div
            className="h-full origin-left bg-accent transition-transform duration-700"
            style={{ transform: `scaleX(${left === null ? 1 : left / total})` }}
          />
        </div>
        <p className="mt-1.5 min-h-4 text-xs text-muted tabular-nums">{left !== null && fmt(t.left, { total, left })}</p>
      </div>

      {result ? (
        <TrialResult result={result} preview={preview} request={request} model={{ id: model, name: modelName }} credits={credits} t={t} tr={tr} onAgain={() => setResult(null)} />
      ) : stage ? (
        <div className="trial-in p-5" role="status">
          <div className="trial-scan relative overflow-hidden rounded-lg bg-surface-2">
            {/* eslint-disable-next-line @next/next/no-img-element -- 로컬 blob 미리보기 */}
            {preview && <img src={preview} alt="" className="mx-auto h-60 w-full object-contain" />}
          </div>
          <p className="mt-4 text-lg font-semibold tracking-tight">“{request.trim()}”</p>
          <ol className="mt-4 grid grid-cols-3 gap-2 text-xs">
            {(["sending", "analyzing", "writing"] as const).map((s, i, all) => {
              const now = all.indexOf(stage);
              return (
                <li key={s} className={`border-t-2 pt-2 transition-colors ${i <= now ? "border-accent" : "border-border"} ${i === now ? "font-semibold text-text" : "text-muted"}`}>
                  {t[s]}
                  {i === now && <span aria-hidden className="home-caret"> ▍</span>}
                </li>
              );
            })}
          </ol>
          <div className="mt-5 flex items-center justify-between gap-4">
            <p className="text-xs leading-relaxed text-muted">
              {t.wait}
              <br />
              {t.cancelNote}
            </p>
            <button onClick={() => abortRef.current?.abort()} className="btn btn-ghost shrink-0 px-3 py-1.5 text-xs">
              {t.cancel}
            </button>
          </div>
        </div>
      ) : (
        <form
          className="flex flex-col gap-4 p-5 pt-3"
          onSubmit={(e) => {
            e.preventDefault();
            void submit();
          }}
        >
          <div role="radiogroup" aria-label={t.model} className="grid grid-cols-2 rounded-md bg-surface-2 p-1 text-sm">
            {models.map((m) => (
              <button
                key={m.id}
                type="button"
                role="radio"
                aria-checked={m.id === model}
                onClick={() => setModel(m.id)}
                className={`rounded px-3 py-1.5 transition ${m.id === model ? "bg-surface font-semibold text-text shadow-sm" : "text-muted hover:text-text"}`}
              >
                {m.name}
              </button>
            ))}
          </div>

          <div
            onDragOver={(e) => {
              e.preventDefault();
              setDrag(true);
            }}
            onDragLeave={() => setDrag(false)}
            onDrop={(e) => {
              e.preventDefault();
              setDrag(false);
              void pick(e.dataTransfer.files[0]);
            }}
          >
            <button
              type="button"
              onClick={() => inputRef.current?.click()}
              className={`relative grid w-full place-items-center overflow-hidden rounded-lg transition ${
                preview ? "bg-surface-2" : `min-h-44 border border-dashed ${drag ? "border-accent bg-accent-soft" : "home-hatch border-faint hover:border-accent"}`
              }`}
            >
              {preview ? (
                <>
                  {/* eslint-disable-next-line @next/next/no-img-element -- 로컬 blob 미리보기 */}
                  <img src={preview} alt="" className="h-52 w-full object-contain" />
                  <span className="absolute right-2 bottom-2 rounded bg-text px-2.5 py-1 text-xs font-medium text-bg">{t.change}</span>
                </>
              ) : (
                <span className="rounded-md bg-surface px-5 py-4 text-center">
                  <span className="block font-semibold">{t.drop}</span>
                  <span className="mt-1 block text-xs text-muted">{t.dropHint}</span>
                  <span className="mt-0.5 block text-xs text-muted">{fmt(t.dropFormats, { mb })}</span>
                </span>
              )}
            </button>
            <input
              ref={inputRef}
              type="file"
              accept={TYPES.join(",")}
              className="hidden"
              onChange={(e) => {
                void pick(e.target.files?.[0]);
                e.target.value = "";
              }}
            />
          </div>

          <div>
            <label htmlFor="trial-request" className="text-sm font-medium">
              {t.requestLabel}
            </label>
            <input
              id="trial-request"
              value={request}
              onChange={(e) => setRequest(e.target.value)}
              maxLength={limits.max_request_chars}
              placeholder={t.placeholder}
              autoComplete="off"
              className="mt-1 w-full border-b-2 border-border bg-transparent py-2 text-lg font-semibold tracking-tight outline-none transition placeholder:font-normal focus:border-accent"
            />
            <div className="mt-2.5 flex flex-wrap gap-1.5">
              {t.examples.map((x) => (
                <button
                  key={x}
                  type="button"
                  onClick={() => setRequest(x)}
                  className="rounded-full border border-border px-2.5 py-1 text-xs text-muted transition hover:border-accent hover:text-text"
                >
                  {x}
                </button>
              ))}
            </div>
          </div>

          <div className="text-xs leading-relaxed text-muted">
            <label className="flex cursor-pointer items-start gap-2.5">
              <input type="checkbox" checked={agree} onChange={(e) => setAgree(e.target.checked)} className="mt-0.5 size-4 shrink-0 accent-accent" />
              <span>
                <Consent t={t} />
              </span>
            </label>
            <details className="mt-1 ml-[26px]">
              <summary className="cursor-pointer hover:text-text">{t.more}</summary>
              <p className="mt-1.5">{t.moreBody}</p>
            </details>
          </div>

          {error && (
            <div role="alert" className="border-l-2 border-danger bg-danger-soft px-3 py-2 text-sm text-danger">
              <p>{error.message}</p>
              {POLICY.includes(error.code) && (
                <Link href="/contact" className="mt-1 inline-block text-xs underline">
                  {t.contact}
                </Link>
              )}
            </div>
          )}

          {/* 사진을 고른 뒤에만 봇 확인을 시작한다 (둘러보기만 하는 방문자에게는 외부 스크립트를 부르지 않음) */}
          {siteKey && file && <Turnstile key={round} siteKey={siteKey} action="trial" onToken={setToken} quiet />}

          <button
            type="submit"
            disabled={!ready || waitingBot}
            className="btn h-12 bg-accent text-base text-accent-fg hover:bg-accent-hover disabled:cursor-not-allowed disabled:bg-surface-2 disabled:text-muted"
          >
            {ready && waitingBot ? t.checking : t.submit}
          </button>
        </form>
      )}
    </div>
  );
}

/** 동의 문장: {terms} 같은 자리에 새 탭 링크를 넣는다 */
function Consent({ t }: { t: T }) {
  const links: Record<string, [string, string]> = {
    "{terms}": ["/terms", t.terms],
    "{privacy}": ["/privacy", t.privacy],
    "{policy}": ["/policy", t.policy],
  };
  return t.consent.split(/(\{\w+\})/).map((part, i) =>
    links[part] ? (
      <a key={i} href={links[part][0]} target="_blank" className="text-text underline decoration-faint underline-offset-2 hover:decoration-accent">
        {links[part][1]}
      </a>
    ) : (
      part
    ),
  );
}

function TrialResult({
  result,
  preview,
  request,
  model,
  credits,
  t,
  tr,
  onAgain,
}: {
  result: Extract<Result, { ok: true }>;
  preview: string | null;
  request: string;
  model: { id: string; name: string };
  credits: { signup: number; daily: number };
  t: T;
  tr: Dictionary["result"];
  onAgain: () => void;
}) {
  const [copied, setCopied] = useState<"main" | "neg" | null>(null);
  const copy = async (which: "main" | "neg", text: string) => {
    await navigator.clipboard.writeText(text);
    setCopied(which);
  };
  return (
    <div className="trial-in flex flex-col gap-4 p-5 pt-3">
      <div className="flex items-center gap-3">
        {/* eslint-disable-next-line @next/next/no-img-element -- 로컬 blob 미리보기 */}
        {preview && <img src={preview} alt="" className="size-14 shrink-0 rounded-md object-cover" />}
        <div className="min-w-0">
          <p className="text-xs text-muted">
            {t.yourRequest} · {model.name}
          </p>
          <p className="truncate font-semibold tracking-tight">“{request.trim()}”</p>
        </div>
      </div>

      {result.notices.includes("neutralized") && <p className="border-l-2 border-warn bg-warn-soft px-3 py-2 text-xs text-warn">{tr.neutralized}</p>}

      <pre tabIndex={0} className="max-h-72 overflow-auto rounded-lg bg-text p-4 font-mono text-[12px] leading-relaxed whitespace-pre-wrap text-bg">
        {result.prompt}
      </pre>
      <div className="flex flex-wrap gap-2">
        <button onClick={() => copy("main", result.prompt)} className="btn flex-1 bg-accent text-accent-fg hover:bg-accent-hover">
          {copied === "main" ? tr.copied : tr.copy}
        </button>
        {result.negativePrompt && (
          <button onClick={() => copy("neg", result.negativePrompt!)} className="btn btn-ghost flex-1">
            {copied === "neg" ? tr.copied : tr.copyNegative}
          </button>
        )}
      </div>

      <UseGuide profileId={model.id} model={model.name} t={tr.useGuide} open />

      <div className="rounded-lg bg-surface-2 p-4">
        <p className="font-semibold tracking-tight">{t.loginTitle}</p>
        <p className="mt-1 text-[13px] leading-relaxed text-muted">{fmt(t.loginBody, credits)}</p>
        <div className="mt-3 flex flex-wrap items-center gap-4">
          <Link href={LOGIN} className="btn btn-primary">
            {t.login}
          </Link>
          <button onClick={onAgain} className="text-sm text-muted underline decoration-border underline-offset-4 hover:text-text">
            {t.again}
          </button>
        </div>
      </div>
    </div>
  );
}
