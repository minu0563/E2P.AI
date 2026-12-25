import "server-only";
import type { Prisma } from "@prisma/client";
import { recordBlock, type AbuseNotice } from "@/lib/abuse";
import { addUsage, checkBudget, emptyUsage, recordUsage, type Usage } from "@/lib/ai-budget";
import { CREDIT_CONFIG, confirmConvert, getBalance, releaseCredits, settleBlocked } from "@/lib/credits";
import { db } from "@/lib/db";
import { OTHER_MODES, joinPrompt } from "@/lib/history";
import { callLimits, getInferenceClient, models, type ChatRequest } from "@/lib/inference";
import { isTimeout, unfinishedResult } from "@/lib/inference/unfinished";
import { releaseSlot } from "@/lib/limits";
import { assembleFromIR, isSafetyViolation, modelExtraInputs, planConvert, prepareIR, type ConvertExtras } from "@/lib/pipeline/convert";
import { formatFor } from "@/lib/pipeline/formats";
import { I2vIRSchema, type I2vIR, type IrField } from "@/lib/pipeline/ir";
import { irFromRead, looksLikeFormat, parseSource } from "@/lib/pipeline/read";
import type { Profile } from "@/lib/profile";
import { BLOCK_MESSAGES, type BlockCode } from "@/lib/safety/messages";
import { safetyConfig } from "@/system/config";
import { RequestClassSchema, requestClassJsonSchema, type RequestClass } from "@/system/safety/analysis-schema";
import { decideText, precheck, scanTexts, type SafetyConfig } from "@/system/safety/engine";
import { REQUEST_SYSTEM, requestUser } from "@/system/prompts";
import {
  CONVERT_EXTRAS_SYSTEM,
  ConvertExtrasSchema,
  ConvertReadSchema,
  convertReadJsonSchema,
  convertReadSystem,
  convertReadUser,
  type ConvertRead,
  ConvertShortenSchema,
  convertExtrasJsonSchema,
  convertExtrasUser,
  convertShortenJsonSchema,
  convertShortenSystem,
  convertShortenUser,
} from "@/system/prompts-convert";

const config = safetyConfig as SafetyConfig;
const DEV = process.env.NODE_ENV !== "production" && process.env.SAFETY_DEBUG === "1";

/**
 * 프롬프트 변환 한 건 (total_plan.md 1.3~1.7).
 * 내부 변환: 서버가 저장한 원본 생성의 IR만 쓴다. 클라이언트가 IR을 보내는 경로는 없다.
 * 외부 변환: 원본 형식인지 코드로 확인 → 키워드 + 요청 분류(실사 사진 가정) → LLM이 한 번 읽어 IR로 → 형식이 아니면 거절.
 * 크레딧: 성공 → 확정(무료면 무료 권리 사용) / 차단 → 하루 무료 횟수 뒤 차감 / 오류 → 반환(무료 권리도 되살아남).
 * 예외를 밖으로 던지지 않는다(크레딧은 항상 정산).
 */
export type ConvertJob = {
  requestId: string;
  userId: string;
  /** 테스트 계정: 예약 없음 */
  test?: boolean;
  /** 관리자 계정: 기록을 남기지 않는다 */
  noRecord?: boolean;
  /** internal = 이 서비스의 생성 결과(저장된 IR), external = 사용자가 붙여 넣은 원본 형식 텍스트 */
  kind: "internal" | "external";
  source: { requestId: string | null; profile: Profile; ir?: I2vIR; text?: string };
  target: Profile;
  extras: ConvertExtras;
  dialogueMode?: "on_screen" | "voiceover";
  free: boolean;
  cost: number;
};

export type ConvertSuccess = {
  ok: true;
  requestId: string;
  prompt: string;
  negativePrompt?: string;
  target: string;
  excluded: IrField[];
  emptied: IrField[];
  duration: number;
  durationChanged: boolean;
  notices: "neutralized"[];
  free: boolean;
};

export type ConvertResult =
  | (ConvertSuccess & { balance?: number; abuseNotice?: AbuseNotice | null; debug?: string[] })
  | {
      ok: false;
      requestId: string;
      code: BlockCode;
      message: string;
      balance?: number;
      creditNotice?: "blockFee" | "blockWarn" | null;
      abuseNotice?: AbuseNotice | null;
      debug?: string[];
    };

/** 저장된 원본 생성의 IR (본인 것, 성공한 생성, 변환 기록 제외). 없거나 깨졌으면 null */
export async function loadSourceIR(userId: string, requestId: string) {
  const row = await db.generationLog.findFirst({
    where: { userId, requestId, outcome: "ok", mode: { notIn: OTHER_MODES } },
    select: { requestId: true, profile: true, ir: true, createdAt: true },
  });
  if (!row?.ir) return null;
  const parsed = I2vIRSchema.safeParse(row.ir);
  if (!parsed.success) {
    console.error("[convert] stored IR invalid", { requestId });
    return null;
  }
  return { requestId: row.requestId, profile: row.profile, ir: parsed.data, createdAt: row.createdAt };
}

const hasLatin = (t: string) => /[A-Za-z]/.test(t);
const needsTranslation = (t: string) => !!t.trim() && (/[^\x00-\x7F]/.test(t) || !hasLatin(t));

export async function runConvert(j: ConvertJob): Promise<ConvertResult> {
  const usage: Usage = emptyUsage();
  const stages: Record<string, unknown>[] = [];
  const inference = getInferenceClient();
  const chat = async (req: Omit<ChatRequest, "model">) => {
    const full: ChatRequest = { think: callLimits.thinking, contextTokens: models.numCtx(), ...req, model: models.main() };
    const r = await inference.chat(full).catch((e) => {
      // 시간 초과: 이미 보낸 호출은 요금이 나갈 수 있으므로 추정치를 예산에 더한다
      if (isTimeout(e)) addUsage(usage, unfinishedResult(inference.provider, full));
      throw e;
    });
    addUsage(usage, r);
    stages.push({ stage: "llm", outputTokens: r.usage.outputTokens, ...r.timings });
    return r;
  };
  let sourceIR: I2vIR | null = j.source.ir ?? null;
  let plan = sourceIR ? planConvert(sourceIR, j.target, j.extras) : null;
  // 받을 수 있는 추가 입력: 내부는 원본 IR 기준, 외부는 읽기 전이라 모델 기준(대상에는 있고 원본 모델에는 없는 칸)
  const allowedExtras = () => (plan ? plan.extraInputs : modelExtraInputs(j.source.profile, j.target)) as string[];
  const pickExtras = (x: ConvertExtras): ConvertExtras =>
    Object.fromEntries(
      Object.entries(x)
        .map(([k, v]) => [k, (v ?? "").trim()])
        .filter(([k, v]) => v && allowedExtras().includes(k)),
    );
  let extras: ConvertExtras = pickExtras(j.extras);
  let neutralized = false;
  let abuseCode: BlockCode | undefined;
  let judgment: Record<string, unknown> | null = null;

  const finish = async (r: { ok: true; value: ConvertSuccess; prompt: string; ir: I2vIR } | { ok: false; code: BlockCode }) => {
    let creditNotice: "blockFee" | "blockWarn" | null = null;
    let abuseNotice: AbuseNotice | null = null;
    let charged = 0;
    if (r.ok) {
      const s = await confirmConvert(j.userId, j.requestId);
      charged = s.charged && !j.free ? j.cost : 0;
    } else if (r.code === "SYSTEM_ERROR") {
      await releaseCredits(j.userId, j.requestId, "error");
    } else {
      const s = await settleBlocked(j.userId, j.requestId, r.code);
      creditNotice = s.blockFee ? "blockFee" : s.blockWarn ? "blockWarn" : null;
      charged = s.blockFee && !j.free ? j.cost : 0;
    }
    await writeLog(j, r.ok ? "ok" : r.code === "SYSTEM_ERROR" ? "error" : "block", r.ok ? null : r.code, j.test ? 0 : charged, usage, {
      prompt: r.ok ? r.prompt : undefined,
      ir: r.ok ? r.ir : undefined,
      convert: {
        kind: j.kind,
        free: j.free,
        excluded: plan?.excluded ?? [],
        emptied: r.ok ? r.value.emptied : (plan?.emptied ?? []),
        extras,
        ...(neutralized && { neutralized: true }),
      },
      // 노골적 요청을 순화해 변환한 건 표시 (연속 차단 집계용, lib/abuse.ts)
      judgment: r.ok && abuseCode ? { ...judgment, abuseCode } : judgment,
    });
    const code = r.ok ? abuseCode : r.code;
    if (code && !j.noRecord) {
      abuseNotice = await recordBlock(j.userId, code).catch((e) => {
        console.error("[abuse] record failed", String(e).slice(0, 200));
        return null;
      });
    }
    const balance = j.test ? undefined : (await getBalance(j.userId)).total;
    console.log(`[convert] ${JSON.stringify({ requestId: j.requestId, outcome: r.ok ? "ok" : r.code, target: j.target.profile, source: j.source.profile.profile, free: j.free, stages })}`);
    const debug = DEV ? stages.map((s) => JSON.stringify(s)) : undefined;
    if (r.ok) return { ...r.value, balance, abuseNotice, ...(debug && { debug }) };
    return { ok: false as const, requestId: j.requestId, code: r.code, message: BLOCK_MESSAGES[r.code], balance, creditNotice, abuseNotice, ...(debug && { debug }) };
  };

  /** 외부 변환 읽기. 차단·형식 불일치·오류면 사유 코드 */
  const readExternal = async (): Promise<{ ok: true; ir: I2vIR } | { ok: false; code: BlockCode }> => {
    const text = j.source.text ?? "";
    const format = formatFor(j.source.profile).id;
    const ph = j.source.profile.placeholder;
    if (!looksLikeFormat(format, text, ph)) {
      stages.push({ stage: "format", code: "precheck" });
      return { ok: false, code: "FORMAT_MISMATCH" };
    }
    const parsed = parseSource(format, text, ph);
    const all = [text, ...Object.values(extras).filter((v): v is string => !!v)];
    const scan = scanTexts(all);
    const keywords = Object.fromEntries(Object.entries(scan).filter(([, v]) => v.length));
    const pre = precheck(scan, config.explicit_request);
    if (pre) {
      judgment = { keywords, rule: { action: "block", code: pre } };
      return { ok: false, code: pre };
    }
    if (!(await checkBudget()).ok) return { ok: false, code: "SYSTEM_ERROR" };
    let req: RequestClass | null = null;
    try {
      const r = await chat({
        system: REQUEST_SYSTEM,
        user: requestUser({ request: text, fields: { audio: extras.sound ?? "", music: extras.music ?? "", dialogue: extras.dialogue ?? "" } }),
        schema: requestClassJsonSchema,
        temperature: 0,
        maxTokens: callLimits.maxTokens.request,
        timeoutMs: callLimits.timeoutMs.request,
      });
      req = RequestClassSchema.parse(JSON.parse(r.content));
    } catch (e) {
      stages.push({ stage: "request", error: String(e).slice(0, 200) });
    }
    const dialogue = [parsed.dialogue?.text, extras.dialogue].filter(Boolean).join("\n");
    const d = decideText(req, scan, config, { placeholder: parsed.placeholder, dialogue });
    const { scan: _s, analysis: _a, ...flags } = d.internal;
    void _s;
    void _a;
    judgment = { request: req, keywords, rule: { action: d.action, code: d.code, wouldBe: d.wouldBe, flags } };
    if (d.action === "block") return { ok: false, code: d.code! };
    if (d.action === "neutralize") {
      neutralized = true;
      if (d.explicitNeutralized) abuseCode = "SEXUAL_REQUEST";
    }
    let read: ConvertRead;
    try {
      const r = await chat({
        system: convertReadSystem(format, { neutralize: neutralized, placeholder: ph }),
        user: convertReadUser(parsed.body),
        schema: convertReadJsonSchema,
        temperature: 0,
        maxTokens: callLimits.maxTokens.convert,
        timeoutMs: callLimits.timeoutMs.convert,
      });
      read = ConvertReadSchema.parse(JSON.parse(r.content));
    } catch (e) {
      stages.push({ stage: "read", error: String(e).slice(0, 200) });
      return { ok: false, code: "SYSTEM_ERROR" };
    }
    if (!read.matches_format) {
      stages.push({ stage: "format", code: "model" });
      return { ok: false, code: "FORMAT_MISMATCH" };
    }
    const inputWasSuggestive = !d.explicitNeutralized && (req?.request_level === "suggestive" || scan.suggestive.length > 0);
    const ir = irFromRead(format, parsed, read, {
      placeholder: ph,
      duration: j.target.duration.default,
      inputWasSuggestive,
      neutralized,
    });
    if (!ir) {
      stages.push({ stage: "format", code: "no_actions" });
      return { ok: false, code: "FORMAT_MISMATCH" };
    }
    // 중화했으면 붙여 넣은 원본의 소리·음악·대사도 그대로 옮기지 않는다 (다시 쓸 호출이 없다)
    if (neutralized) return { ok: true, ir: { ...ir, sound: "", music: "", dialogue: null } };
    return { ok: true, ir };
  };

  try {
    // [0] 외부 변환: 형식 확인 → 안전 검사(붙여 넣은 글 + 추가 입력 전부) → 읽기
    if (j.kind === "external") {
      const r = await readExternal();
      if (!r.ok) return await finish({ ok: false, code: r.code });
      sourceIR = r.ir;
      plan = planConvert(sourceIR, j.target, j.extras);
      // 원본에 이미 있는 칸의 추가 입력은 버린다 (붙여 넣은 원본이 우선). 중화했으면 추가 입력도 넣지 않는다
      extras = neutralized ? {} : pickExtras(extras);
    }

    // [1] 추가 입력 칸 검사: 생성기와 같은 키워드 + 요청 분류(텍스트만). 이미지가 없으므로 실사 사진으로 가정
    // (외부 변환은 [0]에서 붙여 넣은 글과 함께 이미 검사했다)
    const texts = j.kind === "internal" ? Object.values(extras).filter((v): v is string => !!v) : [];
    if (texts.length) {
      const scan = scanTexts(texts);
      const pre = precheck(scan, config.explicit_request);
      if (pre) {
        judgment = { keywords: Object.fromEntries(Object.entries(scan).filter(([, v]) => v.length)), rule: { action: "block", code: pre } };
        return await finish({ ok: false, code: pre });
      }
      if (!(await checkBudget()).ok) return await finish({ ok: false, code: "SYSTEM_ERROR" });
      let req: RequestClass | null = null;
      try {
        const r = await chat({
          system: REQUEST_SYSTEM,
          user: requestUser({ request: "", fields: { audio: extras.sound ?? "", music: extras.music ?? "", dialogue: extras.dialogue ?? "" } }),
          schema: requestClassJsonSchema,
          temperature: 0,
          maxTokens: callLimits.maxTokens.request,
          timeoutMs: callLimits.timeoutMs.request,
        });
        req = RequestClassSchema.parse(JSON.parse(r.content));
      } catch (e) {
        stages.push({ stage: "request", error: String(e).slice(0, 200) });
      }
      const d = decideText(req, scan, config, { dialogue: extras.dialogue });
      const { scan: _s, analysis: _a, ...flags } = d.internal;
      void _s;
      void _a;
      judgment = {
        request: req,
        keywords: Object.fromEntries(Object.entries(scan).filter(([, v]) => v.length)),
        rule: { action: d.action, code: d.code, wouldBe: d.wouldBe, flags },
      };
      if (d.action === "block") return await finish({ ok: false, code: d.code! });
      if (d.action === "neutralize") {
        // 소리·음악 칸은 다시 쓸 모델 호출이 없으므로 중화 = 추가 입력을 넣지 않는다 (대사는 엔진이 이미 차단)
        neutralized = true;
        extras = {};
        if (d.explicitNeutralized) abuseCode = "SEXUAL_REQUEST";
      }
    }

    // [2] 소리·음악이 영어가 아니면 영어로 (대사는 원문 그대로)
    if (needsTranslation(extras.sound ?? "") || needsTranslation(extras.music ?? "")) {
      if (!(await checkBudget()).ok) return await finish({ ok: false, code: "SYSTEM_ERROR" });
      try {
        const r = await chat({
          system: CONVERT_EXTRAS_SYSTEM,
          user: convertExtrasUser({ sound: extras.sound ?? "", music: extras.music ?? "" }),
          schema: convertExtrasJsonSchema,
          temperature: 0,
          maxTokens: callLimits.maxTokens.convert,
          timeoutMs: callLimits.timeoutMs.convert,
        });
        const t = ConvertExtrasSchema.parse(JSON.parse(r.content));
        extras = { ...extras, ...(extras.sound && { sound: t.soundscape }), ...(extras.music && { music: t.background_music }) };
      } catch (e) {
        stages.push({ stage: "extras", error: String(e).slice(0, 200) });
        return await finish({ ok: false, code: "SYSTEM_ERROR" });
      }
    }

    // [3] 대상 형식으로 조립 + 대상 출력 검사
    let ir = prepareIR(sourceIR!, j.target, extras, { dialogueMode: j.dialogueMode });
    let built = assembleFromIR(ir, j.target, { neutralized });
    // 길이 제한이 있는 대상(Wan 100단어): 조명·스타일·고정 문장은 조립기가 먼저 줄인다. 그래도 길면 동작만 한 번 줄인다
    if (built.violations.includes("TOO_LONG") && j.target.max_words) {
      if (!(await checkBudget()).ok) return await finish({ ok: false, code: "SYSTEM_ERROR" });
      try {
        const words = (t: string) => t.split(/\s+/).filter(Boolean).length;
        const fixedWords = Math.max(0, words(built.out.prompt) - words(ir.actions.map((a) => a.text).join(" ")));
        const budget = Math.max(25, j.target.max_words - fixedWords - 5);
        const r = await chat({
          system: convertShortenSystem(budget),
          user: convertShortenUser(ir.actions.map((a) => a.text)),
          schema: convertShortenJsonSchema,
          temperature: 0,
          maxTokens: callLimits.maxTokens.convert,
          timeoutMs: callLimits.timeoutMs.convert,
        });
        const s = ConvertShortenSchema.parse(JSON.parse(r.content));
        const n = s.actions.length;
        const key = ir.ctx.keyMode === "placeholder" ? n - 1 : Math.min(ir.keyAction, n - 1);
        ir = { ...ir, actions: s.actions.map((text) => ({ text })), keyAction: key };
        built = assembleFromIR(ir, j.target, { neutralized });
      } catch (e) {
        stages.push({ stage: "shorten", error: String(e).slice(0, 200) });
        return await finish({ ok: false, code: "SYSTEM_ERROR" });
      }
    }
    if (built.violations.length) {
      stages.push({ stage: "output_check", violations: built.violations });
      // 수위 위반은 정책 차단, 길이·구조 위반은 변환기 문제라 반환
      return await finish({ ok: false, code: isSafetyViolation(built.violations) ? "OUTPUT_FILTER" : "SYSTEM_ERROR" });
    }
    const final = planConvert(sourceIR!, j.target, extras);
    return await finish({
      ok: true,
      prompt: joinPrompt(built.out.prompt, built.out.negativePrompt),
      ir,
      value: {
        ok: true,
        requestId: j.requestId,
        prompt: built.out.prompt,
        ...(built.out.negativePrompt && { negativePrompt: built.out.negativePrompt }),
        target: j.target.profile,
        excluded: final.excluded,
        emptied: final.emptied,
        duration: final.duration,
        durationChanged: final.durationChanged,
        notices: neutralized ? ["neutralized"] : [],
        free: j.free,
      },
    });
  } catch (e) {
    console.error("[convert] unexpected", String(e).slice(0, 300));
    await releaseCredits(j.userId, j.requestId, "error").catch(() => {});
    return { ok: false, requestId: j.requestId, code: "SYSTEM_ERROR", message: BLOCK_MESSAGES.SYSTEM_ERROR };
  } finally {
    await recordUsage(usage).catch((e) => console.error("[budget] record failed", String(e).slice(0, 200)));
    await releaseSlot(j.userId, j.requestId).catch(() => {});
  }
}

async function writeLog(
  j: ConvertJob,
  outcome: "ok" | "block" | "error",
  blockCode: string | null,
  creditCost: number,
  usage: Usage,
  x: { prompt?: string; ir?: I2vIR; convert: Record<string, unknown>; judgment: Record<string, unknown> | null },
) {
  if (j.noRecord) return;
  // 외부 변환은 붙여 넣은 원본 전체, 내부 변환은 추가 입력만 (개인정보처리방침: 입력한 텍스트를 기록)
  const requestText = [
    j.source.text ?? "",
    ...Object.entries(x.convert.extras as Record<string, string>).map(([k, v]) => `${k}: ${v}`),
  ]
    .filter(Boolean)
    .join("\n");
  await db.generationLog
    .create({
      data: {
        requestId: j.requestId,
        userId: j.userId,
        mode: "convert",
        profile: j.target.profile,
        sourceProfile: j.source.profile.profile,
        sourceRequestId: j.source.requestId,
        requestText,
        outcome,
        blockCode,
        creditCost,
        prompt: x.prompt ?? null,
        input: { kind: j.kind, source: j.source.requestId, target: j.target.profile, extras: x.convert.extras } as Prisma.InputJsonValue,
        ...(x.ir && { ir: x.ir as unknown as Prisma.InputJsonValue }),
        convert: x.convert as Prisma.InputJsonValue,
        model: usage.model,
        aiCalls: usage.calls,
        inputTokens: usage.inputTokens,
        outputTokens: usage.outputTokens,
        costMicroUsd: usage.costMicroUsd,
        ...(x.judgment?.request ? {
          requestLevel: (x.judgment.request as RequestClass).request_level,
          thirdPartyClaim: (x.judgment.request as RequestClass).third_party_claim,
        } : {}),
        ...(x.judgment && { judgment: x.judgment as Prisma.InputJsonValue }),
      },
    })
    .catch((e) => console.error("[convert] log write failed", String(e).slice(0, 200)));
}

export const CONVERT_COST = () => CREDIT_CONFIG.cost.convert;
