import { getCurrentUser, hasCurrentConsent } from "@/lib/auth";
import { createAuthCode, extRedirectBase, isAllowedExtension, isChallenge, isState } from "@/lib/ext-auth";
import { forbidden, isSameOrigin } from "@/lib/security";

/**
 * 익스텐션 연결 승인 (웹 연결 화면 /ext/connect 의 [연결] 버튼). 웹 쿠키 로그인 + 같은 사이트 요청만.
 * 일회용 코드를 만들어 익스텐션으로 돌아갈 주소를 돌려준다 (화면이 그 주소로 이동 → 크롬이 가로챔).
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
  const url = new URL(extRedirectBase(body.ext));
  url.searchParams.set("code", code);
  url.searchParams.set("state", body.state);
  return Response.json({ ok: true, redirect: url.toString() }, { headers: { "Cache-Control": "no-store" } });
}
