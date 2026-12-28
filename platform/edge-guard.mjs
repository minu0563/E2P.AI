/**
 * 앱 앞단 방어 (worker.mjs가 OpenNext 앱보다 먼저 부른다). DB·AI·화면 그리기에 닿기 전에 과한 요청을 돌려보낸다.
 * - Cloudflare Rate Limiting 바인딩(wrangler.jsonc ratelimits): 지점마다 따로 세는 근사값이라 "폭주 막기"용이고,
 *   정확한 횟수(크레딧·체험 횟수)는 앱의 DB가 따로 센다.
 * - 회사·통신사처럼 여러 사람이 IP 하나를 같이 쓰는 경우가 있어 한도를 넉넉히 둔다.
 * - 바인딩이 없거나 오류가 나면 통과시킨다 (이 장치 때문에 사이트가 멈추지 않게. 뒤의 DB 제한은 그대로 동작)
 */
const MB = 1024 * 1024;
/** 체험: 이미지 1장(3MB) + 글. 그 밖의 API: 이미지 2장(시작·끝) + 글 */
const MAX_TRIAL_BODY = 3 * MB + 64 * 1024;
const MAX_API_BODY = 6 * MB + 64 * 1024;

/** 제한에 쓸 IP 키. IPv6는 한 사람이 주소를 거의 무한히 바꿀 수 있어 앞 64비트(회선 단위)로 묶는다 */
export function ipKey(/** @type {string} */ ip) {
  if (!ip.includes(":")) return ip;
  // ::ffff:1.2.3.4 (IPv4를 감싼 주소)는 IPv4로 본다
  const v4 = /(\d+\.\d+\.\d+\.\d+)$/.exec(ip);
  if (v4) return v4[1];
  const [head, tail] = ip.toLowerCase().split("::");
  const h = head ? head.split(":") : [];
  const t = tail ? tail.split(":") : [];
  const full = ip.includes("::") ? [...h, ...Array(Math.max(0, 8 - h.length - t.length)).fill("0"), ...t] : h;
  return full.slice(0, 4).map((x) => x.replace(/^0+(?=.)/, "")).join(":") + "::/64";
}

function tooMany(/** @type {boolean} */ api) {
  const headers = { "Retry-After": "60", "Cache-Control": "no-store" };
  return api
    ? Response.json({ ok: false, code: "RATE_LIMITED", message: "요청이 너무 잦습니다. 잠시 후 다시 시도해 주세요." }, { status: 429, headers })
    : new Response("Too many requests. Please try again in a minute.\n요청이 너무 잦습니다. 1분 뒤 다시 시도해 주세요.", {
        status: 429,
        headers: { ...headers, "Content-Type": "text/plain; charset=utf-8" },
      });
}

/**
 * 막아야 하면 응답을, 통과면 null을 준다.
 * @param {Request} request
 * @param {Record<string, any>} env
 * @returns {Promise<Response | null>}
 */
export async function edgeGuard(request, env) {
  const { pathname } = new URL(request.url);
  const isApi = pathname.startsWith("/api/") || pathname.startsWith("/auth/");
  const isTrial = (pathname === "/api/trial" || pathname === "/api/ext/trial") && request.method === "POST";

  if (isApi && Number(request.headers.get("content-length")) > (isTrial ? MAX_TRIAL_BODY : MAX_API_BODY)) {
    return Response.json({ ok: false, code: "INVALID_INPUT", message: "요청이 너무 큽니다." }, { status: 413 });
  }

  const ip = request.headers.get("cf-connecting-ip");
  if (!ip) return null;
  // 관리자 이미지 목록은 한 화면에서 수백 장을 부르므로 화면과 같은 넉넉한 한도로 센다
  const limiter = isTrial ? env.EDGE_TRIAL : isApi && !pathname.startsWith("/api/admin/") ? env.EDGE_API : env.EDGE_PAGE;
  if (!limiter) return null;
  try {
    const { success } = await limiter.limit({ key: ipKey(ip) });
    return success ? null : tooMany(isApi);
  } catch (e) {
    console.error("[edge] rate limit failed", String(e).slice(0, 200));
    return null;
  }
}
