import { getCurrentUser } from "@/lib/auth";
import { db } from "@/lib/db";
import { FeedbackBody } from "@/lib/feedback";
import { hit } from "@/lib/limits";
import { forbidden, isSameOrigin } from "@/lib/security";

/**
 * 결과 피드백 (이미지 원본 없음).
 * - copy: 복사했다는 표시만 (로그)
 * - rate: 결과가 나오면 뜨는 평가 카드 — 평가(good·ok·bad) + 이유 + 평가 문장. 생성 한 건에 하나, 다시 보내면 덮어쓴다
 */
export async function POST(request: Request) {
  if (!isSameOrigin(request)) return forbidden();
  const user = await getCurrentUser();
  if (!user) return Response.json({ ok: false }, { status: 401 });
  if (!(await hit(`feedback:${user.id}`, 30, 60))) return Response.json({ ok: false }, { status: 429 });
  const parsed = FeedbackBody.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return Response.json({ ok: false }, { status: 400 });
  const body = parsed.data;
  // 본인 생성 건에만 (남의 요청 ID로 피드백 통계를 오염시키지 못하게). 기록이 없는 관리자 생성 건도 여기서 걸러진다
  const own = await db.generationLog.findUnique({ where: { requestId: body.requestId }, select: { userId: true, outcome: true } });
  if (own?.userId !== user.id) return Response.json({ ok: false }, { status: 404 });
  if (body.kind === "copy") {
    console.log(`[feedback] ${JSON.stringify({ kind: "copy", requestId: body.requestId, userId: user.id })}`);
    return Response.json({ ok: true });
  }
  if (own.outcome !== "ok") return Response.json({ ok: false }, { status: 400 });
  const data = { rating: body.rating, tags: body.tags, comment: body.comment || null };
  await db.feedback.upsert({
    where: { requestId: body.requestId },
    create: { requestId: body.requestId, userId: user.id, ...data },
    update: data,
  });
  return Response.json({ ok: true });
}
