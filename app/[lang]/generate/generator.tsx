"use client";

import { readStream } from "@/lib/read-stream";
import { CAMERA_AMPLITUDES, CAMERA_MOTIONS, CAMERA_SPEEDS, type CameraAmplitude, type CameraMotion, type CameraSpeed } from "@/lib/camera";
import { useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { splitPrompt, type HistoryItem } from "@/lib/history";
import type { Dictionary } from "@/lib/i18n/dictionaries/ko";
import { fmt, fmtDate } from "@/lib/i18n/format";
import { MODEL_COOKIE, slugFor, type FieldKey, type Pace, type Profile } from "@/lib/profile";
import { nearestRatio } from "@/lib/aspect";
import { Select } from "@/components/select";
import { ImageDrop } from "./image-drop";
import { ResultPanel, type Progress, type Result } from "./result-panel";
import { SAMPLES } from "@/lib/showcase";
import { resizeForUpload } from "@/lib/client-image";
import { loadExample } from "@/lib/example-load";

type Props = {
  /** 탭으로 고를 수 있는 대상 모델 프로필 */
  profiles: Profile[];
  initialProfileId: string;
  placeholderEnabled: boolean;
  /** 시작·끝 이미지 모드 (기능 스위치) */
  startEndEnabled: boolean;
  startEndCost: number;
  /** 크레딧을 돌려받는 하루 취소 횟수 */
  freeCancels: number;
  limits: { max_source_bytes: number; max_image_side: number; max_request_chars: number; max_field_chars: number };
  locale: string;
  t: Dictionary["generator"];
  tr: Dictionary["result"];
  te: Dictionary["errors"];
  outcomes: Record<string, string>;
};

type InputMode = "natural" | "fields";

const inputCls =
  "w-full rounded-md border border-border bg-surface px-3 py-2 text-sm outline-none transition focus:border-line";

export function Generator({
  profiles,
  initialProfileId,
  placeholderEnabled,
  startEndEnabled,
  startEndCost,
  freeCancels,
  limits,
  locale,
  t,
  tr,
  te,
  outcomes,
}: Props) {
  // 대상 모델: 탭으로 바꾸면 화면 안에서 바꾸고 주소(/generate/h3 · /generate/wan)만 바꾼다 → 이미지·입력값 유지
  const [profileId, setProfileId] = useState(initialProfileId);
  const profile = profiles.find((p) => p.profile === profileId) ?? profiles[0];
  const { fields, groups, paces, duration: durationSpec, aspect_ratios: aspectRatios, placeholder } = profile;
  /** Wan처럼 대사·시선·시작·끝 이미지가 없는 모델은 그 칸을 숨긴다 (값은 남겨 두고 보내지 않는다) */
  const hasDialogue = fields.some((f) => f.key === "dialogue");
  const hasGaze = profile.output_format !== "wan";
  const modelStartEnd = startEndEnabled && profile.start_end !== false;
  const [file, setFile] = useState<File | null>(null);
  // 시작·끝 이미지 모드: 끝 이미지(마지막 프레임). 끝 이미지만 넣는 경우는 없다
  const [frames, setFrames] = useState<"single" | "start_end">("single");
  const [fileEnd, setFileEnd] = useState<File | null>(null);
  const [ratios, setRatios] = useState<{ start: string; end: string }>({ start: "", end: "" });
  const startEnd = modelStartEnd && frames === "start_end";
  const [duration, setDuration] = useState(durationSpec.default);
  const [aspectRatio, setAspectRatio] = useState("");
  // 사용자가 비율을 직접 고르기 전까지는 사진 비율에 맞춰 자동으로 고른다
  const [aspectAuto, setAspectAuto] = useState(true);
  // 결과 옆에 보여 줄 H3 설정 (생성할 때의 길이·비율)
  const [settings, setSettings] = useState<{ duration: number; aspectRatio: string; fps?: number } | null>(null);
  const [pace, setPace] = useState<Pace>("normal");
  const [cameraMotion, setCameraMotion] = useState<CameraMotion>("auto");
  const [cameraAmplitude, setCameraAmplitude] = useState<CameraAmplitude>("normal");
  const [cameraSpeed, setCameraSpeed] = useState<CameraSpeed>("normal");
  const [gaze, setGaze] = useState<"auto" | "camera">("auto");
  const [dialogueMode, setDialogueMode] = useState<"on_screen" | "voiceover">("on_screen");
  // 고정·흔들림·1인칭·자동은 폭·속도가 없다
  const cameraModifiable = !["auto", "static", "shake_slight", "shake_strong", "pov"].includes(cameraMotion);
  const [mode, setMode] = useState<InputMode>("natural");
  const [request, setRequest] = useState("");
  const [values, setValues] = useState<Record<string, string>>({});
  const [usePlaceholder, setUsePlaceholder] = useState(false);
  const [autoFilled, setAutoFilled] = useState<Partial<Record<FieldKey, string>>>({});
  const [loading, setLoading] = useState(false);
  const [elapsed, setElapsed] = useState(0);
  const [progress, setProgress] = useState<Progress | null>(null);
  const [result, setResult] = useState<Result | null>(null);
  const [loadedNote, setLoadedNote] = useState<string | null>(null);
  const [historyOpen, setHistoryOpen] = useState(false);
  const abortRef = useRef<AbortController | null>(null);
  // 첫 생성 전 이용약관·허용 정책 확인 창 (서버가 POLICY_ACK_REQUIRED로 알려 준다)
  const [ackOpen, setAckOpen] = useState(false);

  /** 취소: 연결을 끊으면 서버가 남은 처리를 건너뛴다. 크레딧은 하루 정해진 횟수까지만 반환 */
  function cancel() {
    abortRef.current?.abort();
  }
  const router = useRouter();

  /** 모델 바꾸기: 입력값은 그대로, 길이·비율은 새 모델 범위로 맞춘다. 마지막 모델은 쿠키로 기억 (/generate가 그쪽으로 보냄) */
  /** 시작(한 장) 이미지가 바뀌었을 때: 화면 비율 자동 선택 */
  function pickStart(f: File | null) {
    setFile(f);
    setAutoFilled({});
    if (!f) return setRatios((r) => ({ ...r, start: "" }));
    createImageBitmap(f)
      .then((b) => {
        const r = nearestRatio(b.width, b.height, aspectRatios);
        setRatios((x) => ({ ...x, start: r }));
        // 화면 비율은 시작 이미지 기준
        if (aspectAuto) setAspectRatio(r);
        b.close();
      })
      .catch(() => {});
  }

  /** 미리 만들어 둔 샘플 결과를 보여준다 (AI 호출·크레딧·기록 없음) */
  function showSample(id: string = profileId) {
    const s = SAMPLES[id];
    if (!s) return;
    setSettings(null);
    setLoadedNote(null);
    setResult({
      ok: true,
      requestId: `sample:${id}`,
      prompt: s.prompt,
      negativePrompt: s.negativePrompt,
      filled: {},
      notices: [],
      meta: { shot_type: "", viewpoint: "" },
      timings: { totalMs: 0 },
      loaded: true,
      sample: { image: s.image, request: locale === "ko" ? s.request.ko : s.request.en },
    });
  }

  function switchModel(id: string, opts: { keepResult?: boolean } = {}) {
    const next = profiles.find((p) => p.profile === id);
    if (!next || id === profileId) return;
    const d = next.duration;
    setDuration((cur) => (cur === durationSpec.default ? d.default : Math.min(Math.max(cur, d.min), d.max)));
    if (aspectRatio && !next.aspect_ratios.includes(aspectRatio)) {
      setAspectRatio("");
      setAspectAuto(true);
    }
    if (next.start_end === false) setFrames("single");
    setProfileId(id);
    if (result?.ok && result.sample) {
      // 샘플을 보던 중이면 바꾼 모델의 샘플로
      showSample(id);
    } else if (!opts.keepResult) {
      setResult(null);
      setSettings(null);
      setAutoFilled({});
    }
    const slug = slugFor(id);
    document.cookie = `${MODEL_COOKIE}=${slug}; path=/; max-age=31536000; samesite=lax`;
    const lang = window.location.pathname.match(/^\/(ko|en)(?=\/)/)?.[0] ?? "";
    window.history.replaceState(null, "", `${lang}/generate/${slug}`);
  }

  // 사진 비율 자동 선택은 모델이 바뀌어도 다시 (21:9는 H3만)
  useEffect(() => {
    if (!file || !aspectAuto) return;
    createImageBitmap(file)
      .then((b) => {
        setAspectRatio(nearestRatio(b.width, b.height, aspectRatios));
        b.close();
      })
      .catch(() => {});
    // eslint-disable-next-line react-hooks/exhaustive-deps -- 모델이 바뀔 때만
  }, [profileId]);

  useEffect(() => {
    if (!loading) return;
    const started = Date.now();
    const id = setInterval(() => setElapsed(Math.floor((Date.now() - started) / 1000)), 500);
    return () => clearInterval(id);
  }, [loading]);

  /** 기록 하나를 입력칸·결과에 되살린다 */
  function applyHistory(item: HistoryItem) {
    const i = item.input;
    // 기록의 모델로 탭을 바꾼다 (예전 기록은 H3)
    const target = profiles.find((p) => p.profile === i?.profile) ?? profiles[0];
    if (target.profile !== profileId) switchModel(target.profile, { keepResult: true });
    if (i) {
      setMode(i.inputMode);
      setRequest(i.request ?? "");
      setValues({ ...i.fields });
      setPace(i.pace ?? "normal");
      setDuration(i.duration ?? target.duration.default);
      setAspectRatio(i.aspectRatio ?? "");
      setAspectAuto(!i.aspectRatio);
      setSettings({ duration: i.duration ?? target.duration.default, aspectRatio: i.aspectRatio ?? "", fps: target.fps });
      setUsePlaceholder(!!i.placeholder);
      setCameraMotion(i.camera?.motion ?? "auto");
      setCameraAmplitude(i.camera?.amplitude ?? "normal");
      setCameraSpeed(i.camera?.speed ?? "normal");
      setGaze(i.gaze ?? "auto");
      setDialogueMode(i.dialogueMode ?? "on_screen");
      if (startEndEnabled) setFrames(target.start_end !== false ? (i.frames ?? "single") : "single");
    } else {
      setMode("natural");
      setRequest(item.requestText);
    }
    setAutoFilled({});
    const saved = item.prompt ? splitPrompt(item.prompt) : null;
    setResult(
      saved
        ? {
            ok: true,
            requestId: item.id,
            ...saved,
            filled: {},
            notices: [],
            meta: { shot_type: "", viewpoint: "" },
            timings: { totalMs: 0 },
            loaded: true,
          }
        : null,
    );
    setLoadedNote(fmt(t.loaded, { date: fmtDate(item.createdAt, locale) }));
    setHistoryOpen(false);
  }

  // /generate?load=요청ID (내 계정 페이지에서 '열기')
  useEffect(() => {
    const id = new URLSearchParams(window.location.search).get("load");
    if (!id) return;
    fetch(`/api/history?id=${encodeURIComponent(id)}`)
      .then((r) => r.json())
      .then((d: { ok: boolean; items?: HistoryItem[] }) => {
        if (d.ok && d.items?.[0]) applyHistory(d.items[0]);
      })
      .catch(() => {});
    window.history.replaceState(null, "", window.location.pathname);
    // eslint-disable-next-line react-hooks/exhaustive-deps -- 처음 한 번만
  }, []);

  // 예시의 "이 이미지로 해 보기"(/generate/h3?example=chef): 이미지·요청(시작·끝 예시는 두 장)을 채워 둔다
  useEffect(() => {
    const id = new URLSearchParams(window.location.search).get("example");
    if (!id) return;
    void loadExample(id, locale).then(async (ex) => {
      if (!ex) return;
      try {
        const start = await resizeForUpload(ex.image, limits.max_image_side);
        const end = ex.imageEnd && modelStartEnd ? await resizeForUpload(ex.imageEnd, limits.max_image_side) : null;
        setMode("natural");
        setRequest(ex.request);
        pickStart(start);
        if (end) {
          setFrames("start_end");
          setFileEnd(end);
        }
        window.history.replaceState(null, "", window.location.pathname);
      } catch {
        /* 못 읽으면 비워 둔다 */
      }
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps -- 처음 한 번만
  }, []);

  // 크롬 익스텐션의 "웹에서 이어서 하기": ?from=extension 일 때만 이미지·요청·모델을 받는다.
  // 익스텐션의 e2pai.app 전용 스크립트가 같은 창에서 postMessage로 넘긴다 (다른 창·다른 출처는 무시).
  // 받은 이미지는 직접 고른 이미지와 똑같이 형식·크기 확인 → 브라우저에서 줄이기(EXIF 제거)를 거친다.
  // (주소에서 ?from=을 지운 뒤에도 기억: 개발 모드 StrictMode는 effect를 두 번 실행한다)
  const fromExtension = useRef<boolean | null>(null);
  useEffect(() => {
    fromExtension.current ??= new URLSearchParams(window.location.search).get("from") === "extension";
    if (!fromExtension.current) return;
    window.history.replaceState(null, "", window.location.pathname);
    let done = false;
    const onMessage = async (e: MessageEvent) => {
      if (done || e.source !== window || e.origin !== window.location.origin) return;
      const d = e.data as { source?: string; type?: string; image?: unknown; request?: unknown; profile?: unknown } | null;
      if (d?.source !== "e2p-ext" || d.type !== "handoff") return;
      done = true;
      fromExtension.current = false; // 한 번만 받는다
      window.postMessage({ source: "e2p-web", type: "handoff-ok" }, window.location.origin);
      if (typeof d.profile === "string" && profiles.some((p) => p.profile === d.profile)) switchModel(d.profile);
      if (typeof d.request === "string") {
        setMode("natural");
        setRequest(d.request.slice(0, limits.max_request_chars));
      }
      if (typeof d.image !== "string" || !/^data:image\/(jpeg|png|webp);base64,/.test(d.image)) return;
      try {
        const blob = await (await fetch(d.image)).blob();
        if (blob.size > limits.max_source_bytes) return;
        const f = await resizeForUpload(new File([blob], "image", { type: blob.type }), limits.max_image_side);
        pickStart(f);
      } catch {
        /* 못 읽는 이미지면 비워 둔다 (사용자가 다시 고르면 됨) */
      }
    };
    window.addEventListener("message", onMessage);
    window.postMessage({ source: "e2p-web", type: "handoff-ready" }, window.location.origin);
    return () => window.removeEventListener("message", onMessage);
    // eslint-disable-next-line react-hooks/exhaustive-deps -- 처음 한 번만
  }, []);

  function reset() {
    setRequest("");
    setValues({});
    setUsePlaceholder(false);
    setPace("normal");
    setDuration(durationSpec.default);
    setAspectRatio("");
    setAspectAuto(true);
    setSettings(null);
    setCameraMotion("auto");
    setCameraAmplitude("normal");
    setCameraSpeed("normal");
    setGaze("auto");
    setDialogueMode("on_screen");
    setAutoFilled({});
    setResult(null);
    setLoadedNote(null);
  }

  const imagesReady = !!file && (!startEnd || !!fileEnd);
  const canSubmit = imagesReady && !loading && (mode === "fields" || usePlaceholder || request.trim().length > 0);

  async function submit() {
    if (!file || loading || (startEnd && !fileEnd)) return;
    setLoading(true);
    setElapsed(0);
    setResult(null);
    setLoadedNote(null);
    const form = new FormData();
    form.set("image", file);
    if (startEnd && fileEnd) {
      form.set("frames", "start_end");
      form.set("imageEnd", fileEnd);
    }
    form.set("profile", profileId);
    form.set("inputMode", mode);
    form.set("request", request);
    form.set("duration", String(duration));
    form.set("aspectRatio", aspectRatio);
    setSettings({ duration, aspectRatio, fps: profile.fps });
    form.set("pace", pace);
    form.set("cameraMotion", cameraMotion);
    form.set("cameraAmplitude", cameraAmplitude);
    form.set("cameraSpeed", cameraSpeed);
    if (hasGaze) form.set("gaze", gaze);
    if (hasDialogue) form.set("dialogueMode", dialogueMode);
    if (usePlaceholder) form.set("placeholder", "on");
    if (mode === "fields") {
      for (const f of fields) form.set(`field.${f.key}`, values[f.key] ?? "");
    }
    const ac = new AbortController();
    abortRef.current = ac;
    setProgress(null);
    try {
      // 진행 단계와 결과를 스트림으로 받는다 (실패 응답은 일반 JSON)
      const res = await fetch("/api/generate", { method: "POST", body: form, signal: ac.signal });
      let data: Result;
      if (res.headers.get("content-type")?.includes("application/x-ndjson") && res.body) {
        const done = await readStream(res.body, setProgress);
        if (!done || ("code" in done && done.code === "CANCELLED")) return;
        data = done as Result;
      } else {
        data = (await res.json()) as Result;
      }
      if (!data.ok && data.code === "POLICY_ACK_REQUIRED") {
        setAckOpen(true);
        return;
      }
      // 서버 메시지 대신 현재 언어의 문구로
      if (!data.ok && te[data.code]) data.message = te[data.code];
      setResult(data);
      if (data.ok) setAutoFilled(data.filled);
      router.refresh(); // 헤더 크레딧 잔액 갱신
    } catch (e) {
      if ((e as Error).name !== "AbortError") {
        setResult({ ok: false, code: "SYSTEM_ERROR", message: t.serverDown });
      }
    } finally {
      setLoading(false);
      setProgress(null);
    }
  }

  return (
    <div className="grid grid-cols-1 gap-10 lg:grid-cols-[minmax(0,1fr)_minmax(0,1fr)]">
      <section className="relative">
        {/* 새로 시작 · 기록 */}
        <div className="mb-5 flex items-center justify-between gap-3">
          {profiles.length > 1 ? (
            <div role="tablist" aria-label={t.model} className="flex rounded-md border border-border bg-surface p-0.5 text-sm">
              {profiles.map((p) => (
                <button
                  key={p.profile}
                  role="tab"
                  aria-selected={p.profile === profileId}
                  disabled={loading}
                  onClick={() => switchModel(p.profile)}
                  className={`rounded px-3 py-1.5 transition ${
                    p.profile === profileId ? "bg-text font-semibold text-bg" : "text-muted hover:text-text"
                  }`}
                >
                  {t.models[p.profile] ?? p.label}
                </button>
              ))}
            </div>
          ) : (
            <span />
          )}
          <div className="flex items-center gap-4 text-sm">
            <button onClick={reset} className="text-muted hover:text-text">
              {t.newPrompt}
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
          <HistoryPanel
            t={t}
            locale={locale}
            outcomes={outcomes}
            onPick={applyHistory}
            onClose={() => setHistoryOpen(false)}
          />
        )}

        <div className="flex flex-col gap-3">
          {loadedNote && (
            <p className="border-l-2 border-accent bg-accent-soft px-3 py-2 text-xs leading-relaxed text-text">{loadedNote}</p>
          )}

          <div className={stepCls}>
            <div className="mb-2 flex items-center justify-between gap-3">
              <Label>
                {t.image}
                {startEnd && <Help label={t.helpLabel}>{t.framesHelp}</Help>}
              </Label>
              {modelStartEnd && (
                <div role="radiogroup" aria-label={t.image} className="flex shrink-0 rounded-md border border-border bg-surface p-0.5 text-xs">
                  {(
                    [
                      ["single", t.framesSingle],
                      ["start_end", `${t.framesStartEnd} · ${fmt(t.framesCost, { n: startEndCost })}`],
                    ] as const
                  ).map(([v, label]) => (
                    <button
                      key={v}
                      type="button"
                      role="radio"
                      aria-checked={frames === v}
                      onClick={() => {
                        setFrames(v);
                        setResult(null);
                      }}
                      className={`rounded px-2.5 py-1.5 transition ${frames === v ? "bg-surface-2 font-semibold text-text" : "text-muted hover:text-text"}`}
                    >
                      {label}
                    </button>
                  ))}
                </div>
              )}
            </div>
            <div className={startEnd ? "grid gap-3 sm:grid-cols-2" : ""}>
              <ImageDrop
                file={file}
                label={startEnd ? t.frameStart : undefined}
                compact={startEnd}
                maxBytes={limits.max_source_bytes}
                maxSide={limits.max_image_side}
                t={t}
                onChange={pickStart}
              />
              {startEnd && (
                <ImageDrop
                  file={fileEnd}
                  label={t.frameEnd}
                  compact
                  maxBytes={limits.max_source_bytes}
                  maxSide={limits.max_image_side}
                  t={t}
                  onChange={(f) => {
                    setFileEnd(f);
                    if (!f) return setRatios((r) => ({ ...r, end: "" }));
                    createImageBitmap(f)
                      .then((b) => {
                        setRatios((x) => ({ ...x, end: nearestRatio(b.width, b.height, aspectRatios) }));
                        b.close();
                      })
                      .catch(() => {});
                  }}
                />
              )}
            </div>
            {startEnd && file && fileEnd && ratios.start && ratios.end && ratios.start !== ratios.end && (
              <p className="mt-2 text-xs text-warn">{fmt(t.framesRatioWarn, { a: ratios.start, b: ratios.end })}</p>
            )}
          </div>

          <div className={stepCls}>
            <Label>
              {t.motion}
              <Help label={t.helpLabel}>{mode === "natural" ? t.helpNatural : t.helpFields}</Help>
            </Label>
            <div role="tablist" className="mb-3 flex gap-5 border-b border-border text-sm">
              {(
                [
                  ["natural", t.tabNatural],
                  ["fields", t.tabFields],
                ] as const
              ).map(([m, label]) => (
                <button
                  key={m}
                  role="tab"
                  aria-selected={mode === m}
                  onClick={() => setMode(m)}
                  className={`-mb-px border-b-2 pb-2 transition ${
                    mode === m ? "border-line font-semibold text-text" : "border-transparent text-muted hover:text-text"
                  }`}
                >
                  {label}
                </button>
              ))}
            </div>

            <textarea
              value={request}
              onChange={(e) => setRequest(e.target.value)}
              maxLength={limits.max_request_chars}
              rows={3}
              placeholder={mode === "natural" ? t.naturalPlaceholder : t.fieldsPlaceholder}
              className={`${inputCls} resize-none py-2.5`}
            />
            <div className="mt-1.5 flex items-center justify-between gap-2">
              {mode === "natural" ? (
                <div className="flex flex-wrap gap-x-3 gap-y-1">
                  {t.examples.map((ex) => (
                    <button
                      key={ex}
                      onClick={() => setRequest(ex)}
                      className="text-xs text-muted underline decoration-border underline-offset-2 hover:text-text hover:decoration-accent"
                    >
                      {ex}
                    </button>
                  ))}
                </div>
              ) : (
                <span />
              )}
              <span className="shrink-0 font-mono text-[11px] text-faint tabular-nums">
                {request.length}/{limits.max_request_chars}
              </span>
            </div>

            {mode === "fields" && (
              <div className="mt-4 space-y-2">
                {groups.map((g) => {
                  const gf = fields.filter((f) => f.group === g.key);
                  const filledCount = gf.filter((f) => values[f.key]?.trim()).length;
                  return (
                    <details key={g.key} open={g.open} className="group rounded-md bg-bg/70 px-3">
                      <summary className="flex cursor-pointer list-none items-center justify-between py-2.5 text-sm font-semibold select-none">
                        <span>{t.groups[g.key] ?? g.label}</span>
                        <span className="flex items-center gap-3 font-mono text-[11px] font-normal text-faint">
                          {filledCount > 0 && <span className="text-accent">{fmt(t.filledCount, { n: filledCount })}</span>}
                          <span className="transition group-open:rotate-45">+</span>
                        </span>
                      </summary>
                      <div className="grid gap-3 pb-3 sm:grid-cols-2">
                        {gf.map((f) => {
                          const isKey = f.key === "key_action";
                          const disabled = isKey && usePlaceholder;
                          const tf = t.fieldsByModel[profileId]?.[f.key] ?? t.fields[f.key] ?? { label: f.label, hint: f.hint };
                          return (
                            <label key={f.key} className={isKey ? "sm:col-span-2" : ""}>
                              <span className="mb-1 block text-xs text-muted">{tf.label}</span>
                              {isKey ? (
                                <textarea
                                  rows={2}
                                  value={disabled ? "" : (values[f.key] ?? "")}
                                  disabled={disabled}
                                  maxLength={limits.max_field_chars}
                                  onChange={(e) => setValues((v) => ({ ...v, [f.key]: e.target.value }))}
                                  placeholder={disabled ? placeholder : (autoFilled[f.key] ?? tf.hint)}
                                  className={`${inputCls} resize-none disabled:bg-surface-2 disabled:placeholder:font-mono`}
                                />
                              ) : (
                                <input
                                  value={values[f.key] ?? ""}
                                  maxLength={limits.max_field_chars}
                                  onChange={(e) => setValues((v) => ({ ...v, [f.key]: e.target.value }))}
                                  placeholder={autoFilled[f.key] ?? tf.hint}
                                  className={inputCls}
                                />
                              )}
                            </label>
                          );
                        })}
                      </div>
                    </details>
                  );
                })}
              </div>
            )}
          </div>

          <div className={stepCls}>
            <Label>{t.videoSettings}</Label>
            <span className="mb-1 flex items-center gap-1 text-xs text-muted">
              {t.pace}
              <Help label={t.helpLabel}>{t.helpPace}</Help>
            </span>
            <div role="radiogroup" className="grid grid-cols-3 border border-border text-sm">
              {paces.map((p, i) => (
                <button
                  key={p.key}
                  role="radio"
                  aria-checked={pace === p.key}
                  onClick={() => setPace(p.key)}
                  className={`py-2 transition ${i ? "border-l border-border" : ""} ${
                    pace === p.key ? "bg-text font-semibold text-bg" : "text-muted hover:text-text"
                  }`}
                >
                  {t.paces[p.key] ?? p.label}
                </button>
              ))}
            </div>
            <div className="mt-3 grid grid-cols-2 gap-3">
              <Select
                label={t.duration}
                value={String(duration)}
                onChange={(v) => setDuration(Number(v))}
                options={Array.from({ length: durationSpec.max - durationSpec.min + 1 }, (_, i) => durationSpec.min + i).map((n) => ({
                  value: String(n),
                  label: fmt(t.seconds, { n }),
                }))}
              />
              <Select
                label={t.aspect}
                hint={aspectAuto && aspectRatio ? t.aspectFromImage : undefined}
                value={aspectRatio}
                onChange={(v) => {
                  setAspectRatio(v);
                  setAspectAuto(false);
                }}
                options={[{ value: "", label: t.aspectNone }, ...aspectRatios.map((r) => ({ value: r, label: r }))]}
              />
            </div>
          </div>

          {/* 4. 촬영 설정: 카메라 프리셋(공식 문장), 시선, 대사 방식. 항상 보이게 (비워 두면 자동) */}
          <div className={stepCls}>
            <Label note={t.optional}>
              {t.direction}
              <Help label={t.helpLabel}>{t.helpDirection}</Help>
            </Label>
            <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
              <Select
                className="col-span-2"
                label={t.camera}
                value={cameraMotion}
                onChange={setCameraMotion}
                options={CAMERA_MOTIONS.map((m) => ({ value: m, label: t.cameraMotions[m] ?? m }))}
              />
              <Select
                label={t.cameraAmplitude}
                value={cameraAmplitude}
                disabled={!cameraModifiable}
                onChange={setCameraAmplitude}
                options={CAMERA_AMPLITUDES.map((a) => ({ value: a, label: t.cameraAmplitudes[a] ?? a }))}
              />
              <Select
                label={t.cameraSpeed}
                value={cameraSpeed}
                disabled={!cameraModifiable}
                onChange={setCameraSpeed}
                options={CAMERA_SPEEDS.map((sp) => ({ value: sp, label: t.cameraSpeeds[sp] ?? sp }))}
              />
              {hasGaze && (
                <Select
                  className="col-span-2"
                  label={t.gaze}
                  value={gaze}
                  onChange={setGaze}
                  options={(["auto", "camera"] as const).map((g) => ({ value: g, label: t.gazes[g] ?? g }))}
                />
              )}
              {mode === "fields" && hasDialogue && (
                <Select
                  className="col-span-2"
                  label={t.dialogueMode}
                  value={dialogueMode}
                  disabled={!values.dialogue?.trim()}
                  onChange={setDialogueMode}
                  options={(["on_screen", "voiceover"] as const).map((d) => ({ value: d, label: t.dialogueModes[d] ?? d }))}
                />
              )}
            </div>
          </div>

          {placeholderEnabled && (
            <div className="flex items-center gap-2 rounded-lg bg-surface-2 px-4 py-3 text-sm">
              <label className="flex flex-1 cursor-pointer items-center gap-2.5">
                <input
                  type="checkbox"
                  checked={usePlaceholder}
                  onChange={(e) => setUsePlaceholder(e.target.checked)}
                  className="size-4 accent-accent"
                />
                <span>{t.placeholderToggle}</span>
              </label>
              <Help label={t.helpLabel} align="right">
                {fmt(t.helpPlaceholder, { ph: placeholder })}
              </Help>
            </div>
          )}
        </div>

        <div className="mt-7 flex items-center gap-2">
          <button onClick={submit} disabled={!canSubmit} className="btn btn-primary flex-1 py-3">
            {loading ? fmt(t.generating, { n: elapsed }) : startEnd ? fmt(t.submitStartEnd, { n: startEndCost }) : t.submit}
          </button>
          {loading && (
            <button onClick={cancel} className="btn btn-ghost py-3">
              {t.cancel}
            </button>
          )}
        </div>
        {loading && <p className="mt-2 text-xs text-faint">{fmt(t.cancelNote, { n: freeCancels })}</p>}
        {!file ? (
          <div className="mt-2 flex flex-wrap items-center justify-between gap-x-3 gap-y-1 text-xs">
            <p className="text-faint">{t.needImage}</p>
            {SAMPLES[profileId] && !loading && (
              <button onClick={() => showSample()} title={t.sampleHelp} className="text-muted underline decoration-border underline-offset-4 hover:text-text">
                {t.sample}
              </button>
            )}
          </div>
        ) : (
          startEnd && !fileEnd && <p className="mt-2 text-xs text-faint">{t.needEndImage}</p>
        )}
      </section>

      <ResultPanel result={result} loading={loading} elapsed={elapsed} progress={progress} onRegenerate={submit} canRegenerate={imagesReady} settings={settings} target={{ id: profileId, name: t.models[profileId] ?? profile.label }} t={tr} />
      {ackOpen && (
        <PolicyAck
          t={t.ack}
          onClose={() => setAckOpen(false)}
          onDone={() => {
            setAckOpen(false);
            submit();
          }}
        />
      )}
    </div>
  );
}

/** 첫 생성 전 확인 창: 핵심 금지 사항 + 약관·정책 링크 + 확인 체크 → 기록 후 원래 요청을 다시 보낸다 */
export function PolicyAck({ t, onClose, onDone }: { t: Dictionary["generator"]["ack"]; onClose: () => void; onDone: () => void }) {
  const [checked, setChecked] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState(false);
  async function confirm() {
    setBusy(true);
    setError(false);
    try {
      const res = await fetch("/api/policy-ack", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ confirm: true }),
      });
      if (!res.ok) throw new Error();
      onDone();
    } catch {
      setError(true);
      setBusy(false);
    }
  }
  return (
    <div role="dialog" aria-modal="true" aria-labelledby="ack-title" className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4">
      <div className="max-h-[90vh] w-full max-w-lg overflow-y-auto border border-line bg-bg p-5 text-sm">
        <h2 id="ack-title" className="text-lg font-semibold">
          {t.title}
        </h2>
        <ul className="mt-3 list-disc space-y-1.5 pl-5 text-muted">
          {t.points.map((p) => (
            <li key={p}>{p}</li>
          ))}
        </ul>
        <p className="mt-3 text-xs text-muted">
          {t.read}{" "}
          <a href="/terms" target="_blank" className="underline">
            {t.terms}
          </a>
          {" · "}
          <a href="/policy" target="_blank" className="underline">
            {t.policy}
          </a>
        </p>
        <label className="mt-4 flex cursor-pointer items-start gap-2">
          <input type="checkbox" checked={checked} onChange={(e) => setChecked(e.target.checked)} className="mt-0.5 accent-accent" />
          <span>{t.confirm}</span>
        </label>
        {error && <p className="mt-2 text-xs text-danger">{t.error}</p>}
        <div className="mt-4 flex justify-end gap-2">
          <button onClick={onClose} className="btn btn-ghost px-3 py-1.5">
            {t.cancel}
          </button>
          <button onClick={confirm} disabled={!checked || busy} className="btn btn-primary px-3 py-1.5 disabled:opacity-50">
            {t.button}
          </button>
        </div>
      </div>
    </div>
  );
}

function HistoryPanel({
  t,
  locale,
  outcomes,
  onPick,
  onClose,
}: {
  t: Dictionary["generator"];
  locale: string;
  outcomes: Record<string, string>;
  onPick: (item: HistoryItem) => void;
  onClose: () => void;
}) {
  const [items, setItems] = useState<HistoryItem[] | null>(null);
  const [needLogin, setNeedLogin] = useState(false);

  useEffect(() => {
    fetch("/api/history")
      .then(async (r) => {
        if (r.status === 401) return setNeedLogin(true);
        const d = (await r.json()) as { items: HistoryItem[] };
        setItems(d.items);
      })
      .catch(() => setItems([]));
  }, []);

  return (
    <div className="absolute inset-x-0 top-9 z-20 max-h-[70vh] overflow-auto rounded-md border border-border bg-surface shadow-lg shadow-black/5">
      <div className="flex items-center justify-between border-b border-border px-4 py-2">
        <p className="text-sm font-semibold">{t.historyTitle}</p>
        <button onClick={onClose} className="text-xs text-muted hover:text-text">
          {t.close}
        </button>
      </div>
      {needLogin ? (
        <p className="px-4 py-6 text-sm text-muted">{t.historyLogin}</p>
      ) : items === null ? (
        <p className="px-4 py-6 font-mono text-xs text-faint">…</p>
      ) : items.length === 0 ? (
        <p className="px-4 py-6 text-sm text-muted">{t.historyEmpty}</p>
      ) : (
        <ul className="divide-y divide-border">
          {items.map((it) => {
            const summary =
              it.requestText || it.input?.fields?.key_action || Object.values(it.input?.fields ?? {})[0] || "—";
            return (
              <li key={it.id}>
                <button
                  onClick={() => onPick(it)}
                  className="grid w-full grid-cols-[1fr_auto] items-center gap-3 px-4 py-3 text-left hover:bg-surface-2"
                >
                  <span className="min-w-0">
                    <span className="block truncate text-sm">{summary}</span>
                    <span className="mt-0.5 block font-mono text-[11px] text-faint">
                      {fmtDate(it.createdAt, locale)} · {outcomes[it.outcome] ?? it.outcome}
                      {it.input && ` · ${it.input.duration}s · ${it.input.pace}`}
                    </span>
                  </span>
                  <span className="text-xs font-medium text-accent">{t.historyLoad} →</span>
                </button>
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
}

/** ? 버튼을 누르면 설명이 열린다. 바깥을 누르거나 Esc로 닫힘 */
export function Help({
  children,
  label,
  align = "left",
}: {
  children: React.ReactNode;
  label: string;
  align?: "left" | "right";
}) {
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLSpanElement>(null);
  useEffect(() => {
    if (!open) return;
    const close = (e: Event) => {
      if (e instanceof KeyboardEvent ? e.key === "Escape" : !ref.current?.contains(e.target as Node)) setOpen(false);
    };
    document.addEventListener("mousedown", close);
    document.addEventListener("keydown", close);
    return () => {
      document.removeEventListener("mousedown", close);
      document.removeEventListener("keydown", close);
    };
  }, [open]);
  return (
    <span ref={ref} className="relative ml-1.5 inline-flex">
      <button
        type="button"
        aria-label={label}
        aria-expanded={open}
        onClick={(e) => {
          e.preventDefault();
          setOpen((o) => !o);
        }}
        className={`grid size-4 place-items-center rounded-full border font-mono text-[10px] leading-none transition ${
          open ? "border-line bg-text text-bg" : "border-border text-faint hover:border-line hover:text-text"
        }`}
      >
        ?
      </button>
      {open && (
        <span
          role="tooltip"
          className={`absolute top-6 z-30 w-72 border border-line bg-surface p-3 text-xs leading-relaxed font-normal text-muted ${
            align === "right" ? "right-0" : "left-0"
          }`}
        >
          {children}
        </span>
      )}
    </span>
  );
}

export function Label({ children, note }: { children: React.ReactNode; note?: string }) {
  return (
    <h2 className="mb-3 flex items-center gap-1.5 text-[15px] font-semibold">
      {children}
      {note && <span className="ml-auto text-xs font-normal text-faint">{note}</span>}
    </h2>
  );
}

/** 섹션: 연한 배경으로 구분 (입력칸은 bg-surface라 배경 위에서 또렷하게 보인다) */
export const stepCls = "rounded-lg bg-surface-2 p-4 sm:p-5";
