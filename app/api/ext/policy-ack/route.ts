import { getBearerUser } from "@/lib/auth";
import { db } from "@/lib/db";
import { extPreflight, extRoute } from "@/lib/ext-route";

/** 익스텐션: 첫 생성 전 이용약관·허용 정책 확인 기록 (웹 /api/policy-ack 과 같은 값) */
export async function POST(request: Request) {
  return extRoute(request, async () => {
    const user = await getBearerUser(request);
    if (!user) return Response.json({ ok: false, code: "LOGIN_REQUIRED" }, { status: 401 });
    const body = (await request.json().catch(() => null)) as { confirm?: boolean } | null;
    if (body?.confirm !== true) return Response.json({ ok: false, code: "INVALID_INPUT" }, { status: 400 });
    await db.user.update({
      where: { id: user.id },
      data: { policyAckVersion: process.env.TERMS_VERSION!, policyAckAt: new Date() },
    });
    return Response.json({ ok: true });
  });
}

export const OPTIONS = extPreflight;
