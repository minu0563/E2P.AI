import * as z from "zod";
import { CREDIT_CONFIG, buyFitEdits, grantDailyCredits } from "@/lib/credits";
import { db } from "@/lib/db";
import { bad, fail, gateAi, noStore } from "@/lib/fit/request";

const Body = z.object({ id: z.string().uuid(), purchaseId: z.string().uuid() }).strict();

/** 수정 요청 추가 구매. purchaseId는 화면이 만든 한 번짜리 값 (다시 눌러도·다시 보내도 한 번만 차감) */
export async function POST(request: Request) {
  const g = await gateAi(request);
  if (g.error) return g.error;
  const parsed = Body.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return bad("입력을 확인해 주세요.");
  const { id, purchaseId } = parsed.data;
  if (g.test) {
    const r = await db.fitSession.updateManyAndReturn({ where: { id, userId: g.user.id }, data: { editsAllowed: { increment: CREDIT_CONFIG.fit.edits_extra } }, select: { editsAllowed: true } });
    return r.length ? Response.json({ ok: true, editsAllowed: r[0].editsAllowed }, { headers: noStore }) : bad("작업을 찾을 수 없습니다.", 404);
  }
  await grantDailyCredits(g.user.id);
  const r = await buyFitEdits(g.user.id, id, purchaseId);
  if (r.ok) return Response.json(r, { headers: noStore });
  return r.reason === "NOT_FOUND" ? bad("작업을 찾을 수 없습니다.", 404) : fail(r.reason, 402);
}
