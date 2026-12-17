import { getBearerUser } from "@/lib/auth";
import { getBalance, grantDailyCredits } from "@/lib/credits";
import { extPreflight, extRoute } from "@/lib/ext-route";

/** 익스텐션: 연결된 계정·남은 크레딧 (웹 내 계정 화면처럼 오늘 무료 크레딧을 먼저 지급) */
export async function GET(request: Request) {
  return extRoute(request, async () => {
    const user = await getBearerUser(request);
    if (!user) return Response.json({ ok: false, code: "LOGIN_REQUIRED" }, { status: 401 });
    await grantDailyCredits(user.id);
    const balance = await getBalance(user.id);
    return Response.json({
      ok: true,
      email: user.email,
      credits: balance.total,
      policyAck: user.policyAckVersion === process.env.TERMS_VERSION,
    });
  });
}

export const OPTIONS = extPreflight;
