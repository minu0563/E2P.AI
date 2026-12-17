import "server-only";
import { corsHeaders, extensionOrigin } from "@/lib/ext-auth";

/**
 * 익스텐션 API(/api/ext/*) 공통: 허용된 익스텐션 Origin만 받고, 응답에 CORS 헤더를 붙인다.
 * 인증은 Bearer 토큰(lib/auth.ts getBearerUser)이라 쿠키를 쓰지 않는다 → CSRF 대상이 아니다.
 */
export async function extRoute(request: Request, handler: () => Promise<Response>): Promise<Response> {
  // 크롬은 익스텐션의 GET 요청에 Origin을 붙이지 않는다 → Origin이 "있는데 다른 곳"일 때만 거절.
  // 인증은 Bearer 토큰이라 Origin이 없어도 토큰 없이는 아무것도 할 수 없다 (토큰 교환은 POST라 Origin이 항상 있다)
  if (request.headers.has("origin") && !extensionOrigin(request)) return Response.json({ ok: false, code: "FORBIDDEN" }, { status: 403 });
  const res = await handler();
  const out = new Response(res.body, res);
  for (const [k, v] of Object.entries(corsHeaders(request))) out.headers.set(k, v);
  out.headers.set("Cache-Control", "private, no-store");
  return out;
}

/** 사전 요청(OPTIONS) */
export function extPreflight(request: Request) {
  const headers = corsHeaders(request);
  return new Response(null, { status: Object.keys(headers).length ? 204 : 403, headers });
}
