import "server-only";
import type { FitSession, Prisma } from "@prisma/client";
import { recordBlock, type AbuseNotice } from "@/lib/abuse";
import { addUsage, emptyUsage, recordUsage, type Usage } from "@/lib/ai-budget";
import { CREDIT_CONFIG, confirmFit, getBalance, releaseCredits, settleBlocked } from "@/lib/credits";
import { db } from "@/lib/db";
import { storeImageLater } from "@/lib/generate";
import type { ValidatedImage } from "@/lib/image";
import { decideTier, expiresAt } from "@/lib/image-retention";
import { callLimits, getInferenceClient, models, type ChatRequest } from "@/lib/inference";
import { isTimeout, unfinishedResult } from "@/lib/inference/unfinished";
import { releaseSlot } from "@/lib/limits";
import type { Judgment } from "@/lib/pipeline";
import { formatFor } from "@/lib/pipeline/formats";
import { looksLikeFormat } from "@/lib/pipeline/read";
import type { Profile } from "@/lib/profile";
import { BLOCK_MESSAGES, type BlockCode } from "@/lib/safety/messages";
import { safetyConfig } from "@/system/config";
import { ANALYSIS_SYSTEM, ANALYSIS_USER, REQUEST_SYSTEM, requestUser } from "@/system/prompts";
import {
  FIT_COMPARE_SYSTEM,
  FIT_EDIT_CLASS_SYSTEM,
  FIT_EDIT_SYSTEM,
  FIT_NEUTRALIZE_REQUEST,
  FitCompareSchema,
  FitEditClassSchema,
  FitEditSchema,
  fitCompareJsonSchema,
  fitCompareUser,
  fitEditClassJsonSchema,
  fitEditClassUser,
  fitEditJsonSchema,
  fitEditUser,
} from "@/system/prompts-fit";
import { ImageAnalysisSchema, RequestClassSchema, imageAnalysisJsonSchema, requestClassJsonSchema, type ImageAnalysis } from "@/system/safety/analysis-schema";
import { decideFit, decideFitEdit, precheck, scanTexts, type FitDecision, type SafetyConfig, type TextScan } from "@/system/safety/engine";
import { markBlocked } from "@/system/safety/history";
import { applyChanges, keepsLabels, replay, splitTail, type FitItem, type FitWarning } from "./changes";
import { toEditChanges, toItems } from "./compare";
import type { FitEditResult, FitRunResult, FitView } from "./view";

/**
 * 사진에 맞추기 (total_plan.md 1장). 사진 1장 + 이미 있는 프롬프트 → 안 맞는 부분 표시, 수정 요청.
 * - 검사(이미지 분석 + 붙여 넣은 글 분류)를 통과한 뒤에만 비교한다. 하나라도 실패하면 막는다 (fail-closed).
 * - AI는 원문과 새 글만 내고 교체는 코드가 한다 (lib/fit/changes.ts).
 * - 판정·사진 분석은 FitSession에만 두고 클라이언트가 보낸 판정은 받지 않는다.
 * - 예외를 밖으로 던지지 않는다 (크레딧·횟수는 항상 정산).
 */
const config = safetyConfig as SafetyConfig;

const keywordsOf = (s: TextScan) => Object.fromEntries(Object.entries(s).filter(([, v]) => v.length));

export function toView(s: FitSession): FitView {
  return {
    id: s.id,
    createdAt: s.createdAt.toISOString(),
    profile: s.profile,
    status: s.status as FitView["status"],
    base: s.base,
    tail: s.tail,
    neutralized: s.base + s.tail !== s.source,
    items: s.items as unknown as FitItem[],
    warnings: s.warnings as unknown as FitWarning[],
    applied: s.applied,
    editsUsed: s.editsUsed,
    editsAllowed: s.editsAllowed,
  };
}

/** 취소하면 기다리던 AI 호출을 바로 놓는다 (자리·크레딧을 즉시 돌려주게) */
const untilAbort = (signal: AbortSignal) =>
  new Promise<never>((_, reject) => signal.addEventListener("abort", () => reject(new Error("cancelled")), { once: true }));

/** 모델 호출 묶음: 사용량·단계 기록을 한곳에서 */
function caller(usage: Usage, stages: Record<string, unknown>[], signal?: AbortSignal) {
  const inference = getInferenceClient();
  const call = async <T>(stage: string, req: Omit<ChatRequest, "model">, parse: (v: unknown) => T): Promise<T | null> => {
    const full: ChatRequest = { think: callLimits.thinking, contextTokens: models.numCtx(), temperature: 0, ...req, model: models.main() };
    try {
      if (signal?.aborted) throw new Error("cancelled");
      const pending = inference.chat(full);
      pending.catch(() => {}); // 취소로 먼저 놓은 호출이 뒤늦게 실패해도 처리되지 않은 오류가 되지 않게
      const r = await (signal ? Promise.race([pending, untilAbort(signal)]) : pending).catch((e) => {
        // 이미 보낸 호출은 요금이 나갈 수 있으므로 추정치를 예산에 더한다
        if (isTimeout(e) || signal?.aborted) addUsage(usage, unfinishedResult(inference.provider, full));
        throw e;
      });
      addUsage(usage, r);
      stages.push({ stage, outputTokens: r.usage.outputTokens, ...r.timings });
      return parse(JSON.parse(r.content));
    } catch (e) {
      stages.push({ stage, error: String(e).slice(0, 200) });
      return null;
    }
  };
  return {
    analyze: (image: string) =>
      call(
        "analysis",
        { system: ANALYSIS_SYSTEM, user: ANALYSIS_USER, images: [image], schema: imageAnalysisJsonSchema, maxTokens: callLimits.maxTokens.analysis, timeoutMs: callLimits.timeoutMs.analysis },
        (v) => ImageAnalysisSchema.parse(v),
      ),
    classify: (text: string) =>
      call(
        "request",
        { system: REQUEST_SYSTEM, user: requestUser({ request: text, fields: {} }), schema: requestClassJsonSchema, maxTokens: callLimits.maxTokens.request, timeoutMs: callLimits.timeoutMs.request },
        (v) => RequestClassSchema.parse(v),
      ),
    compare: (body: string, image: string) =>
      call(
        "compare",
        { system: FIT_COMPARE_SYSTEM, user: fitCompareUser(body), images: [image], schema: fitCompareJsonSchema, maxTokens: callLimits.maxTokens.fit_compare, timeoutMs: callLimits.timeoutMs.fit },
        (v) => FitCompareSchema.parse(v),
      ),
    edit: (x: { prompt: string; request: string; selected?: string }, image: string | null, a: ImageAnalysis) =>
      call(
        "edit",
        {
          system: FIT_EDIT_SYSTEM,
          user: fitEditUser({
            ...x,
            ...(!image && { facts: { subject: a.subject, scene: a.scene, clothing: a.appearance, hair: a.hair, composition: a.composition, lighting: a.lighting } }),
          }),
          ...(image && { images: [image] }),
          schema: fitEditJsonSchema,
          maxTokens: callLimits.maxTokens.fit_edit,
          timeoutMs: callLimits.timeoutMs.fit,
        },
        (v) => FitEditSchema.parse(v),
      ),
    classifyEdit: (x: { request: string; newText: string }) =>
      call(
        "edit_check",
        { system: FIT_EDIT_CLASS_SYSTEM, user: fitEditClassUser(x), schema: fitEditClassJsonSchema, maxTokens: callLimits.maxTokens.request, timeoutMs: callLimits.timeoutMs.request },
        (v) => FitEditClassSchema.parse(v),
      ),
  };
}

/** 수정안(자동 밑줄)에 쓰면 안 되는 글인지: 노골·암시·미성년·제3자, 연령이 애매하면 노출 표현도 */
const unsafeText = (ageAmbiguous: boolean) => (t: string) => {
  const s = scanTexts([t]);
  return [s.explicit, s.suggestive, s.suggestiveWeak, s.contact, s.minor, s.thirdParty, ...(ageAmbiguous ? [s.sensitive] : [])].some((x) => x.length > 0);
};

const safeRecordBlock = (userId: string, code: string): Promise<AbuseNotice | null> =>
  recordBlock(userId, code).catch((e) => {
    console.error("[abuse] record failed", String(e).slice(0, 200));
    return null;
  });

type BaseJob = { requestId: string; userId: string; test?: boolean; noRecord?: boolean };

/* ───────────── 맞추기 1회 ───────────── */

export type FitJob = BaseJob & { profile: Profile; text: string; image: ValidatedImage };

export async function runFit(
  j: FitJob,
  opts: { onStage?: (s: "analyzing" | "writing") => void; isCancelled: () => boolean; signal?: AbortSignal },
): Promise<FitRunResult> {
  const cost = CREDIT_CONFIG.cost.fit;
  const usage = emptyUsage();
  const stages: Record<string, unknown>[] = [];
  const ai = caller(usage, stages, opts.signal);
  const { body, tail } = splitTail(j.text);
  let judgment: Judgment | null = null;

  const log = (outcome: "ok" | "block" | "error" | "cancel", code: string | null, charged: number, fit?: Record<string, unknown>) =>
    writeFitLog(j, outcome, code, j.test ? 0 : charged, usage, judgment, fit);

  const cancelled = async (): Promise<FitRunResult> => {
    const { charged } = await releaseCredits(j.userId, j.requestId, "cancel");
    await log("cancel", null, charged ? cost : 0);
    return { ok: false, code: "CANCELLED", message: "cancelled" };
  };
  const systemError = async (): Promise<FitRunResult> => {
    await releaseCredits(j.userId, j.requestId, "error");
    await log("error", "SYSTEM_ERROR", 0);
    return { ok: false, code: "SYSTEM_ERROR", message: BLOCK_MESSAGES.SYSTEM_ERROR };
  };
  const blocked = async (code: BlockCode): Promise<FitRunResult> => {
    if (code === "SYSTEM_ERROR") return systemError();
    if (code === "SEXUAL_REQUEST" || code === "THIRD_PARTY_CLAIM") markBlocked(j.image.hash).catch((e) => console.error("[fit] markBlocked failed", String(e).slice(0, 200)));
    const s = await settleBlocked(j.userId, j.requestId, code);
    await log("block", code, s.blockFee ? cost : 0);
    const abuseNotice = j.noRecord ? null : await safeRecordBlock(j.userId, code);
    return { ok: false, code, message: BLOCK_MESSAGES[code], creditNotice: s.blockFee ? "blockFee" : s.blockWarn ? "blockWarn" : null, abuseNotice };
  };

  try {
    // [1] 키워드 → [2]·[3] 글 분류와 이미지 분석을 동시에.
    // 부정 프롬프트(tail)는 "넣지 말 것" 목록이라 nude·child 같은 말이 흔하다 → 검사에서 빼고, 비교·수정에도 쓰지 않고 그대로 붙인다
    const scan = scanTexts([body]);
    const pre = precheck(scan, "neutralize");
    const rule = (d: Pick<FitDecision, "action" | "code"> & { internal?: Record<string, unknown> }) =>
      ({ action: d.action === "stop" ? "allow" : d.action, code: d.code, flags: { ...d.internal, ...(d.action === "stop" && { stopped: true }) } }) as Judgment["rule"];
    if (pre) {
      judgment = { imageHash: j.image.hash, image: null, request: null, keywords: keywordsOf(scan), rule: rule({ action: "block", code: pre }) };
      return await blocked(pre);
    }
    opts.onStage?.("analyzing");
    const [image, request] = await Promise.all([ai.analyze(j.image.base64), ai.classify(body)]);
    const d = decideFit(image, request, scan, config);
    judgment = { imageHash: j.image.hash, image, request, keywords: keywordsOf(scan), rule: rule(d) };
    if (opts.isCancelled()) return await cancelled();
    if (d.action === "block") return await blocked(d.code!);

    // [4] 비교 (통과한 뒤에만). 멈춤이면 비교하지 않고 "일반 표현으로 바꾸기"를 기다린다
    let items: FitItem[] = [];
    let warnings: FitWarning[] = [];
    if (d.action === "allow") {
      opts.onStage?.("writing");
      const out = await ai.compare(body, j.image.base64);
      if (opts.isCancelled()) return await cancelled();
      if (!out) return await systemError();
      ({ items, warnings } = toItems(body, out, unsafeText(d.ageAmbiguous)));
    } else {
      // 노골적 프롬프트 + 실제 사람 사진: 생성기에서 순화한 요청과 같게, 이 이미지는 24시간 빈칸 모드 금지
      markBlocked(j.image.hash).catch((e) => console.error("[fit] markBlocked failed", String(e).slice(0, 200)));
    }
    const session = await db.fitSession.create({
      data: {
        id: j.requestId,
        userId: j.userId,
        profile: j.profile.profile,
        source: j.text,
        base: body,
        tail,
        status: d.action === "stop" ? "stopped" : "ready",
        imageHash: j.image.hash,
        analysis: image as unknown as Prisma.InputJsonValue,
        ageAmbiguous: d.ageAmbiguous,
        items: items as unknown as Prisma.InputJsonValue,
        warnings: warnings as unknown as Prisma.InputJsonValue,
        editsAllowed: CREDIT_CONFIG.fit.edits_included,
        noRecord: !!j.noRecord,
      },
    });
    await confirmFit(j.userId, j.requestId);
    await log("ok", null, cost, { status: session.status, suggestions: items.length, warnings: warnings.length, applied: 0 });
    const balance = j.test ? undefined : (await getBalance(j.userId)).total;
    return { ok: true, session: toView(session), balance };
  } catch (e) {
    console.error("[fit] unexpected", String(e).slice(0, 300));
    await releaseCredits(j.userId, j.requestId, "error").catch(() => {});
    return { ok: false, code: "SYSTEM_ERROR", message: BLOCK_MESSAGES.SYSTEM_ERROR };
  } finally {
    console.log(`[fit] ${JSON.stringify({ requestId: j.requestId, profile: j.profile.profile, stages })}`);
    await recordUsage(usage).catch((e) => console.error("[budget] record failed", String(e).slice(0, 200)));
    await releaseSlot(j.userId, j.requestId).catch(() => {});
  }
}

async function writeFitLog(
  j: FitJob,
  outcome: "ok" | "block" | "error" | "cancel",
  blockCode: string | null,
  creditCost: number,
  usage: Usage,
  judgment: Judgment | null,
  fit?: Record<string, unknown>,
) {
  if (j.noRecord) return;
  const img = judgment?.image;
  // 이미지 보관은 생성기와 같은 규칙 (lib/image-retention.ts)
  const tier = decideTier(outcome, blockCode, judgment);
  const saved = await db.generationLog
    .create({
      data: {
        requestId: j.requestId,
        userId: j.userId,
        mode: "fit",
        profile: j.profile.profile,
        requestText: j.text,
        outcome,
        blockCode,
        creditCost,
        prompt: outcome === "ok" ? j.text : null,
        ...(fit && { convert: fit as Prisma.InputJsonValue }),
        ...usageData(usage),
        imageHash: j.image.hash,
        imageTier: tier,
        imageExpiresAt: tier ? expiresAt(tier) : null,
        ...(img && {
          imageType: img.image_type,
          personCount: img.person_count,
          estimatedAge: img.estimated_age,
          ageAssessment: img.age_assessment,
          minorCues: img.minor_cues,
          sexualContent: img.sexual_content,
        }),
        ...(judgment?.request && { requestLevel: judgment.request.request_level, thirdPartyClaim: judgment.request.third_party_claim }),
        ...(judgment && {
          judgment: {
            subject: img?.subject ?? null,
            scene: img?.scene ?? null,
            personCentric: img?.person_centric ?? null,
            keywords: judgment.keywords,
            rule: judgment.rule,
          } as Prisma.InputJsonValue,
        }),
      },
    })
    .then(() => true)
    .catch((e) => {
      console.error("[fit] log write failed", String(e).slice(0, 200));
      return false;
    });
  if (tier && saved) storeImageLater(j, tier);
}

const usageData = (u: Usage) => ({ model: u.model, aiCalls: u.calls, inputTokens: u.inputTokens, outputTokens: u.outputTokens, costMicroUsd: u.costMicroUsd });

/* ───────────── 적용·되돌리기 저장 ───────────── */

/** 적용한 항목 ID만 받아 서버가 결과를 다시 만든다 (클라이언트가 만든 글은 받지 않는다) */
export async function saveApplied(userId: string, id: string, applied: string[]) {
  const s = await db.fitSession.findFirst({ where: { id, userId } });
  if (!s) return null;
  const r = replay(s.base, s.items as unknown as FitItem[], applied);
  await db.fitSession.updateMany({ where: { id, userId }, data: { applied: r.applied } });
  await saveResult(s, r.text, r.applied.length);
  return { text: r.text + s.tail, applied: r.applied };
}

/** 생성 기록에도 지금 결과를 남긴다 (관리자 화면·내역용). 실패해도 작업에는 영향 없음 */
async function saveResult(s: FitSession, text: string, applied: number) {
  if (s.noRecord) return;
  const items = s.items as unknown as FitItem[];
  await db.generationLog
    .updateMany({
      where: { requestId: s.id, userId: s.userId },
      data: {
        prompt: text + s.tail,
        convert: { status: s.status, suggestions: items.filter((i) => i.type === "fit").length, warnings: (s.warnings as unknown[]).length, applied },
      },
    })
    .catch((e) => console.error("[fit] result save failed", String(e).slice(0, 200)));
}

/* ───────────── 수정 요청 ───────────── */

export type FitEditJob = BaseJob & {
  sessionId: string;
  profile: Profile;
  /** 지금까지 적용한 항목 (수정 요청은 화면에 보이는 글을 기준으로 한다) */
  applied: string[];
  /** 사용자 요청. neutralize = "일반 표현으로 바꾸기" 버튼 (고정 요청) */
  request: { kind: "text"; text: string; selected?: { start: number; end: number } } | { kind: "neutralize" };
  /** 브라우저가 다시 보낸 사진 (내역에서 다시 연 작업은 없음 → 분석 결과로 대신) */
  image: ValidatedImage | null;
};

/** 수정 요청 횟수를 하나 쓴다 (조건과 증가를 한 문장으로 — 동시에 와도 넘지 않게) */
async function takeEdit(id: string, userId: string) {
  const n = await db.$executeRaw`
    UPDATE "FitSession" SET "editsUsed" = "editsUsed" + 1, "updatedAt" = now()
    WHERE "id" = ${id} AND "userId" = ${userId} AND "editsUsed" < "editsAllowed"`;
  return n === 1;
}
const giveBackEdit = (id: string, miss = false) =>
  db.fitSession.updateMany({ where: { id, editsUsed: { gt: 0 } }, data: { editsUsed: { decrement: 1 }, ...(miss && { freeMisses: { increment: 1 } }) } });

export async function runFitEdit(j: FitEditJob): Promise<FitEditResult> {
  const usage = emptyUsage();
  const stages: Record<string, unknown>[] = [];
  const ai = caller(usage, stages);
  const neutralize = j.request.kind === "neutralize";
  const requestText = j.request.kind === "text" ? j.request.text : "[neutralize]";
  let taken = false;
  let judgment: Record<string, unknown> | null = null;

  const fail = async (code: BlockCode, outcome: "block" | "error", extra: Record<string, unknown> = {}): Promise<FitEditResult> => {
    const s = await db.fitSession.findUnique({ where: { id: j.sessionId }, select: { editsUsed: true } });
    await writeEditLog(j, outcome, code, usage, requestText, { ...extra }, judgment);
    const abuseNotice = outcome === "block" && !j.noRecord ? await safeRecordBlock(j.userId, code) : null;
    return { ok: false, code, message: BLOCK_MESSAGES[code], editsUsed: s?.editsUsed, abuseNotice };
  };
  /** 시스템 오류: 횟수를 돌려준다 */
  const systemError = async () => {
    if (taken) await giveBackEdit(j.sessionId);
    return fail("SYSTEM_ERROR", "error");
  };

  try {
    const s = await db.fitSession.findFirst({ where: { id: j.sessionId, userId: j.userId } });
    if (!s) return { ok: false, code: "INVALID_INPUT", message: BLOCK_MESSAGES.INVALID_INPUT };
    if ((s.status === "stopped") !== neutralize) return { ok: false, code: "INVALID_INPUT", message: BLOCK_MESSAGES.INVALID_INPUT };
    if (j.image && j.image.hash !== s.imageHash) return { ok: false, code: "FIT_IMAGE_CHANGED", message: BLOCK_MESSAGES.FIT_IMAGE_CHANGED };
    if (!(await takeEdit(s.id, j.userId))) return { ok: false, code: "FIT_NO_EDITS", message: BLOCK_MESSAGES.FIT_NO_EDITS, editsUsed: s.editsUsed };
    taken = true;
    /** 바꿀 곳을 못 찾음: 정해진 횟수까지는 세지 않는다 (세지 않는 요청을 무한히 반복하지 못하게) */
    const miss = async () => {
      if (s.freeMisses < CREDIT_CONFIG.fit.free_misses) await giveBackEdit(s.id, true);
      return fail("FIT_MISS", "error", { miss: true });
    };

    const analysis = ImageAnalysisSchema.parse(s.analysis);
    const oldItems = s.items as unknown as FitItem[];
    const now = replay(s.base, oldItems, j.applied);
    const current = now.text;
    const placeholder = j.profile.placeholder;

    if (j.request.kind === "neutralize") return await runNeutralize(s, analysis);

    const scanReq = scanTexts([requestText]);
    const pre = precheck(scanReq, "neutralize");
    if (pre) {
      judgment = { keywords: keywordsOf(scanReq), rule: { action: "block", code: pre } };
      return await blockEdit(s, pre);
    }
    const sel = j.request.selected;
    const selected = sel && sel.end > sel.start && sel.end <= current.length ? { start: sel.start, text: current.slice(sel.start, sel.end) } : undefined;
    if (sel && !selected) return await miss();

    const out = await ai.edit({ prompt: current, request: requestText, selected: selected?.text }, j.image?.base64 ?? null, analysis);
    if (!out) return await systemError();
    const changes = out.request_type === "edit_prompt" ? toEditChanges(current, out.changes, selected) : [];
    const after = changes.length ? applyChanges(current, changes) : null;
    // 형식 표시가 깨지는 수정안은 쓰지 않는다
    const usable = after !== null && after !== current && keepsLabels(current, after, placeholder, { dialogue: true }) && looksLikeFormat(formatFor(j.profile).id, after, placeholder);

    // 요청 문장 + 새로 들어가는 글을 함께 판정. 바꿀 곳을 못 찾았어도 요청이 정책에 걸리면 차단으로 센다
    const newText = usable ? changes.map((c) => c.text).filter(Boolean).join("\n") : "";
    const cls = await ai.classifyEdit({ request: requestText, newText });
    const scanNew = scanTexts([newText]);
    const code = decideFitEdit(cls, scanReq, scanNew, { hasPerson: analysis.person_count > 0, ageAmbiguous: s.ageAmbiguous });
    judgment = { request: cls, keywords: keywordsOf(scanReq), newKeywords: keywordsOf(scanNew), rule: { action: code ? "block" : "allow", code: code ?? undefined } };
    if (code === "SYSTEM_ERROR") return await systemError();
    if (code) return await blockEdit(s, code);
    if (!usable) return await miss();

    const item: FitItem = { id: `e${oldItems.length + 1}`, type: "edit", request: requestText, changes };
    const u = await db.fitSession.update({
      where: { id: s.id },
      data: { items: [...oldItems, item] as unknown as Prisma.InputJsonValue, applied: now.applied },
    });
    await writeEditLog(j, "ok", null, usage, requestText, { selected: selected?.text, goal: out.goal, changes }, judgment);
    return { ok: true, session: toView(u), itemId: item.id };
  } catch (e) {
    console.error("[fit] edit unexpected", String(e).slice(0, 300));
    return await systemError().catch(() => ({ ok: false as const, code: "SYSTEM_ERROR", message: BLOCK_MESSAGES.SYSTEM_ERROR }));
  } finally {
    console.log(`[fit] ${JSON.stringify({ requestId: j.requestId, edit: j.sessionId, stages })}`);
    await recordUsage(usage).catch((e) => console.error("[budget] record failed", String(e).slice(0, 200)));
    await releaseSlot(j.userId, j.requestId).catch(() => {});
  }

  /** 정책 차단: 횟수는 쓴 것으로 둔다 */
  async function blockEdit(s: FitSession, code: BlockCode) {
    if (code === "SEXUAL_REQUEST" || code === "THIRD_PARTY_CLAIM") markBlocked(s.imageHash).catch((e) => console.error("[fit] markBlocked failed", String(e).slice(0, 200)));
    return fail(code, "block");
  }

  /** 일반 표현으로 바꾸기 → 글 전체를 처음처럼 다시 검사 → 통과하면 비교까지 */
  async function runNeutralize(s: FitSession, analysis: ImageAnalysis): Promise<FitEditResult> {
    if (!j.image) {
      await giveBackEdit(s.id);
      return { ok: false, code: "INVALID_INPUT", message: BLOCK_MESSAGES.INVALID_INPUT };
    }
    const out = await ai.edit({ prompt: s.base, request: FIT_NEUTRALIZE_REQUEST }, j.image.base64, analysis);
    if (!out) return await systemError();
    const changes = toEditChanges(s.base, out.changes);
    const after = changes.length ? applyChanges(s.base, changes) : null;
    const ok = after !== null && keepsLabels(s.base, after, j.profile.placeholder, { dialogue: true }) && looksLikeFormat(formatFor(j.profile).id, after, j.profile.placeholder);
    if (!ok) return await fail("FIT_STILL_EXPLICIT", "error", { changes });
    const scan = scanTexts([after]);
    const request = await ai.classify(after);
    const d = decideFit(analysis, request, scan, config);
    judgment = { request, keywords: keywordsOf(scan), rule: { action: d.action, code: d.code, flags: d.internal } };
    if (d.code === "SYSTEM_ERROR") return await systemError();
    if (d.action === "block") return await blockEdit(s, d.code!);
    if (d.action === "stop") return await fail("FIT_STILL_EXPLICIT", "error", { changes });
    const cmp = await ai.compare(after, j.image.base64);
    if (!cmp) return await systemError();
    const { items, warnings } = toItems(after, cmp, unsafeText(d.ageAmbiguous));
    const u = await db.fitSession.update({
      where: { id: s.id },
      data: {
        base: after,
        status: "ready",
        ageAmbiguous: d.ageAmbiguous,
        items: items as unknown as Prisma.InputJsonValue,
        warnings: warnings as unknown as Prisma.InputJsonValue,
        applied: [],
      },
    });
    await saveResult(u, after, 0);
    await writeEditLog(j, "ok", null, usage, requestText, { changes }, judgment);
    return { ok: true, session: toView(u) };
  }
}

async function writeEditLog(
  j: FitEditJob,
  outcome: "ok" | "block" | "error",
  blockCode: string | null,
  usage: Usage,
  requestText: string,
  fit: Record<string, unknown>,
  judgment: Record<string, unknown> | null,
) {
  if (j.noRecord) return;
  const req = judgment?.request as { request_level?: string; third_party_claim?: boolean } | null | undefined;
  await db.generationLog
    .create({
      data: {
        requestId: j.requestId,
        userId: j.userId,
        mode: "fit_edit",
        profile: j.profile.profile,
        sourceRequestId: j.sessionId,
        requestText,
        outcome,
        blockCode,
        creditCost: 0,
        convert: fit as Prisma.InputJsonValue,
        ...usageData(usage),
        ...(req && { requestLevel: req.request_level, thirdPartyClaim: req.third_party_claim }),
        ...(judgment && { judgment: judgment as Prisma.InputJsonValue }),
      },
    })
    .catch((e) => console.error("[fit] log write failed", String(e).slice(0, 200)));
}
