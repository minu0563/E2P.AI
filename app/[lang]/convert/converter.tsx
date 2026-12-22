"use client";

import Link from "next/link";
import { useCallback, useEffect, useState } from "react";
import { Select } from "@/components/select";
import type { Dictionary } from "@/lib/i18n/dictionaries/ko";
import { fmt, fmtDate } from "@/lib/i18n/format";
import { splitPrompt, type HistoryItem } from "@/lib/history";
import { Help, Label, PolicyAck, stepCls } from "../generate/generator";

const inputCls =
  "w-full rounded-md border border-border bg-surface px-3 py-2 text-sm outline-none transition focus:border-line";

type ExtraKey = "sound" | "music" | "dialogue";

type TargetInfo = {
  profile: string;
  excluded: string[];
  emptied: string[];
  extraInputs: ExtraKey[];
  duration: number;
  durationChanged: boolean;
};

type SourceInfo = {
  source: { requestId: string; profile: string; createdAt: string; keyMode: string };
  targets: TargetInfo[];
  free: boolean;
  cost: number;
};

type Converted = {
  id: string;
  target: string;
  prompt: string;
  negativePrompt?: string;
  excluded: string[];
  emptied: string[];
  createdAt?: string;
  durationChanged?: boolean;
  duration?: number;
  notices?: string[];
  /** 순화해 변환한 요청이 반복된 경우의 안내 */
  abuseNotice?: "abuseWarn" | "abuseRestricted" | null;
  /** 내역에서 연 결과 */
  saved?: boolean;
};

type Failure = { code: string; message: string; creditNotice?: "blockFee" | "blockWarn" | null; abuseNotice?: "abuseWarn" | "abuseRestricted" | null };

type ConvertHistoryItem = {
  id: string;
  createdAt: string;
  target: string;
  source: string | null;
  sourceRequestId: string | null;
  free: boolean;
  excluded: string[];
  emptied: string[];
  prompt: string;
  negativePrompt?: string;
};

const ID = /^[\w-]{1,64}$/;

/** 생성기 모델 탭과 같은 모양의 선택 버튼 묶음 */
function Segmented<T extends string>({
  label,
  value,
  options,
  onChange,
}: {
  label: string;
  value: T;
  options: { value: T; label: string; disabled?: boolean; note?: string }[];
  onChange: (v: T) => void;
}) {
  return (
    <div role="radiogroup" aria-label={label} className="flex w-fit shrink-0 rounded-md border border-border bg-surface p-0.5 text-sm">
      {options.map((o) => (
        <button
          key={o.value}
          role="radio"
          aria-checked={o.value === value}
          disabled={o.disabled}
          onClick={() => onChange(o.value)}
          className={`rounded px-3 py-1.5 whitespace-nowrap transition ${
            o.value === value ? "bg-text font-semibold text-bg" : o.disabled ? "cursor-default text-faint" : "text-muted hover:text-text"
          }`}
        >
          {o.label}
          {o.note && <span className="ml-1.5 font-mono text-[10px] opacity-70">{o.note}</span>}
        </button>
      ))}
    </div>
  );
}

export function Converter({
  locale,
  maxFieldChars,
  maxConvertChars,
  profileIds,
  t,
  tr,
  te,
  tg,
  models,
  dialogueModes,
  ack,
}: {
  locale: string;
  maxFieldChars: number;
  maxConvertChars: number;
  /** 붙여넣기 원본으로 고를 수 있는 모델 */
  profileIds: string[];
  t: Dictionary["convert"];
  tr: Dictionary["result"];
  te: Record<string, string>;
  tg: Dictionary["generator"];
  models: Record<string, string>;
  dialogueModes: Record<string, string>;
  ack: Dictionary["generator"]["ack"];
}) {
  const [sourceId, setSourceId] = useState<string | null>(null);
  const [fromGenerator, setFromGenerator] = useState(false);
  const [info, setInfo] = useState<SourceInfo | null>(null);
  const [missing, setMissing] = useState(false);
  const [loggedOut, setLoggedOut] = useState(false);
  const [sourcePrompt, setSourcePrompt] = useState<{ prompt: string; negativePrompt?: string } | null>(null);
  const [target, setTarget] = useState<string>("");
  const [extras, setExtras] = useState<Partial<Record<ExtraKey, string>>>({});
  const [dialogueMode, setDialogueMode] = useState<"on_screen" | "voiceover">("on_screen");
  const [loading, setLoading] = useState(false);
  const [result, setResult] = useState<Converted | null>(null);
  const [failure, setFailure] = useState<Failure | null>(null);
  const [picker, setPicker] = useState<HistoryItem[] | null>(null);
  const [historyOpen, setHistoryOpen] = useState(false);
  const [ackOpen, setAckOpen] = useState(false);
  const [copied, setCopied] = useState<"prompt" | "negative" | null>(null);
  // 원본: 생성 기록에서 | 직접 붙여넣기
  const [pickMode, setPickMode] = useState<"history" | "paste">("history");
  const [pasteModel, setPasteModel] = useState(profileIds[0] ?? "");
  const [pasteText, setPasteText] = useState("");
  const [pasteInfo, setPasteInfo] = useState<{ targets: TargetInfo[]; cost: number } | null>(null);

  const name = (p?: string | null) => (p ? (models[p] ?? p) : "-");
  const list = (keys: string[]) => keys.map((k) => t.fields[k] ?? k).join(", ");

  const setUrl = (source: string | null, view: string | null) => {
    const q = new URLSearchParams();
    if (source) q.set("source", source);
    if (view) q.set("view", view);
    const s = q.toString();
    window.history.replaceState(null, "", `${window.location.pathname}${s ? `?${s}` : ""}`);
  };

  /** 원본 정보만 불러온다 (변환은 버튼을 눌러야 실행 — 새로고침으로 다시 실행되지 않는다) */
  const loadSource = useCallback(async (id: string) => {
    setInfo(null);
    setMissing(false);
    setSourcePrompt(null);
    setExtras({});
    try {
      const r = await fetch(`/api/convert?source=${encodeURIComponent(id)}`);
      if (r.status === 401) {
        setLoggedOut(true);
        setSourceId(null);
        return;
      }
      if (!r.ok) return setMissing(true);
      const d = (await r.json()) as SourceInfo & { ok: boolean };
      setInfo(d);
      setTarget((cur) => (d.targets.some((x) => x.profile === cur) ? cur : (d.targets[0]?.profile ?? "")));
      const h = await fetch(`/api/history?id=${encodeURIComponent(id)}`).then((x) => x.json());
      if (h.ok && h.items?.[0]?.prompt) setSourcePrompt(splitPrompt(h.items[0].prompt));
    } catch {
      setMissing(true);
    }
  }, []);

  const loadPicker = useCallback(() => {
    setPicker(null);
    fetch("/api/history")
      .then(async (r) => {
        if (r.status === 401) {
          setLoggedOut(true);
          return setPicker([]);
        }
        const d = (await r.json()) as { items: HistoryItem[] };
        setPicker(d.items ?? []);
      })
      .catch(() => setPicker([]));
  }, []);

  const openSaved = useCallback(async (id: string) => {
    try {
      const r = await fetch(`/api/convert/history?id=${encodeURIComponent(id)}`);
      if (!r.ok) return;
      const d = (await r.json()) as { items: ConvertHistoryItem[] };
      const it = d.items[0];
      if (!it) return;
      setFailure(null);
      setResult({ ...it, saved: true });
    } catch {
      /* 내역을 못 불러오면 그냥 빈 결과 */
    }
  }, []);

  useEffect(() => {
    const q = new URLSearchParams(window.location.search);
    const src = q.get("source");
    const view = q.get("view");
    /* eslint-disable react-hooks/set-state-in-effect -- 주소에서 처음 한 번 상태를 읽는다 */
    if (src && ID.test(src)) {
      setSourceId(src);
      setFromGenerator(true);
      void loadSource(src);
    } else loadPicker();
    if (view && ID.test(view)) void openSaved(view);
    /* eslint-enable react-hooks/set-state-in-effect */
  }, [loadSource, loadPicker, openSaved]);

  useEffect(() => {
    if (pickMode !== "paste" || !pasteModel) return;
    let live = true;
    fetch(`/api/convert?model=${encodeURIComponent(pasteModel)}`)
      .then(async (r) => {
        const d = await r.json();
        if (!live || !d.ok) return;
        setPasteInfo({ targets: d.targets, cost: d.cost });
        setTarget((cur) => (d.targets.some((x: TargetInfo) => x.profile === cur) ? cur : (d.targets[0]?.profile ?? "")));
      })
      .catch(() => {});
    return () => {
      live = false;
    };
  }, [pickMode, pasteModel]);

  function pick(id: string) {
    setSourceId(id);
    setFromGenerator(false);
    setResult(null);
    setFailure(null);
    setUrl(id, null);
    void loadSource(id);
  }

  function reset() {
    setSourceId(null);
    setFromGenerator(false);
    setInfo(null);
    setMissing(false);
    setResult(null);
    setFailure(null);
    setExtras({});
    setPasteText("");
    setUrl(null, null);
    loadPicker();
  }

  const paste = !sourceId && pickMode === "paste";
  const sourceModel = paste ? pasteModel : (info?.source.profile ?? null);
  const targets = paste ? (pasteInfo?.targets ?? []) : (info?.targets ?? []);
  const targetInfo = targets.find((x) => x.profile === target) ?? null;
  const cost = paste ? (pasteInfo?.cost ?? 1) : (info?.cost ?? 1);
  const free = !paste && !!info?.free;
  const ready = !!targetInfo && (paste ? !!pasteText.trim() : !!info);

  async function submit() {
    if (!ready || loading) return;
    setLoading(true);
    setFailure(null);
    setCopied(null);
    try {
      const body = {
        source: paste ? { kind: "external", profile: pasteModel, text: pasteText } : { kind: "internal", requestId: sourceId },
        target,
        extras: Object.fromEntries(targetInfo!.extraInputs.map((k) => [k, extras[k] ?? ""]).filter(([, v]) => v.trim())),
        ...(extras.dialogue?.trim() && { dialogueMode }),
      };
      const res = await fetch("/api/convert", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
      const data = await res.json();
      if (data.code === "POLICY_ACK_REQUIRED") {
        setAckOpen(true);
        return;
      }
      const r = data.result ?? data;
      if (r.ok) {
        setResult({
          id: r.requestId,
          target: r.target,
          prompt: r.prompt,
          negativePrompt: r.negativePrompt,
          excluded: r.excluded,
          emptied: r.emptied,
          duration: r.duration,
          durationChanged: r.durationChanged,
          notices: r.notices,
          abuseNotice: r.abuseNotice,
        });
        // 새로고침하면 저장된 결과를 연다 (다시 변환하지 않는다)
        setUrl(paste ? null : sourceId, r.requestId);
        // 무료 권리를 썼으면 다음 변환부터 크레딧
        setInfo((i) => (i ? { ...i, free: false } : i));
      } else {
        setResult(null);
        setFailure({ code: r.code, message: (r.code === "SYSTEM_ERROR" ? t.SYSTEM_ERROR : te[r.code]) ?? r.message, creditNotice: r.creditNotice, abuseNotice: r.abuseNotice });
        if (r.code === "SYSTEM_ERROR" && sourceId) void loadSource(sourceId); // 무료 권리가 되돌아왔을 수 있다
      }
    } catch {
      setFailure({ code: "SYSTEM_ERROR", message: t.SYSTEM_ERROR });
    } finally {
      setLoading(false);
    }
  }

  async function copy(kind: "prompt" | "negative") {
    if (!result) return;
    await navigator.clipboard.writeText(kind === "prompt" ? result.prompt : (result.negativePrompt ?? ""));
    setCopied(kind);
  }

  const emptiedNow = targetInfo?.emptied.filter((f) => !extras[f as ExtraKey]?.trim()) ?? [];

  return (
    <div className="grid grid-cols-1 gap-10 lg:grid-cols-[minmax(0,1fr)_minmax(0,1fr)]">
      <section className="relative">
        {/* 원본 고르는 방법 · 새로 변환 · 변환 내역 (생성기 맨 윗줄과 같은 자리) */}
        <div className="mb-5 flex flex-wrap items-center justify-between gap-3">
          {!sourceId ? (
            <Segmented
              label={t.source}
              value={pickMode}
              onChange={(m) => {
                setPickMode(m);
                setResult(null);
                setFailure(null);
              }}
              options={[
                { value: "history", label: t.sourceHistory },
                { value: "paste", label: t.sourcePaste },
              ]}
            />
          ) : (
            <span />
          )}
          <div className="flex items-center gap-4 text-sm whitespace-nowrap">
            <button onClick={reset} className="text-muted hover:text-text">
              {t.newConvert}
            </button>
            <button
              onClick={() => setHistoryOpen((o) => !o)}
              aria-expanded={historyOpen}
              className={`font-medium ${historyOpen ? "text-accent" : "text-text hover:text-accent"}`}
            >
              {t.history} ▾
            </button>
          </div>
        </div>

        {historyOpen && (
          <ConvertHistory
            t={t}
            locale={locale}
            name={name}
            loggedOut={loggedOut}
            onPick={(id, src) => {
              setHistoryOpen(false);
              void openSaved(id);
              if (src && src !== sourceId) {
                setSourceId(src);
                setFromGenerator(false);
                void loadSource(src);
              }
              setUrl(src, id);
            }}
            onClose={() => setHistoryOpen(false)}
          />
        )}

        <div className="flex flex-col gap-3">
          {/* 1. 원본 */}
          <div className={stepCls}>
            <Label note={!paste && sourceModel ? name(sourceModel) : undefined}>
              {t.stepSource}
              {paste && <Help label={tg.helpLabel}>{t.pasteHelp}</Help>}
            </Label>

            {sourceId && missing && <p className="border-l-2 border-danger bg-danger-soft p-3 text-sm text-danger">{t.sourceMissing}</p>}

            {sourceId && !missing && !info && <p className="py-6 text-sm text-faint">…</p>}

            {sourceId && info && (
              <div>
                <div className="flex items-center justify-between gap-3 text-xs text-muted">
                  <span>
                    <span className="mr-2 rounded bg-text px-1.5 py-0.5 font-semibold text-bg">{fromGenerator ? t.sourceThis : t.sourceHistory}</span>
                    {fmtDate(info.source.createdAt, locale)}
                  </span>
                  <button onClick={reset} className="underline decoration-border underline-offset-2 hover:text-text">
                    {t.change}
                  </button>
                </div>
                <pre className="mt-3 max-h-48 overflow-auto border-l-2 border-border bg-bg p-3 font-mono text-[12px] leading-relaxed whitespace-pre-wrap text-muted">
                  {sourcePrompt?.prompt ?? "…"}
                </pre>
              </div>
            )}

            {!sourceId && pickMode === "history" && (
              <>
                {picker === null ? (
                  <p className="py-6 text-sm text-faint">…</p>
                ) : loggedOut ? (
                  <div className="py-4 text-sm text-muted">
                    <p>{t.historyLogin}</p>
                    <Link href="/login?next=/convert" className="btn btn-primary mt-3 px-3 py-1.5 text-xs">
                      {tr.loginCta}
                    </Link>
                  </div>
                ) : picker.length === 0 ? (
                  <div className="py-4 text-sm text-muted">
                    <p>{t.sourceEmpty}</p>
                    <Link href="/generate" className="btn btn-ghost mt-3 px-3 py-1.5 text-xs">
                      {t.toGenerator}
                    </Link>
                  </div>
                ) : (
                  <ul className="-mx-1 max-h-72 divide-y divide-border overflow-auto">
                    {picker.map((it) => (
                      <li key={it.id}>
                        <button onClick={() => pick(it.id)} className="flex w-full items-center justify-between gap-3 rounded px-1 py-2.5 text-left text-sm hover:bg-bg/60">
                          <span className="min-w-0">
                            <span className="block truncate">{it.requestText || "—"}</span>
                            <span className="font-mono text-[11px] text-faint">
                              {name(it.input?.profile ?? "minimax-h3-i2v")} · {fmtDate(it.createdAt, locale)}
                            </span>
                          </span>
                          <span className="shrink-0 text-xs text-faint">→</span>
                        </button>
                      </li>
                    ))}
                  </ul>
                )}
              </>
            )}

            {paste && (
              <div className="space-y-3">
                <Segmented
                  label={t.pasteModel}
                  value={pasteModel}
                  onChange={(v) => {
                    setPasteModel(v);
                    setPasteInfo(null);
                    setExtras({});
                  }}
                  options={profileIds.map((p) => ({ value: p, label: name(p) }))}
                />
                <div>
                  <textarea
                    value={pasteText}
                    onChange={(e) => setPasteText(e.target.value)}
                    maxLength={maxConvertChars}
                    rows={8}
                    placeholder={fmt(t.pastePlaceholder, { model: name(pasteModel) })}
                    className={`${inputCls} resize-y py-2.5 font-mono text-[12.5px]`}
                  />
                  <p className="mt-1.5 text-right font-mono text-[11px] text-faint tabular-nums">
                    {pasteText.length}/{maxConvertChars}
                  </p>
                </div>
              </div>
            )}
          </div>

          {/* 2. 바꿀 모델 */}
          {(paste || info) && (
            <div className={stepCls}>
              <Label>{t.stepTarget}</Label>
              {paste && !pasteInfo ? (
                <p className="text-sm text-faint">…</p>
              ) : targets.length === 0 ? (
                <p className="text-sm text-muted">{t.targetNone}</p>
              ) : (
                <>
                  <div className="flex flex-wrap items-center gap-3">
                    <span className="rounded-md border border-border px-3 py-1.5 text-sm text-muted">{name(sourceModel)}</span>
                    <span aria-hidden className="text-faint">
                      →
                    </span>
                    <Segmented label={t.stepTarget} value={target} onChange={setTarget} options={targets.map((x) => ({ value: x.profile, label: name(x.profile) }))} />
                  </div>
                  {targetInfo && (targetInfo.excluded.length > 0 || emptiedNow.length > 0 || targetInfo.durationChanged) && (
                    <ul className="mt-3 space-y-1 text-xs text-muted">
                      {targetInfo.excluded.length > 0 && <li>· {fmt(t.willExclude, { model: name(target), list: list(targetInfo.excluded) })}</li>}
                      {emptiedNow.length > 0 && <li>· {fmt(t.willEmpty, { list: list(emptiedNow) })}</li>}
                      {targetInfo.durationChanged && <li>· {fmt(t.durationChanged, { model: name(target), n: targetInfo.duration })}</li>}
                    </ul>
                  )}
                </>
              )}
            </div>
          )}

          {/* 3. 추가 항목 (대상에는 있고 원본에는 없는 것만) */}
          {targetInfo && targetInfo.extraInputs.length > 0 && (
            <div className={stepCls}>
              <Label note={tg.optional}>{fmt(t.extras, { model: name(target) })}</Label>
              <div className="grid gap-3 sm:grid-cols-2">
                {targetInfo.extraInputs.map((k) => (
                  <label key={k} className={k === "dialogue" ? "sm:col-span-2" : ""}>
                    <span className="mb-1 block text-xs text-muted">{t.extraFields[k]?.label ?? k}</span>
                    <input
                      value={extras[k] ?? ""}
                      maxLength={maxFieldChars}
                      onChange={(e) => setExtras((x) => ({ ...x, [k]: e.target.value }))}
                      placeholder={t.extraFields[k]?.hint}
                      className={inputCls}
                    />
                  </label>
                ))}
                {targetInfo.extraInputs.includes("dialogue") && (
                  <Select
                    className="sm:col-span-2"
                    label={t.dialogueMode}
                    value={dialogueMode}
                    disabled={!extras.dialogue?.trim()}
                    onChange={setDialogueMode}
                    options={(["on_screen", "voiceover"] as const).map((d) => ({ value: d, label: dialogueModes[d] ?? d }))}
                  />
                )}
              </div>
            </div>
          )}
        </div>

        <div className="mt-7">
          <button onClick={submit} disabled={!ready || loading} className="btn btn-primary w-full py-3">
            {loading ? t.converting : free || cost === 0 ? t.submitFree : fmt(t.submit, { cost })}
          </button>
          <p className="mt-2 text-xs text-faint">{free ? t.freeHelp : paste ? fmt(t.pasteCost, { cost }) : !sourceId && !paste ? t.needSource : ""}</p>
        </div>
      </section>

      {/* 결과 (생성기 결과 칸과 같은 모양) */}
      <section className="flex min-h-96 flex-col rounded-md bg-surface lg:sticky lg:top-20 lg:mt-11 lg:self-start">
        <div className="flex flex-1 flex-col p-5">
          {loading && (
            <div className="flex flex-1 flex-col justify-center py-14 font-mono text-sm text-muted">
              <p>
                {t.converting}
                <span className="animate-pulse">▍</span>
              </p>
            </div>
          )}
          {!loading && failure && (
            <div className="border-l-2 border-danger bg-danger-soft p-4 text-sm text-danger">
              <p>{failure.message}</p>
              {failure.creditNotice && <p className="mt-2 text-xs font-medium">{tr[failure.creditNotice]}</p>}
              {failure.abuseNotice && <p className="mt-2 text-xs font-semibold">{tr[failure.abuseNotice]}</p>}
              {failure.code === "LOGIN_REQUIRED" && (
                <Link href="/login?next=/convert" className="btn btn-primary mt-3 px-3 py-1.5 text-xs">
                  {tr.loginCta}
                </Link>
              )}
            </div>
          )}
          {!loading && !failure && !result && <div className="flex flex-1 items-center py-14 text-sm whitespace-pre-line text-faint">{t.empty}</div>}
          {!loading && !failure && result && (
            <div className="flex flex-col gap-3">
              <p className="flex items-center justify-between gap-3 text-xs text-muted">
                <span className="font-semibold text-text">{name(result.target)}</span>
                {result.saved && result.createdAt && <span>{fmt(t.viewing, { date: fmtDate(result.createdAt, locale) })}</span>}
              </p>
              {result.abuseNotice && (
                <p role="alert" className="border-l-2 border-danger bg-danger-soft px-3 py-2 text-xs font-semibold text-danger">
                  {tr[result.abuseNotice]}
                </p>
              )}
              {result.notices?.includes("neutralized") && (
                <p className="border-l-2 border-warn bg-warn-soft px-3 py-2 text-xs text-warn">{tr.neutralized}</p>
              )}
              <pre className="max-h-[30rem] overflow-auto border-l-2 border-accent bg-bg p-4 font-mono text-[12.5px] leading-relaxed whitespace-pre-wrap">
                {result.prompt}
              </pre>
              <div className="flex flex-wrap gap-2">
                <button onClick={() => copy("prompt")} className="btn btn-primary">
                  {copied === "prompt" ? t.copied : t.copy}
                </button>
                {!result.saved && ready && (
                  <button onClick={submit} className="btn btn-ghost">
                    {t.again}
                  </button>
                )}
              </div>
              {result.negativePrompt && (
                <div className="mt-1">
                  <p className="mb-1.5 text-xs font-semibold text-muted">{t.negative}</p>
                  <pre className="max-h-40 overflow-auto border-l-2 border-border bg-bg p-3 font-mono text-[12px] leading-relaxed whitespace-pre-wrap text-muted">
                    {result.negativePrompt}
                  </pre>
                  <button onClick={() => copy("negative")} className="btn btn-ghost mt-2">
                    {copied === "negative" ? t.copied : t.copyNegative}
                  </button>
                </div>
              )}
              {(result.excluded.length > 0 || result.emptied.length > 0 || result.durationChanged) && (
                <ul className="space-y-1 text-xs text-muted">
                  {result.excluded.length > 0 && <li>· {fmt(t.excluded, { list: list(result.excluded) })}</li>}
                  {result.emptied.length > 0 && <li>· {fmt(t.emptied, { list: list(result.emptied) })}</li>}
                  {result.durationChanged && <li>· {fmt(t.durationChanged, { model: name(result.target), n: result.duration ?? "" })}</li>}
                </ul>
              )}
            </div>
          )}
        </div>
      </section>

      {ackOpen && (
        <PolicyAck
          t={ack}
          onClose={() => setAckOpen(false)}
          onDone={() => {
            setAckOpen(false);
            void submit();
          }}
        />
      )}
    </div>
  );
}

function ConvertHistory({
  t,
  locale,
  name,
  loggedOut,
  onPick,
  onClose,
}: {
  t: Dictionary["convert"];
  locale: string;
  name: (p?: string | null) => string;
  loggedOut: boolean;
  onPick: (id: string, source: string | null) => void;
  onClose: () => void;
}) {
  const [items, setItems] = useState<ConvertHistoryItem[] | null>(null);
  useEffect(() => {
    fetch("/api/convert/history")
      .then((r) => r.json())
      .then((d) => setItems(d.items ?? []))
      .catch(() => setItems([]));
  }, []);
  return (
    <div className="absolute inset-x-0 top-11 z-20 max-h-[70vh] overflow-auto rounded-md border border-border bg-surface shadow-lg shadow-black/5">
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
              <button onClick={() => onPick(it.id, it.sourceRequestId)} className="flex w-full items-center justify-between gap-3 px-4 py-2.5 text-left text-sm hover:bg-bg">
                <span className="min-w-0">
                  <span className="block">
                    {name(it.source)} → <b>{name(it.target)}</b>
                  </span>
                  <span className="block truncate font-mono text-[11px] text-faint">{it.prompt.slice(0, 90)}</span>
                  <span className="font-mono text-[11px] text-faint">{fmtDate(it.createdAt, locale)}</span>
                </span>
                <span className="shrink-0 text-xs font-medium text-accent">{t.historyOpen} →</span>
              </button>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
