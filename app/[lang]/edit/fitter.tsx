"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useCallback, useEffect, useRef, useState } from "react";
import { applyChanges, findOnce, replay, type FitItem } from "@/lib/fit/changes";
import type { FitEditResult, FitFailure, FitRunResult, FitView } from "@/lib/fit/view";
import type { Dictionary } from "@/lib/i18n/dictionaries/ko";
import { fmt, fmtDate } from "@/lib/i18n/format";
import { readStream } from "@/lib/read-stream";
import { Help, Label, PolicyAck, stepCls } from "../generate/generator";
import { ImageDrop } from "../generate/image-drop";
import { PromptText, type Mark } from "./prompt-text";

type Props = {
  locale: string;
  limits: { max_source_bytes: number; max_image_side: number; max_fit_chars: number; max_request_chars: number };
  credits: { run: number; extra: number; included: number; more: number; freeCancels: number };
  profiles: string[];
  t: Dictionary["fit"];
  tg: Dictionary["generator"];
  tr: Dictionary["result"];
  te: Record<string, string>;
};
type HistoryRow = { id: string; createdAt: string; profile: string; status: string; text: string; applied: number };

const ID = /^[\w-]{1,64}$/;
const inputCls = "w-full rounded-md border border-border bg-surface px-3 py-2 text-sm outline-none transition focus:border-line";

export function Fitter({ locale, limits, credits, profiles, t, tg, tr, te }: Props) {
  const [file, setFile] = useState<File | null>(null);
  const [model, setModel] = useState(profiles[0] ?? "");
  const [text, setText] = useState("");
  const [stage, setStage] = useState<"analyzing" | "writing" | null>(null);
  const [failure, setFailure] = useState<FitFailure | null>(null);
  const [session, setSession] = useState<FitView | null>(null);
  const [historyOpen, setHistoryOpen] = useState(false);
  // 약관·정책 확인 창: 확인하면 하려던 일을 이어서 한다
  const [afterAck, setAfterAck] = useState<(() => void) | null>(null);
  const abortRef = useRef<AbortController | null>(null);
  const router = useRouter();

  const name = (p: string) => tg.models[p] ?? p;
  const setUrl = (id: string | null) => window.history.replaceState(null, "", `${window.location.pathname}${id ? `?view=${id}` : ""}`);
  const message = (f: { code: string; message: string }) => (f.code === "SYSTEM_ERROR" ? t.SYSTEM_ERROR : te[f.code]) ?? f.message;

  const open = useCallback(async (id: string) => {
    const r = await fetch(`/api/fit?id=${encodeURIComponent(id)}`).catch(() => null);
    if (!r?.ok) return;
    const d = (await r.json()) as { session: FitView };
    setFailure(null);
    setSession(d.session);
  }, []);

  useEffect(() => {
    const id = new URLSearchParams(window.location.search).get("view");
    // eslint-disable-next-line react-hooks/set-state-in-effect -- 주소에서 처음 한 번 작업을 연다
    if (id && ID.test(id)) void open(id);
  }, [open]);

  function reset() {
    setSession(null);
    setFailure(null);
    setText("");
    setFile(null);
    setUrl(null);
  }

  async function submit() {
    if (!file || !text.trim() || stage) return;
    setStage("analyzing");
    setFailure(null);
    const ctrl = new AbortController();
    abortRef.current = ctrl;
    try {
      const form = new FormData();
      form.set("image", file);
      form.set("profile", model);
      form.set("text", text);
      const res = await fetch("/api/fit", { method: "POST", body: form, signal: ctrl.signal });
      if (!res.ok || !res.body) {
        const d = (await res.json()) as FitFailure;
        if (d.code === "POLICY_ACK_REQUIRED") setAfterAck(() => () => void submit());
        else setFailure(d);
        return;
      }
      const r = await readStream<FitRunResult>(res.body, (p) => setStage(p.stage));
      if (!r) return;
      if (r.ok) {
        setSession(r.session);
        setUrl(r.session.id);
        window.scrollTo({ top: 0 });
      } else if (r.code !== "CANCELLED") setFailure(r as FitFailure);
    } catch {
      if (!ctrl.signal.aborted) setFailure({ ok: false, code: "SYSTEM_ERROR", message: t.SYSTEM_ERROR });
    } finally {
      setStage(null);
      router.refresh(); // 머리글 크레딧 잔액 갱신
    }
  }

  return (
    <div className="relative">
      <div className="mb-5 flex items-center justify-end gap-4 text-sm whitespace-nowrap">
        {session && (
          <button onClick={reset} className="text-muted hover:text-text">
            {t.new}
          </button>
        )}
        <button onClick={() => setHistoryOpen((o) => !o)} aria-expanded={historyOpen} className={`font-medium ${historyOpen ? "text-accent" : "text-text hover:text-accent"}`}>
          {t.history} ▾
        </button>
      </div>
      {historyOpen && (
        <History
          t={t}
          locale={locale}
          name={name}
          onClose={() => setHistoryOpen(false)}
          onPick={(id) => {
            setHistoryOpen(false);
            // 다른 작업의 사진으로 고치지 않게 비운다
            if (id !== session?.id) setFile(null);
            setUrl(id);
            void open(id);
          }}
        />
      )}

      {session ? (
        <Workspace
          key={session.id + session.status}
          session={session}
          onSession={setSession}
          file={file}
          setFile={setFile}
          {...{ limits, credits, t, tg, tr, message, locale }}
          modelName={name(session.profile)}
          needAck={(again) => setAfterAck(() => again)}
        />
      ) : (
        <div className="grid grid-cols-1 gap-3 lg:grid-cols-2">
          <div className={stepCls}>
            <Label>{t.stepPhoto}</Label>
            <ImageDrop file={file} maxBytes={limits.max_source_bytes} maxSide={limits.max_image_side} onChange={setFile} t={tg} />
          </div>
          <div className={`${stepCls} flex flex-col`}>
            <Label>
              {t.stepPrompt}
              <Help label={tg.helpLabel}>{t.promptHelp}</Help>
            </Label>
            <div role="radiogroup" aria-label={t.model} className="mb-3 flex w-fit rounded-md border border-border bg-surface p-0.5 text-sm">
              {profiles.map((p) => (
                <button
                  key={p}
                  role="radio"
                  aria-checked={p === model}
                  onClick={() => setModel(p)}
                  className={`rounded px-3 py-1.5 whitespace-nowrap transition ${p === model ? "bg-text font-semibold text-bg" : "text-muted hover:text-text"}`}
                >
                  {name(p)}
                </button>
              ))}
            </div>
            <textarea
              aria-label={t.stepPrompt}
              value={text}
              onChange={(e) => setText(e.target.value)}
              maxLength={limits.max_fit_chars}
              rows={10}
              placeholder={fmt(t.promptPlaceholder, { model: name(model) })}
              className={`${inputCls} flex-1 resize-y py-2.5 font-mono text-[12.5px]`}
            />
            <p className="mt-1.5 text-right font-mono text-[11px] text-faint tabular-nums">
              {text.length}/{limits.max_fit_chars}
            </p>
          </div>
          <div className="mt-4 lg:col-span-2">
            <div className="flex gap-2">
              <button onClick={submit} disabled={!file || !text.trim() || !!stage} className="btn btn-primary w-full py-3">
                {stage ? (stage === "analyzing" ? t.checking : t.comparing) : fmt(t.submit, { cost: credits.run })}
              </button>
              {stage && (
                <button onClick={() => abortRef.current?.abort()} className="btn btn-ghost py-3">
                  {tg.cancel}
                </button>
              )}
            </div>
            <p className="mt-2 text-xs text-faint">{stage ? fmt(tg.cancelNote, { n: credits.freeCancels }) : fmt(t.costNote, { cost: credits.run, n: credits.included })}</p>
            {failure && <Notice failure={failure} text={message(failure)} tr={tr} />}
          </div>
        </div>
      )}

      {afterAck && (
        <PolicyAck
          t={tg.ack}
          onClose={() => setAfterAck(null)}
          onDone={() => {
            setAfterAck(null);
            afterAck();
          }}
        />
      )}
    </div>
  );
}

function Notice({ failure, text, tr }: { failure: FitFailure; text: string; tr: Dictionary["result"] }) {
  return (
    <div role="alert" className="mt-4 border-l-2 border-danger bg-danger-soft p-4 text-sm text-danger">
      <p>{text}</p>
      {failure.creditNotice && <p className="mt-2 text-xs font-medium">{tr[failure.creditNotice]}</p>}
      {failure.abuseNotice && <p className="mt-2 text-xs font-semibold">{tr[failure.abuseNotice]}</p>}
      {failure.code === "LOGIN_REQUIRED" && (
        <Link href="/login?next=/edit" className="btn btn-primary mt-3 px-3 py-1.5 text-xs">
          {tr.loginCta}
        </Link>
      )}
    </div>
  );
}

/** 결과 화면: 밑줄 → 적용·무시, 되돌리기, 수정 요청 */
function Workspace({
  session: s,
  onSession,
  file,
  setFile,
  limits,
  credits,
  t,
  tg,
  tr,
  locale,
  message,
  modelName,
  needAck,
}: Omit<Props, "profiles" | "te"> & {
  session: FitView;
  onSession: (s: FitView) => void;
  file: File | null;
  setFile: (f: File | null) => void;
  message: (f: { code: string; message: string }) => string;
  modelName: string;
  needAck: (again: () => void) => void;
}) {
  const [ignored, setIgnored] = useState<string[]>([]);
  const [active, setActive] = useState<string | null>(null);
  const [request, setRequest] = useState("");
  const [selected, setSelected] = useState<{ start: number; end: number } | null>(null);
  const [busy, setBusy] = useState(false);
  const [buying, setBuying] = useState(false);
  const [failure, setFailure] = useState<FitFailure | null>(null);
  const [proposalId, setProposalId] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);
  const [saveFailed, setSaveFailed] = useState(false);
  const saving = useRef<Promise<unknown>>(Promise.resolve());
  const purchaseId = useRef<string | null>(null);
  const boxRef = useRef<HTMLTextAreaElement>(null);
  const router = useRouter();

  const { text } = replay(s.base, s.items, s.applied);
  const applied = s.applied.map((id) => s.items.find((i) => i.id === id)).filter((i): i is FitItem => !!i);
  const pending = s.items.filter((i) => i.type === "fit" && !s.applied.includes(i.id) && !ignored.includes(i.id) && findOnce(text, i.changes[0].original) >= 0);
  const warnings = s.warnings.filter((w) => findOnce(text, w.original) >= 0);
  const proposal = proposalId ? s.items.find((i) => i.id === proposalId) : undefined;
  const left = s.editsAllowed - s.editsUsed;
  const stopped = s.status === "stopped";

  const marks: Mark[] = [
    ...pending.map((i) => ({ id: i.id, kind: "fit" as const, start: findOnce(text, i.changes[0].original), length: i.changes[0].original.length })),
    ...applied.flatMap((i) => i.changes.filter((c) => c.text).map((c) => ({ id: i.id, kind: "done" as const, start: findOnce(text, c.text), length: c.text.length }))),
    ...warnings.map((w, n) => ({ id: `w${n}`, kind: "warn" as const, start: findOnce(text, w.original), length: w.original.length })),
  ].filter((m) => m.start >= 0);

  /** 적용한 항목을 바꾸고 순서대로 저장한다 (빠르게 눌러도 마지막 상태가 남게) */
  function setApplied(ids: string[]) {
    const next = replay(s.base, s.items, ids).applied;
    onSession({ ...s, applied: next });
    setActive(null);
    setSelected(null);
    setCopied(false);
    saving.current = saving.current
      .then(() => fetch("/api/fit", { method: "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ id: s.id, applied: next }) }))
      .then((r) => setSaveFailed(!r.ok))
      .catch(() => setSaveFailed(true));
  }
  const undo = (id: string) => setApplied(s.applied.filter((x) => x !== id));

  async function send(req: { kind: "text"; text: string; selected?: { start: number; end: number } } | { kind: "neutralize" }) {
    if (busy) return;
    setBusy(true);
    setFailure(null);
    setProposalId(null);
    try {
      await saving.current;
      const form = new FormData();
      form.set("body", JSON.stringify({ id: s.id, applied: s.applied, request: req }));
      if (file) form.set("image", file);
      const res = await fetch("/api/fit/edit", { method: "POST", body: form });
      const d = (await res.json()) as FitFailure | { result: FitEditResult };
      const r = "result" in d ? d.result : d;
      if (r.ok) {
        onSession(r.session);
        setProposalId(r.itemId ?? null);
        setActive(null);
      } else if (r.code === "POLICY_ACK_REQUIRED") needAck(() => void send(req));
      else {
        setFailure(r);
        if (r.editsUsed !== undefined) onSession({ ...s, editsUsed: r.editsUsed });
      }
    } catch {
      setFailure({ ok: false, code: "SYSTEM_ERROR", message: t.SYSTEM_ERROR });
    } finally {
      setBusy(false);
    }
  }

  async function buy() {
    if (buying) return;
    setBuying(true);
    setFailure(null);
    // 응답을 못 받고 다시 누르면 같은 값을 보내 한 번만 차감되게 한다
    purchaseId.current ??= crypto.randomUUID();
    try {
      const res = await fetch("/api/fit/extra", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ id: s.id, purchaseId: purchaseId.current }) });
      const d = (await res.json()) as FitFailure | { ok: true; editsAllowed: number };
      if (d.ok) {
        purchaseId.current = null;
        onSession({ ...s, editsAllowed: d.editsAllowed });
        router.refresh();
      } else if (d.code === "POLICY_ACK_REQUIRED") needAck(() => void buy());
      else setFailure(d);
    } catch {
      setFailure({ ok: false, code: "SYSTEM_ERROR", message: t.buyError });
    } finally {
      setBuying(false);
    }
  }

  async function copy() {
    await navigator.clipboard.writeText(text + s.tail);
    setCopied(true);
  }

  /** 움직임 경고 → 수정 요청 칸으로 */
  function askAbout(original: string) {
    const start = findOnce(text, original);
    setActive(null);
    setSelected({ start, end: start + original.length });
    boxRef.current?.focus();
  }

  const part = (needs: string) => (/leg|feet|foot|knee/i.test(needs) ? t.parts.legs : /hand|arm|finger/i.test(needs) ? t.parts.hands : /head|face|eye|mouth/i.test(needs) ? t.parts.head : t.parts.body);

  const card = (id: string) => {
    const w = id.startsWith("w") ? warnings[Number(id.slice(1))] : undefined;
    if (w)
      return (
        <>
          <p className="text-xs font-semibold text-warn">{t.warnTitle}</p>
          <p className="mt-1.5 text-sm">{fmt(t.warnBody, { part: part(w.needs) })}</p>
          <button onClick={() => askAbout(w.original)} className="btn btn-ghost mt-3 px-3 py-1.5 text-xs">
            {t.warnAsk}
          </button>
        </>
      );
    const it = s.items.find((i) => i.id === id);
    if (!it) return null;
    const done = s.applied.includes(id);
    return (
      <>
        <p className="text-xs font-semibold text-muted">{it.type === "fit" ? (t.kinds[it.kind ?? ""] ?? t.kinds.object) : t.edited}</p>
        {it.type === "fit" && !done && it.shows && <p className="mt-1.5 text-sm">{fmt(t.photoShows, { what: it.shows })}</p>}
        {it.type === "edit" && <p className="mt-1.5 text-sm">“{it.request}”</p>}
        <Diff item={it} t={t} />
        <div className="mt-3 flex gap-2">
          {done ? (
            <button onClick={() => undo(id)} className="btn btn-ghost px-3 py-1.5 text-xs">
              {t.undo}
            </button>
          ) : (
            <>
              <button onClick={() => setApplied([...s.applied, id])} className="btn btn-primary px-3 py-1.5 text-xs">
                {t.apply}
              </button>
              <button
                onClick={() => {
                  setIgnored((x) => [...x, id]);
                  setActive(null);
                }}
                className="btn btn-ghost px-3 py-1.5 text-xs"
              >
                {t.ignore}
              </button>
            </>
          )}
        </div>
      </>
    );
  };

  return (
    <div className="grid grid-cols-1 gap-8 lg:grid-cols-[minmax(0,1.6fr)_minmax(0,1fr)]">
      <section className="min-w-0">
        <p className="mb-2 flex flex-wrap items-center justify-between gap-2 text-xs text-muted">
          <span className="font-semibold text-text">{modelName}</span>
          <span>{fmtDate(s.createdAt, locale)}</span>
        </p>

        {stopped ? (
          <div className="mb-4 border-l-2 border-warn bg-warn-soft p-4 text-sm">
            <p className="font-semibold">{t.stoppedTitle}</p>
            <p className="mt-1.5 text-muted">{t.stoppedBody}</p>
            {!file && (
              <div className="mt-3 max-w-xs">
                <ImageDrop compact file={file} label={t.photoAgain} maxBytes={limits.max_source_bytes} maxSide={limits.max_image_side} onChange={setFile} t={tg} />
              </div>
            )}
            <button onClick={() => send({ kind: "neutralize" })} disabled={busy || !file || left <= 0} className="btn btn-primary mt-3">
              {busy ? t.editing : t.neutralize}
            </button>
            <p className="mt-2 text-xs text-muted">{fmt(t.neutralizeNote, { n: Math.max(0, left) })}</p>
          </div>
        ) : (
          <div className="mb-3 flex flex-wrap items-center justify-between gap-x-4 gap-y-2">
            <p className="text-sm" aria-live="polite">
              {pending.length ? fmt(t.found, { n: pending.length }) : s.items.some((i) => i.type === "fit") ? t.allDone : t.none}
            </p>
            {pending.length > 1 && (
              <button onClick={() => setApplied([...s.applied, ...pending.map((i) => i.id)])} className="btn btn-primary px-3 py-1.5 text-xs">
                {fmt(t.applyAll, { n: pending.length })}
              </button>
            )}
          </div>
        )}
        {s.neutralized && <p className="mb-3 border-l-2 border-warn bg-warn-soft px-3 py-2 text-xs text-warn">{t.neutralizedNote}</p>}

        <PromptText
          text={text}
          marks={stopped ? [] : marks}
          active={active}
          onActive={setActive}
          onSelect={stopped ? undefined : setSelected}
          labels={{ fit: t.markFit, done: t.markDone, warn: t.markWarn }}
          card={card}
        />
        {s.tail && <pre className="mt-2 max-h-40 overflow-auto border-l-2 border-border bg-surface p-3 font-mono text-[12px] leading-relaxed whitespace-pre-wrap text-faint">{s.tail.trim()}</pre>}

        {!stopped && (
          <>
            <div className="mt-3 flex flex-wrap items-center gap-3">
              <button onClick={copy} className="btn btn-primary">
                {copied ? t.copied : t.copy}
              </button>
              {saveFailed && <span className="text-xs text-danger">{t.saveFailed}</span>}
            </div>

            {/* 수정 요청 */}
            <div className={`${stepCls} mt-6`}>
              <Label note={fmt(t.editsLeft, { n: Math.max(0, left) })}>
                {t.editTitle}
                <Help label={tg.helpLabel}>{t.editHelp}</Help>
              </Label>
              {selected ? (
                <p className="mb-2 flex items-start gap-2 rounded-md border border-border bg-surface px-3 py-2 text-xs">
                  <span className="shrink-0 font-semibold">{t.selectedOnly}</span>
                  <span className="line-clamp-2 min-w-0 font-mono text-muted">{text.slice(selected.start, selected.end)}</span>
                  <button onClick={() => setSelected(null)} aria-label={t.clearSelection} className="ml-auto shrink-0 px-1 text-muted hover:text-danger">
                    ✕
                  </button>
                </p>
              ) : (
                <p className="mb-2 text-xs text-muted">{t.selectHint}</p>
              )}
              <textarea
                ref={boxRef}
                aria-label={t.editTitle}
                value={request}
                onChange={(e) => setRequest(e.target.value)}
                maxLength={limits.max_request_chars}
                rows={2}
                placeholder={t.editPlaceholder}
                className={`${inputCls} resize-y py-2.5`}
              />
              <div className="mt-2 flex flex-wrap items-center gap-2">
                {left > 0 ? (
                  <button onClick={() => send({ kind: "text", text: request.trim(), ...(selected && { selected }) })} disabled={busy || !request.trim()} className="btn btn-primary">
                    {busy ? t.editing : t.editSubmit}
                  </button>
                ) : (
                  <button onClick={buy} disabled={buying} className="btn btn-primary">
                    {fmt(t.buy, { cost: credits.extra, n: credits.more })}
                  </button>
                )}
                {!file && <span className="text-xs text-faint">{t.noPhotoNote}</span>}
              </div>
              {proposal && (
                <div className="mt-4 rounded-md border border-line bg-surface p-4">
                  <p className="text-sm font-semibold">{t.proposal}</p>
                  <Diff item={proposal} t={t} />
                  <div className="mt-3 flex flex-wrap gap-2">
                    <button
                      onClick={() => {
                        setApplied([...s.applied, proposal.id]);
                        setProposalId(null);
                        setRequest("");
                      }}
                      disabled={applyChanges(text, proposal.changes) === null}
                      className="btn btn-primary px-3 py-1.5 text-xs"
                    >
                      {t.apply}
                    </button>
                    <button onClick={() => setProposalId(null)} className="btn btn-ghost px-3 py-1.5 text-xs">
                      {t.discard}
                    </button>
                  </div>
                  {applyChanges(text, proposal.changes) === null && <p className="mt-2 text-xs text-warn">{t.proposalStale}</p>}
                </div>
              )}
            </div>
          </>
        )}
        {failure && <Notice failure={failure} text={message(failure)} tr={tr} />}
      </section>

      <aside className="flex min-w-0 flex-col gap-5 lg:sticky lg:top-20 lg:self-start">
        {file && <Photo file={file} />}
        {!stopped && (
          <>
            <Group title={t.listFit} n={pending.length}>
              {pending.map((i) => (
                <Row key={i.id} label={t.kinds[i.kind ?? ""] ?? t.kinds.object} text={i.changes[0].original} to={i.changes[0].text || t.removed} on={active === i.id} onClick={() => setActive(i.id)} />
              ))}
            </Group>
            <Group title={t.listWarn} n={warnings.length}>
              {warnings.map((w, n) => (
                <Row key={w.original} label={part(w.needs)} text={w.original} on={active === `w${n}`} onClick={() => setActive(`w${n}`)} />
              ))}
            </Group>
            <Group
              title={t.listDone}
              n={applied.length}
              action={
                applied.length > 1 && (
                  <button onClick={() => setApplied([])} className="text-xs text-muted underline decoration-border underline-offset-2 hover:text-text">
                    {t.undoAll}
                  </button>
                )
              }
            >
              {applied.map((i) => (
                <li key={i.id} className="flex items-center gap-3 py-2 text-sm">
                  <span className="min-w-0 flex-1 truncate">{i.type === "edit" ? i.request : i.changes[0].text || `${i.changes[0].original} → ${t.removed}`}</span>
                  <button onClick={() => undo(i.id)} className="shrink-0 text-xs text-muted underline decoration-border underline-offset-2 hover:text-text">
                    {t.undo}
                  </button>
                </li>
              ))}
            </Group>
          </>
        )}
      </aside>
    </div>
  );
}

function Photo({ file }: { file: File }) {
  const [url, setUrl] = useState<string | null>(null);
  useEffect(() => {
    const u = URL.createObjectURL(file);
    // eslint-disable-next-line react-hooks/set-state-in-effect -- 파일마다 미리보기 주소를 만들고 지운다
    setUrl(u);
    return () => URL.revokeObjectURL(u);
  }, [file]);
  // eslint-disable-next-line @next/next/no-img-element -- 로컬 blob 미리보기
  return url ? <img src={url} alt="" className="max-h-64 w-full rounded-md bg-surface-2 object-contain" /> : null;
}

function Group({ title, n, action, children }: { title: string; n: number; action?: React.ReactNode; children: React.ReactNode }) {
  if (!n) return null;
  return (
    <div>
      <div className="flex items-end justify-between gap-3 border-b border-border pb-1.5">
        <p className="label">
          {title} · {n}
        </p>
        {action}
      </div>
      <ul className="divide-y divide-border">{children}</ul>
    </div>
  );
}

function Row({ label, text, to, on, onClick }: { label: string; text: string; to?: string; on: boolean; onClick: () => void }) {
  return (
    <li>
      <button onClick={onClick} className={`w-full py-2 text-left text-sm hover:text-accent ${on ? "text-accent" : ""}`}>
        <span className="mr-2 text-xs text-faint">{label}</span>
        <span className="font-mono text-[12.5px]">
          {text}
          {to && <span className="text-muted"> → {to}</span>}
        </span>
      </button>
    </li>
  );
}

function Diff({ item, t }: { item: FitItem; t: Dictionary["fit"] }) {
  return (
    <ul className="mt-2 space-y-2 font-mono text-[12.5px] leading-relaxed">
      {item.changes.map((c, i) => (
        <li key={i} className="break-words">
          {c.op === "replace" && <del className="text-danger decoration-danger/60">{c.original}</del>}{" "}
          {c.text ? <ins className="text-ok no-underline">{c.op === "add_after" ? `+ ${c.text}` : c.text}</ins> : <span className="font-sans text-xs text-muted">({t.removed})</span>}
        </li>
      ))}
    </ul>
  );
}

function History({ t, locale, name, onPick, onClose }: { t: Dictionary["fit"]; locale: string; name: (p: string) => string; onPick: (id: string) => void; onClose: () => void }) {
  const [items, setItems] = useState<HistoryRow[] | null>(null);
  const [loggedOut, setLoggedOut] = useState(false);
  useEffect(() => {
    fetch("/api/fit")
      .then(async (r) => {
        if (r.status === 401) setLoggedOut(true);
        setItems(((await r.json()) as { items?: HistoryRow[] }).items ?? []);
      })
      .catch(() => setItems([]));
  }, []);
  return (
    <div className="absolute inset-x-0 top-9 z-20 max-h-[70vh] overflow-auto rounded-md border border-border bg-surface shadow-lg shadow-black/5">
      <div className="flex items-center justify-between border-b border-border px-4 py-2">
        <p className="text-sm font-semibold">{t.history}</p>
        <button onClick={onClose} className="text-xs text-muted hover:text-text">
          {t.close}
        </button>
      </div>
      {loggedOut ? (
        <p className="px-4 py-6 text-sm text-muted">{t.historyLogin}</p>
      ) : items === null ? (
        <p className="px-4 py-6 text-sm text-faint">…</p>
      ) : items.length === 0 ? (
        <p className="px-4 py-6 text-sm text-muted">{t.historyEmpty}</p>
      ) : (
        <ul className="divide-y divide-border">
          {items.map((it) => (
            <li key={it.id}>
              <button onClick={() => onPick(it.id)} className="flex w-full items-center justify-between gap-3 px-4 py-2.5 text-left text-sm hover:bg-bg">
                <span className="min-w-0">
                  <span className="block truncate font-mono text-[12px]">{it.text}</span>
                  <span className="font-mono text-[11px] text-faint">
                    {name(it.profile)} · {fmtDate(it.createdAt, locale)} · {fmt(t.historyApplied, { n: it.applied })}
                  </span>
                </span>
                <span className="shrink-0 text-xs font-medium text-accent">{t.open} →</span>
              </button>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
