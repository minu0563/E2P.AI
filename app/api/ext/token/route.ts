import { exchangeAuthCode, extensionOrigin } from "@/lib/ext-auth";
import { extPreflight, extRoute } from "@/lib/ext-route";
import { clientIp, hit } from "@/lib/limits";

/** 익스텐션: 연결 코드 + PKCE verifier → 토큰 */
export async function POST(request: Request) {
  return extRoute(request, async () => {
    if (!(await hit(`ext-token:${clientIp(request)}`, 20, 60))) return Response.json({ ok: false, code: "RATE_LIMITED" }, { status: 429 });
    const origin = extensionOrigin(request);
    if (!origin) return Response.json({ ok: false, code: "FORBIDDEN" }, { status: 403 });
    const extId = origin.slice("chrome-extension://".length);
    const body = (await request.json().catch(() => null)) as { code?: unknown; verifier?: unknown } | null;
    const issued = await exchangeAuthCode(body?.code, body?.verifier, extId);
    if (!issued) return Response.json({ ok: false, code: "INVALID_CODE" }, { status: 400 });
    return Response.json({ ok: true, token: issued.token, expiresAt: issued.expiresAt.toISOString() });
  });
}

export const OPTIONS = extPreflight;
