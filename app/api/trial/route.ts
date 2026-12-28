import { cookies } from "next/headers";
import { GUEST_COOKIE, visitorId } from "@/lib/guest";
import { forbidden, isSameOrigin } from "@/lib/security";
import { handleTrial, trialStatus } from "@/lib/trial-request";

/** 메인 화면의 로그인 없는 체험. 검사·처리는 lib/trial-request.ts (익스텐션과 공통) */
export const GET = trialStatus;

export async function POST(request: Request) {
  if (!isSameOrigin(request)) return forbidden();
  const visitor = visitorId((await cookies()).get(GUEST_COOKIE)?.value);
  const secure = process.env.NODE_ENV === "production" ? "; Secure" : "";
  return handleTrial(request, {
    visitor: visitor.id,
    ...(visitor.isNew && { setCookie: `${GUEST_COOKIE}=${visitor.id}; Path=/; Max-Age=86400; HttpOnly; SameSite=Lax${secure}` }),
  });
}
