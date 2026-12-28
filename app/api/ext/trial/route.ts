import { extensionOrigin } from "@/lib/ext-auth";
import { extPreflight, extRoute } from "@/lib/ext-route";
import { visitorId } from "@/lib/guest";
import { forbidden } from "@/lib/security";
import { handleTrial, trialStatus } from "@/lib/trial-request";

/** 익스텐션의 로그인 없는 체험. 웹 체험과 같은 하루 횟수를 함께 쓴다 (lib/trial-request.ts) */
export const GET = (request: Request) => extRoute(request, trialStatus);

export async function POST(request: Request) {
  // 로그인 토큰이 없는 요청이라 허용된 익스텐션의 Origin이 꼭 있어야 한다
  if (!extensionOrigin(request)) return forbidden();
  return extRoute(request, () =>
    handleTrial(request, { visitor: visitorId(request.headers.get("x-guest-id") ?? undefined).id, client: "extension" }),
  );
}

export const OPTIONS = extPreflight;
