import { getCurrentUser, hasSessionCookie } from "@/lib/auth";
import { handleGenerate } from "@/lib/generate-request";
import { BLOCK_MESSAGES, type BlockCode } from "@/lib/safety/messages";
import { forbidden, isSameOrigin } from "@/lib/security";

const fail = (code: BlockCode, status: number) =>
  Response.json({ ok: false, code, message: BLOCK_MESSAGES[code] }, { status });

/** 웹 생성 요청 (쿠키 로그인). 검사·처리는 lib/generate-request.ts handleGenerate (익스텐션과 공통) */
export async function POST(request: Request) {
  if (!isSameOrigin(request)) return forbidden();
  // 로그인 쿠키조차 없으면 DB를 건드리기 전에 거절 (익명 폭주가 DB까지 오지 않게)
  if (!(await hasSessionCookie())) return fail("LOGIN_REQUIRED", 401);
  const user = await getCurrentUser();
  if (!user) return fail("LOGIN_REQUIRED", 401);
  return handleGenerate(request, user);
}
