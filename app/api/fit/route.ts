import { randomUUID } from "node:crypto";
import * as z from "zod";
import appConfig from "@/config/app.json";
import { CREDIT_CONFIG, grantDailyCredits, reserveCredits } from "@/lib/credits";
import { db } from "@/lib/db";
import { splitTail } from "@/lib/fit/changes";
import { bad, capacity, fail, gate, gateAi, noStore, readImage } from "@/lib/fit/request";
import { runFit, saveApplied, toView } from "@/lib/fit/run";
import { claimSlot, hit, releaseSlot } from "@/lib/limits";
import { formatFor } from "@/lib/pipeline/formats";
import { looksLikeFormat } from "@/lib/pipeline/read";
import { getProfile } from "@/lib/profile";
import { forbidden, isSameOrigin } from "@/lib/security";
import { runAfterResponse } from "@/platform/image-store";
import { isAdminEmail } from "@/system/admin/guard";

/** 내 작업: ?id= 이면 한 건, 없으면 최근 30건. 다시 여는 것은 무료 (AI를 부르지 않는다) */
export async function GET(request: Request) {
  const g = await gate(request);
  if (g.error) return g.error;
  const id = new URL(request.url).searchParams.get("id");
  const rows = await db.fitSession.findMany({ where: { userId: g.user.id, ...(id && { id }) }, orderBy: { createdAt: "desc" }, take: id ? 1 : 30 });
  if (id) {
    if (!rows.length) return Response.json({ ok: false, code: "NOT_FOUND" }, { status: 404, headers: noStore });
    return Response.json({ ok: true, session: toView(rows[0]) }, { headers: noStore });
  }
  const items = rows.map((r) => ({ id: r.id, createdAt: r.createdAt.toISOString(), profile: r.profile, status: r.status, text: r.source.slice(0, 160), applied: r.applied.length }));
  return Response.json({ ok: true, items }, { headers: noStore });
}

/**
 * 맞추기 1회: 사진 + 붙여 넣은 프롬프트. 진행 단계와 결과를 NDJSON으로 보낸다 (생성과 같은 방식).
 * 형식이 아닌 글은 크레딧을 예약하기 전에 코드로 거절한다 (AI를 부르지 않으므로 차감·차단 집계 없음).
 */
export async function POST(request: Request) {
  const g = await gateAi(request);
  if (g.error) return g.error;
  const { user, test } = g;

  let form: FormData;
  try {
    form = await request.formData();
  } catch {
    return bad("요청 형식이 올바르지 않습니다.");
  }
  const profile = getProfile(String(form.get("profile") ?? ""));
  if (!profile) return bad("지원하지 않는 대상 모델입니다.");
  // 폼 전송은 줄바꿈을 CRLF로 바꾼다 → 화면과 서버의 글자 위치가 같게 LF로 맞춘다
  const text = String(form.get("text") ?? "").replace(/\r\n?/g, "\n").trim();
  if (!text) return bad("프롬프트를 붙여 넣어 주세요.");
  if (text.length > appConfig.limits.max_fit_chars) return bad(`프롬프트는 ${appConfig.limits.max_fit_chars}자 이하로 넣어 주세요.`);
  if (!looksLikeFormat(formatFor(profile).id, splitTail(text).body, profile.placeholder)) return fail("FORMAT_MISMATCH", 422);
  const image = await readImage(form.get("image"));
  if (image instanceof Response) return image;
  if (!image) return bad("이미지를 올려 주세요.");

  const full = await capacity();
  if (full) return full;
  const requestId = randomUUID();
  if (!test && !(await claimSlot(user.id, requestId))) return fail("BUSY", 429);
  if (!test) {
    await grantDailyCredits(user.id);
    const r = await reserveCredits(user.id, requestId, CREDIT_CONFIG.cost.fit);
    if (!r.ok) {
      await releaseSlot(user.id, requestId);
      return fail(r.reason, 402);
    }
  }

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
      const job = runFit(
        { requestId, userId: user.id, test, noRecord: isAdminEmail(user.email), profile, text, image },
        { onStage: (stage) => send({ type: "stage", stage }), isCancelled: () => aborted, signal: cancel.signal },
      );
      runAfterResponse(job); // 연결이 끊겨도 정산·자리 반환까지 끝나게
      send({ type: "result", result: await job });
      try {
        controller.close();
      } catch {
        /* 이미 닫힘 */
      }
    },
    cancel() {
      abort();
    },
  });
  return new Response(stream, { headers: { ...noStore, "Content-Type": "application/x-ndjson; charset=utf-8", "X-Accel-Buffering": "no" } });
}

const PatchBody = z.object({ id: z.string().uuid(), applied: z.array(z.string().max(12)).max(200) }).strict();

/** 적용·되돌리기 저장. 항목 ID만 받는다 (AI를 부르지 않으므로 횟수 제한 없음) */
export async function PATCH(request: Request) {
  if (!isSameOrigin(request)) return forbidden();
  const g = await gate(request);
  if (g.error) return g.error;
  if (!g.test && !(await hit(`fit-save:${g.user.id}`, 120, 60))) return fail("RATE_LIMITED", 429);
  const parsed = PatchBody.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return bad("입력을 확인해 주세요.");
  const r = await saveApplied(g.user.id, parsed.data.id, parsed.data.applied);
  if (!r) return Response.json({ ok: false, code: "NOT_FOUND" }, { status: 404, headers: noStore });
  return Response.json({ ok: true, ...r }, { headers: noStore });
}
