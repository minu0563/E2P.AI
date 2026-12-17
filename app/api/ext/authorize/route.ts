import { getCurrentUser, hasCurrentConsent } from "@/lib/auth";
import { createAuthCode, isAllowedExtension, isChallenge, isState } from "@/lib/ext-auth";
import { forbidden, isSameOrigin } from "@/lib/security";

/**
 * 익스텐션 연결 승인 (웹 연결 화면 /ext/connect 의 [연결] 버튼). 웹 쿠키 로그인 + 같은 사이트 요청만.
 * 일회용 코드를 돌려준다 → 화면이 같은 탭의 익스텐션 content script에 넘기고, 익스텐션이 PKCE verifier와 함께 토큰으로 바꾼다.
 * (코드가 새어도 verifier 없이는 쓸 수 없다. 2분, 한 번만)
 */
export async function POST(request: Request) {
  if (!isSameOrigin(request)) return forbidden();
  const user = await getCurrentUser();
  if (!user || !(await hasCurrentConsent(user.id))) return Response.json({ ok: false, code: "LOGIN_REQUIRED" }, { status: 401 });
  const body = (await request.json().catch(() => null)) as { ext?: string; challenge?: string; state?: string } | null;
  if (!isAllowedExtension(body?.ext) || !isChallenge(body?.challenge) || !isState(body?.state)) {
    return Response.json({ ok: false, code: "INVALID_INPUT" }, { status: 400 });
  }
  const code = await createAuthCode(user.id, body.ext, body.challenge);
  return Response.json({ ok: true, code }, { headers: { "Cache-Control": "no-store" } });
}
