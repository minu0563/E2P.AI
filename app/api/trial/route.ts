import { randomUUID } from "node:crypto";
import { cookies } from "next/headers";
import appConfig from "@/config/app.json";
import { checkBudget, generationDisabled } from "@/lib/ai-budget";
import { parseCameraPreset } from "@/lib/camera";
import { runGeneration } from "@/lib/generate";
import {
  BodyTooLargeError,
  GUEST,
  GUEST_COOKIE,
  GUEST_USER_ID,
  claimGuestSlot,
  guestKeys,
  guestLeft,
  guestSlotKey,
  guestTrialEnabled,
  readFormCapped,
  refundGuestQuota,
  takeGuestQuota,
  visitorId,
} from "@/lib/guest";
import type { HistoryInput } from "@/lib/history";
import { ImageError, validateImage } from "@/lib/image";
import { clientIp, releaseSlot } from "@/lib/limits";
import type { Fields } from "@/lib/pipeline/assemble";
import { FIELD_KEYS, getProfile } from "@/lib/profile";
import { BLOCK_MESSAGES, type BlockCode } from "@/lib/safety/messages";
import { forbidden, isSameOrigin } from "@/lib/security";
import { verifyTurnstile } from "@/lib/turnstile";
import { runAfterResponse } from "@/platform/image-store";

const { limits } = appConfig;
const noStore = { "Cache-Control": "private, no-store" };

const fail = (code: BlockCode, status: number, message = BLOCK_MESSAGES[code]) =>
  Response.json({ ok: false, code, message }, { status, headers: noStore });

/** 오늘 남은 선착순 횟수 (메인 표시용) */
export async function GET() {
  if (!guestTrialEnabled() || generationDisabled()) return Response.json({ open: false, left: 0 }, { headers: noStore });
  try {
    const left = await guestLeft();
    return Response.json({ open: left > 0, left }, { headers: noStore });
  } catch (e) {
    console.error("[trial] status failed", String(e).slice(0, 200));
    return Response.json({ open: false, left: 0 }, { headers: noStore });
  }
}

/**
 * 로그인 없는 체험 생성: 자연어 요청 + 이미지 한 장만. 안전 검사·AI 예산·기록·이미지 보관은 회원 생성과 같은 코드(runGeneration)를 쓴다.
 * 싼 검사부터 차례로 거른다: (앞단 속도 제한 platform/edge-guard.mjs) → 출처 → 봇 확인 → 남은 횟수 → 본문 크기·형식
 * → 예산 → 동시 상한 → 횟수 차감 → AI. DB를 쓰는 단계는 봇 확인 뒤에만, 본문은 남은 횟수가 있을 때만 읽는다.
 */
export async function POST(request: Request) {
  if (!isSameOrigin(request)) return forbidden();
  if (!guestTrialEnabled() || generationDisabled()) return fail("PAUSED", 503);

  const ip = clientIp(request);
  const bot = await verifyTurnstile(request.headers.get("x-turnstile-token"), ip, "trial");
  // 봇 확인이 설정되지 않은 채로는 운영에서 열지 않는다 (로컬 개발만 건너뜀)
  if (bot === "failed" || (bot === "skipped" && process.env.NODE_ENV === "production")) return fail("GUEST_BOT", 403);

  try {
    return await handle(request, ip);
  } catch (e) {
    console.error("[trial] failed", String(e).slice(0, 200));
    return fail("SYSTEM_ERROR", 503);
  }
}

async function handle(request: Request, ip: string): Promise<Response> {
  if ((await guestLeft()) <= 0) return fail("GUEST_TOTAL", 429);

  let form: FormData;
  try {
    form = await readFormCapped(request, limits.max_upload_bytes + 64 * 1024, GUEST.body_timeout_ms);
  } catch (e) {
    return e instanceof BodyTooLargeError ? fail("INVALID_INPUT", 413, "이미지 파일이 너무 큽니다.") : fail("INVALID_INPUT", 400);
  }
  // 약관·이미지 보관 동의 (화면에서 체크해야 보낼 수 있다. 버전은 기록에 남긴다)
  if (form.get("consent") !== "1") return fail("POLICY_ACK_REQUIRED", 428);

  const profile = getProfile(String(form.get("profile") ?? ""));
  if (!profile) return fail("INVALID_INPUT", 400);
  const text = String(form.get("request") ?? "").trim();
  if (!text || text.length > limits.max_request_chars) return fail("INVALID_INPUT", 400);
  const file = form.get("image");
  if (!(file instanceof File) || file.size === 0) return fail("INVALID_INPUT", 400);
  let image: Awaited<ReturnType<typeof validateImage>>;
  try {
    image = await validateImage(new Uint8Array(await file.arrayBuffer()), limits.max_image_side, limits.max_upload_bytes);
  } catch (e) {
    return fail("INVALID_INPUT", 400, e instanceof ImageError ? e.message : undefined);
  }

  const budget = await checkBudget();
  if (!budget.ok) {
    console.warn(`[budget] trial refused: ${budget.reason}`);
    return fail("PAUSED", 503);
  }

  const now = new Date(); // 자정을 넘겨도 뺀 날짜의 횟수를 돌려주도록 한 시각을 쓴다
  const visitor = visitorId((await cookies()).get(GUEST_COOKIE)?.value);
  const keys = guestKeys(ip, visitor.id, now);
  const requestId = randomUUID();
  const slot = await claimGuestSlot(keys, requestId);
  if (slot !== "ok") return fail(slot, slot === "BUSY" ? 429 : 503);

  let left: number;
  try {
    const quota = await takeGuestQuota(keys, now);
    if (!quota.ok) {
      await releaseSlot(guestSlotKey(keys), requestId);
      return fail(quota.code, 429);
    }
    left = quota.left;
  } catch (e) {
    await releaseSlot(guestSlotKey(keys), requestId).catch(() => {});
    throw e;
  }

  const fields = Object.fromEntries(FIELD_KEYS.map((k) => [k, ""])) as Fields;
  const input = {
    inputMode: "natural" as const,
    request: text,
    fields,
    placeholder: false,
    duration: profile.duration.default,
    aspectRatio: "",
    pace: "normal" as const,
    camera: parseCameraPreset(null, null, null),
    gaze: "auto" as const,
    dialogueMode: "on_screen" as const,
  };
  const savedInput: HistoryInput = { ...input, fields: {}, profile: profile.profile, frames: "single", guestConsent: process.env.TERMS_VERSION };

  let aborted = false;
  const cancel = new AbortController();
  const abort = () => {
    aborted = true;
    cancel.abort();
  };
  request.signal.addEventListener("abort", abort);
  const encoder = new TextEncoder();
  const stream = new ReadableStream<Uint8Array>({
    async start(controller) {
      const send = (msg: object) => {
        if (aborted) return;
        try {
          controller.enqueue(encoder.encode(JSON.stringify(msg) + "\n"));
        } catch {
          abort();
        }
      };
      const job = (async () => {
        const r = await runGeneration(
          { requestId, userId: GUEST_USER_ID, guest: { key: keys.ip, slotKey: guestSlotKey(keys) }, profile, input, image, savedInput },
          { onStage: (stage) => send({ type: "stage", stage }), isCancelled: () => aborted, signal: cancel.signal },
        );
        if (!r.ok && r.code === "SYSTEM_ERROR") {
          await refundGuestQuota(keys, now).catch((e) => console.error("[trial] refund failed", String(e).slice(0, 200)));
        }
        return r;
      })();
      // 연결이 끊겨도 자리 반환·횟수 정산까지 끝나게 한다
      runAfterResponse(job);
      send({ type: "result", result: await job, left });
      try {
        controller.close();
      } catch {
        /* 이미 닫힘 */
      }
    },
    cancel: abort,
  });

  const headers = new Headers({ ...noStore, "Content-Type": "application/x-ndjson; charset=utf-8", "X-Accel-Buffering": "no" });
  if (visitor.isNew) {
    const secure = process.env.NODE_ENV === "production" ? "; Secure" : "";
    headers.append("Set-Cookie", `${GUEST_COOKIE}=${visitor.id}; Path=/; Max-Age=86400; HttpOnly; SameSite=Lax${secure}`);
  }
  return new Response(stream, { headers });
}
