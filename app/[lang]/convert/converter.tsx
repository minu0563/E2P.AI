"use client";

import Link from "next/link";
import { useCallback, useEffect, useState } from "react";
import { Select } from "@/components/select";
import type { Dictionary } from "@/lib/i18n/dictionaries/ko";
import { fmt, fmtDate } from "@/lib/i18n/format";
import { splitPrompt, type HistoryItem } from "@/lib/history";
import { PolicyAck } from "../generate/generator";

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

export function Converter({
  locale,
  maxFieldChars,
  maxConvertChars,
  profileIds,
  t,
  tr,
  te,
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
  models: Record<string, string>;
  dialogueModes: Record<string, string>;
  ack: Dictionary["generator"]["ack"];
}) {
  const [sourceId, setSourceId] = useState<string | null>(null);
  const [fromGenerator, setFromGenerator] = useState(false);
  const [info, setInfo] = useState<SourceInfo | null>(null);
  const [infoError, setInfoError] = useState<"login" | "missing" | null>(null);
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
  // 원본 고르기: 생성 기록에서 | 직접 붙여넣기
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
    setInfoError(null);
    setSourcePrompt(null);
    setExtras({});
    try {
      const r = await fetch(`/api/convert?source=${encodeURIComponent(id)}`);
      if (r.status === 401) return setInfoError("login");
      if (!r.ok) return setInfoError("missing");
      const d = (await r.json()) as SourceInfo & { ok: boolean };
      setInfo(d);
      setTarget((cur) => (d.targets.some((x) => x.profile === cur) ? cur : (d.targets[0]?.profile ?? "")));
      const h = await fetch(`/api/history?id=${encodeURIComponent(id)}`).then((x) => x.json());
      if (h.ok && h.items?.[0]?.prompt) setSourcePrompt(splitPrompt(h.items[0].prompt));
    } catch {
      setInfoError("missing");
    }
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
      return it;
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
    }
    if (view && ID.test(view)) void openSaved(view);
    if (!src) {
      fetch("/api/history")
        .then(async (r) => {
          if (r.status === 401) return setInfoError("login");
          const d = (await r.json()) as { items: HistoryItem[] };
          setPicker(d.items ?? []);
        })
        .catch(() => setPicker([]));
    }
    /* eslint-enable react-hooks/set-state-in-effect */
  }, [loadSource, openSaved]);

  useEffect(() => {
    if (pickMode !== "paste" || !pasteModel) return;
    let live = true;
    fetch(`/api/convert?model=${encodeURIComponent(pasteModel)}`)
      .then(async (r) => {
        if (r.status === 401) return setInfoError("login");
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

  const paste = !sourceId && pickMode === "paste";
  const targets = paste ? (pasteInfo?.targets ?? []) : (info?.targets ?? []);
  const targetInfo = targets.find((x) => x.profile === target) ?? null;
  const cost = paste ? (pasteInfo?.cost ?? 1) : (info?.cost ?? 1);
  const free = !paste && !!info?.free;

  async function submit() {
    if ((!sourceId && !paste) || !targetInfo || loading) return;
    if (paste && !pasteText.trim()) return;
    setLoading(true);
    setFailure(null);
    setCopied(null);
    try {
      const body = {
        source: paste ? { kind: "external", profile: pasteModel, text: pasteText } : { kind: "internal", requestId: sourceId },
        target,
        extras: Object.fromEntries(targetInfo.extraInputs.map((k) => [k, extras[k] ?? ""]).filter(([, v]) => v.trim())),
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

  /** 대상 모델·추가 입력·변환 버튼 (내부·붙여넣기 공통). 컴포넌트가 아니라 함수로 불러 입력 칸이 다시 만들어지지 않는다 */
  const targetForm = () => (
    <>
        {targets.length === 0 ? (
          <p className="text-sm text-muted">{t.targetNone}</p>
        ) : (
          <>
            <Select
              label={t.target}
              value={target}
              onChange={(v) => setTarget(v)}
              options={targets.map((x) => ({ value: x.profile, label: name(x.profile) }))}
            />

            {targetInfo && (
              <div className="space-y-1.5 text-xs text-muted">
                {targetInfo.excluded.length > 0 && <p>{fmt(t.willExclude, { model: name(target), list: list(targetInfo.excluded) })}</p>}
                {targetInfo.emptied.filter((f) => !extras[f as ExtraKey]?.trim()).length > 0 && (
                  <p>{fmt(t.willEmpty, { list: list(targetInfo.emptied.filter((f) => !extras[f as ExtraKey]?.trim())) })}</p>
                )}
                {targetInfo.durationChanged && <p>{fmt(t.durationChanged, { model: name(target), n: targetInfo.duration })}</p>}
              </div>
            )}

            {targetInfo && targetInfo.extraInputs.length > 0 && (
              <div className="rounded-md bg-bg/70 p-3">
                <p className="text-sm font-semibold">{t.extras}</p>
                <p className="mt-0.5 mb-3 text-xs text-muted">{fmt(t.extrasHelp, { model: name(target) })}</p>
                <div className="grid gap-3">
                  {targetInfo.extraInputs.map((k) => (
                    <label key={k}>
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

            <div>
              <button onClick={submit} disabled={loading || !targetInfo || (paste && !pasteText.trim())} className="btn btn-primary w-full py-3 disabled:opacity-50">
                {loading ? t.converting : free || cost === 0 ? t.submitFree : fmt(t.submit, { cost })}
              </button>
              {free && <p className="mt-2 text-xs text-faint">{t.freeHelp}</p>}
              {paste && cost > 0 && <p className="mt-2 text-xs text-faint">{fmt(t.pasteCost, { cost })}</p>}
            </div>
          </>
        )}
    </>
  );

  if (infoError === "login") {
    return (
      <div className="rounded-md bg-surface p-6 text-sm">
        <p>{t.loginNeeded}</p>
        <Link href="/login?next=/convert" className="btn btn-primary mt-3 px-3 py-1.5 text-xs">
          {tr.loginCta}
        </Link>
      </div>
    );
  }

  return (
    <div className="grid gap-10 lg:grid-cols-[minmax(0,1fr)_minmax(0,1fr)]">
      <section className="relative">
        <div className="mb-5 flex items-center justify-between gap-3 text-sm">
          <p className="font-semibold">{t.source}</p>
          <div className="flex items-center gap-4">
            {sourceId && (
              <button
                onClick={() => {
                  setSourceId(null);
                  setInfo(null);
                  setResult(null);
                  setFailure(null);
                  setUrl(null, null);
                  setPicker(null);
                  fetch("/api/history")
                    .then((r) => r.json())
                    .then((d) => setPicker(d.items ?? []))
                    .catch(() => setPicker([]));
                }}
                className="text-muted hover:text-text"
              >
                {t.newConvert}
              </button>
            )}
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

        {!sourceId && (
          <div role="tablist" aria-label={t.source} className="mb-4 flex w-fit rounded-md border border-border bg-surface p-0.5 text-sm">
            {(["history", "paste"] as const).map((m) => (
              <button
                key={m}
                role="tab"
                aria-selected={pickMode === m}
                onClick={() => {
                  setPickMode(m);
                  setResult(null);
                  setFailure(null);
                }}
                className={`rounded px-3 py-1.5 transition ${pickMode === m ? "bg-text font-semibold text-bg" : "text-muted hover:text-text"}`}
              >
                {m === "history" ? t.sourceHistory : t.sourcePaste}
              </button>
            ))}
          </div>
        )}

        {paste && (
          <div className="space-y-6">
            <div className="space-y-3">
              <Select
                label={t.pasteModel}
                value={pasteModel}
                onChange={(v) => setPasteModel(v)}
                options={profileIds.map((p) => ({ value: p, label: name(p) }))}
              />
              <div>
                <textarea
                  value={pasteText}
                  onChange={(e) => setPasteText(e.target.value)}
                  maxLength={maxConvertChars}
                  rows={9}
                  placeholder={t.pastePlaceholder}
                  className={`${inputCls} resize-y font-mono text-[12.5px]`}
                />
                <div className="mt-1 flex justify-between gap-3 text-[11px] text-faint">
                  <span>{t.pasteHelp}</span>
                  <span className="shrink-0 font-mono tabular-nums">
                    {pasteText.length}/{maxConvertChars}
                  </span>
                </div>
              </div>
            </div>
            {targetForm()}
          </div>
        )}

        {!sourceId && pickMode === "history" && (
          <div className="rounded-md bg-surface p-4">
            <p className="mb-3 text-sm text-muted">{t.sourcePick}</p>
            {picker === null ? (
              <p className="text-sm text-faint">…</p>
            ) : picker.length === 0 ? (
              <div className="text-sm text-muted">
                <p>{t.sourceEmpty}</p>
                <Link href="/generate" className="btn btn-primary mt-3 px-3 py-1.5 text-xs">
                  {t.toGenerator}
                </Link>
              </div>
            ) : (
              <ul className="divide-y divide-border">
                {picker.map((it) => (
                  <li key={it.id}>
                    <button onClick={() => pick(it.id)} className="flex w-full items-center justify-between gap-3 py-2.5 text-left text-sm hover:text-accent">
                      <span className="min-w-0">
                        <span className="block truncate">{it.requestText || "—"}</span>
                        <span className="font-mono text-[11px] text-faint">
                          {name(it.input?.profile ?? "minimax-h3-i2v")} · {fmtDate(it.createdAt, locale)}
                        </span>
                      </span>
                      <span className="shrink-0 text-xs font-medium text-accent">{t.convertCta} →</span>
                    </button>
                  </li>
                ))}
              </ul>
            )}
          </div>
        )}

        {sourceId && infoError === "missing" && (
          <p className="border-l-2 border-danger bg-danger-soft p-4 text-sm text-danger">{t.sourceMissing}</p>
        )}

        {sourceId && info && (
          <div className="space-y-6">
            <div className="rounded-md bg-surface p-4 text-sm">
              <p className="flex flex-wrap items-center gap-2">
                <span className="rounded bg-text px-2 py-0.5 text-xs font-semibold text-bg">{fromGenerator ? t.sourceThis : t.sourceHistory}</span>
                <span className="text-muted">
                  {t.sourceModel}: <b className="text-text">{name(info.source.profile)}</b> · {fmtDate(info.source.createdAt, locale)}
                </span>
              </p>
              {sourcePrompt && (
                <details className="mt-3">
                  <summary className="cursor-pointer text-xs text-muted">{t.original}</summary>
                  <pre className="mt-2 max-h-56 overflow-auto border-l-2 border-border bg-bg p-3 font-mono text-[12px] leading-relaxed whitespace-pre-wrap text-muted">
                    {sourcePrompt.prompt}
                  </pre>
                </details>
              )}
            </div>

            {targetForm()}
          </div>
        )}
      </section>

      <section className="flex min-h-80 flex-col rounded-md bg-surface p-5 lg:sticky lg:top-20 lg:self-start">
        <p className="mb-3 text-sm font-semibold">{t.result}</p>
        {loading && (
          <p className="py-14 font-mono text-sm text-muted">
            {t.converting}
            <span className="animate-pulse">▍</span>
          </p>
        )}
        {!loading && failure && (
          <div className="border-l-2 border-danger bg-danger-soft p-4 text-sm text-danger">
            <p>{failure.message}</p>
            {failure.creditNotice && <p className="mt-2 text-xs font-medium">{tr[failure.creditNotice]}</p>}
            {failure.abuseNotice && <p className="mt-2 text-xs font-semibold">{tr[failure.abuseNotice]}</p>}
          </div>
        )}
        {!loading && !failure && result && (
          <div className="flex flex-col gap-3">
            {result.saved && result.createdAt && <p className="text-xs text-muted">{fmt(t.viewing, { date: fmtDate(result.createdAt, locale) })}</p>}
            {result.notices?.includes("neutralized") && (
              <p className="border-l-2 border-warn bg-warn-soft px-3 py-2 text-xs text-warn">{tr.neutralized}</p>
            )}
            {(result.excluded.length > 0 || result.emptied.length > 0 || result.durationChanged) && (
              <div className="space-y-1 border-l-2 border-border px-3 py-1 text-xs text-muted">
                {result.excluded.length > 0 && <p>{fmt(t.excluded, { list: list(result.excluded) })}</p>}
                {result.emptied.length > 0 && <p>{fmt(t.emptied, { list: list(result.emptied) })}</p>}
                {result.durationChanged && <p>{fmt(t.durationChanged, { model: name(result.target), n: result.duration ?? "" })}</p>}
              </div>
            )}
            <p className="text-xs text-muted">{name(result.target)}</p>
            <pre className="max-h-[30rem] overflow-auto border-l-2 border-accent bg-bg p-4 font-mono text-[12.5px] leading-relaxed whitespace-pre-wrap">
              {result.prompt}
            </pre>
            <div className="flex flex-wrap gap-2">
              <button onClick={() => copy("prompt")} className="btn btn-primary">
                {copied === "prompt" ? t.copied : t.copy}
              </button>
            </div>
            {result.negativePrompt && (
              <div>
                <p className="mb-1.5 text-xs font-semibold text-muted">{t.negative}</p>
                <pre className="max-h-40 overflow-auto border-l-2 border-border bg-bg p-3 font-mono text-[12px] leading-relaxed whitespace-pre-wrap text-muted">
                  {result.negativePrompt}
                </pre>
                <button onClick={() => copy("negative")} className="btn btn-ghost mt-2">
                  {copied === "negative" ? t.copied : t.copyNegative}
                </button>
              </div>
            )}
            {!result.saved && <p className="text-[11px] text-faint">{t.again}</p>}
          </div>
        )}
        {!loading && !failure && !result && <p className="py-14 text-sm text-faint">{t.lead}</p>}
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
  onPick,
  onClose,
}: {
  t: Dictionary["convert"];
  locale: string;
  name: (p?: string | null) => string;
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
    <div className="absolute inset-x-0 top-9 z-20 max-h-[70vh] overflow-auto rounded-md border border-border bg-surface shadow-lg shadow-black/5">
      <div className="flex items-center justify-between border-b border-border px-4 py-2">
        <p className="text-sm font-semibold">{t.history}</p>
        <button onClick={onClose} className="text-xs text-muted hover:text-text">
          ×
        </button>
      </div>
      <p className="px-4 pt-2 text-[11px] text-faint">{t.historyNote}</p>
      {items === null ? (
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
