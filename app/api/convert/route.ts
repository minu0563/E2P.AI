import { randomUUID } from "node:crypto";
import * as z from "zod";
import { isRestricted } from "@/lib/abuse";
import { checkBudget } from "@/lib/ai-budget";
import { getCurrentUser, hasCurrentConsent, hasSessionCookie } from "@/lib/auth";
import { loadSourceIR, runConvert, CONVERT_COST } from "@/lib/convert";
import { freeConvertAvailable, grantDailyCredits, reserveConvert } from "@/lib/credits";
import { GENERATION_CONFIG, RATE_CONFIG, activeCount, claimSlot, clientIp, hit, releaseSlot } from "@/lib/limits";
import { ConvertBody } from "@/lib/convert-body";
import { canConvert, modelExtraInputs, planConvert } from "@/lib/pipeline/convert";
import type { I2vIR } from "@/lib/pipeline/ir";
import { PROFILES, getProfile } from "@/lib/profile";
import { BLOCK_MESSAGES, type BlockCode } from "@/lib/safety/messages";
import { forbidden, isSameOrigin } from "@/lib/security";
import { isTestAccount } from "@/lib/test-accounts";
import { isAdminEmail } from "@/system/admin/guard";

const noStore = { "Cache-Control": "private, no-store" };

const fail = (code: BlockCode, status: number) => Response.json({ ok: false, code, message: BLOCK_MESSAGES[code] }, { status, headers: noStore });
const bad = (message: string, status = 400) => Response.json({ ok: false, code: "INVALID_INPUT", message }, { status, headers: noStore });

/** 사용자·요청 공통 확인 (생성과 같은 순서) */
async function gate(request: Request) {
  if (!(await hasSessionCookie())) return { error: fail("LOGIN_REQUIRED", 401) };
  const user = await getCurrentUser();
  if (!user) return { error: fail("LOGIN_REQUIRED", 401) };
  if (!(await hasCurrentConsent(user.id))) return { error: fail("LOGIN_REQUIRED", 401) };
  const test = isTestAccount(user.email);
  if (!test && !(await hit(`ip:${clientIp(request)}`, RATE_CONFIG.ip_per_minute, 60))) return { error: fail("RATE_LIMITED", 429) };
  return { user, test };
}

/**
 * 변환 준비 정보: GET /api/convert?source=<요청 ID> (내부) 또는 ?model=<원본 프로필> (외부 붙여넣기)
 * 원본 모델, 고를 수 있는 대상(같은 모드의 다른 모델), 대상별 제외·비움 항목·추가 입력 칸, 무료 여부.
 * 변환은 하지 않는다(새로고침해도 크레딧이 나가지 않는다).
 */
export async function GET(request: Request) {
  const q = new URL(request.url).searchParams;
  // 외부 붙여넣기: 원본 모델 기준 대상·추가 입력 칸 (내용을 읽기 전이라 모델 기준, 항상 유료). 개인 정보가 없어 로그인 없이도 보여 준다
  const model = q.get("model");
  if (model) {
    const sp = getProfile(model);
    if (!sp) return bad("지원하지 않는 원본 모델입니다.");
    const targets = Object.values(PROFILES)
      .filter((p) => canConvert(sp, p))
      .map((p) => ({ profile: p.profile, excluded: [], emptied: [], extraInputs: modelExtraInputs(sp, p), duration: p.duration.default, durationChanged: false }));
    return Response.json({ ok: true, targets, free: false, cost: CONVERT_COST() }, { headers: noStore });
  }
  const g = await gate(request);
  if ("error" in g) return g.error;
  const id = q.get("source") ?? "";
  if (!z.string().uuid().safeParse(id).success) return bad("요청 ID가 올바르지 않습니다.");
  const src = await loadSourceIR(g.user.id, id);
  const sourceProfile = src && getProfile(src.profile);
  if (!src || !sourceProfile) return Response.json({ ok: false, code: "NOT_FOUND" }, { status: 404, headers: noStore });
  const free = !g.test && (await freeConvertAvailable(g.user.id, id));
  const targets = Object.values(PROFILES)
    .filter((p) => canConvert(sourceProfile, p))
    .map((p) => {
      const plan = planConvert(src.ir, p);
      return { profile: p.profile, excluded: plan.excluded, emptied: plan.emptied, extraInputs: plan.extraInputs, duration: plan.duration, durationChanged: plan.durationChanged };
    });
  return Response.json(
    { ok: true, source: { requestId: src.requestId, profile: sourceProfile.profile, createdAt: src.createdAt.toISOString(), keyMode: src.ir.ctx.keyMode }, targets, free, cost: g.test ? 0 : CONVERT_COST() },
    { headers: noStore },
  );
}

export async function POST(request: Request) {
  if (!isSameOrigin(request)) return forbidden();
  const g = await gate(request);
  if ("error" in g) return g.error;
  const { user, test } = g;
  if (isRestricted(user)) return fail("RESTRICTED", 429);
  if (user.policyAckVersion !== process.env.TERMS_VERSION) return fail("POLICY_ACK_REQUIRED", 428);
  if (!test && !(await hit(`user:${user.id}`, RATE_CONFIG.user_per_minute, 60))) return fail("RATE_LIMITED", 429);

  // 붙여 넣는 프롬프트(최대 2000자, 한글이면 글자당 3바이트) + 추가 입력 여유
  if (Number(request.headers.get("content-length")) > 32 * 1024) return bad("요청이 너무 큽니다.", 413);
  let body: z.infer<typeof ConvertBody>;
  try {
    const parsed = ConvertBody.safeParse(await request.json());
    if (!parsed.success) return bad("입력을 확인해 주세요.");
    body = parsed.data;
  } catch {
    return bad("요청 형식이 올바르지 않습니다.");
  }

  const target = getProfile(body.target);
  if (!target) return bad("지원하지 않는 대상 모델입니다.");

  type Src = { requestId: string | null; profile: NonNullable<ReturnType<typeof getProfile>>; ir?: I2vIR; text?: string };
  let source: Src;
  if (body.source.kind === "internal") {
    const src = await loadSourceIR(user.id, body.source.requestId);
    const sourceProfile = src && getProfile(src.profile);
    if (!src || !sourceProfile) return Response.json({ ok: false, code: "NOT_FOUND", message: "원본 생성 기록을 찾을 수 없습니다." }, { status: 404, headers: noStore });
    source = { requestId: src.requestId, profile: sourceProfile, ir: src.ir };
  } else {
    const sourceProfile = getProfile(body.source.profile);
    if (!sourceProfile) return bad("지원하지 않는 원본 모델입니다.");
    source = { requestId: null, profile: sourceProfile, text: body.source.text };
  }
  if (!canConvert(source.profile, target)) return bad("같은 종류의 다른 모델로만 변환할 수 있습니다.");

  // 추가 입력은 대상에는 있고 원본에는 없는 칸만 (다른 칸은 받지 않는다). 외부는 모델 기준으로 먼저 보고, 읽은 뒤 다시 거른다
  const allowed = (source.ir ? planConvert(source.ir, target).extraInputs : modelExtraInputs(source.profile, target)) as string[];
  for (const [k, v] of Object.entries(body.extras)) {
    if (v?.trim() && !allowed.includes(k)) return bad("이 변환에서 입력할 수 없는 항목입니다.");
  }

  // 킬 스위치·AI 예산 (추가 입력이 없으면 AI를 부르지 않지만, 생성을 멈춘 동안에는 변환도 멈춘다)
  const budget = await checkBudget();
  if (!budget.ok) return fail("PAUSED", 503);
  if ((await activeCount()) >= GENERATION_CONFIG.max_active_total) return fail("QUEUE_FULL", 503);

  const requestId = randomUUID();
  if (!test && !(await claimSlot(user.id, requestId))) return fail("BUSY", 429);

  let free = false;
  const cost = CONVERT_COST();
  if (!test) {
    await grantDailyCredits(user.id);
    // 외부 변환은 무료 권리 없이 항상 1크레딧
    const r = await reserveConvert(user.id, requestId, source.requestId, cost);
    if (!r.ok) {
      await releaseSlot(user.id, requestId);
      return fail(r.reason, 402);
    }
    free = r.free;
  }

  const result = await runConvert({
    requestId,
    userId: user.id,
    test,
    noRecord: isAdminEmail(user.email),
    kind: body.source.kind,
    source,
    target,
    extras: body.extras,
    dialogueMode: body.dialogueMode,
    free,
    cost: test ? 0 : cost,
  });
  return Response.json({ result }, { headers: noStore });
}
