import { randomBytes } from "node:crypto";
import { isAllowedExtension } from "@/lib/ext-auth";
import { turnstileSiteKey } from "@/lib/turnstile";

/**
 * 익스텐션 패널 안에 iframe으로 띄우는 봇 확인 화면 (사람 검토 영역 — 인증).
 * 크롬 스토어 규칙상 외부 스크립트를 익스텐션에 넣을 수 없어, Turnstile은 우리 사이트에서 돌리고 확인값만 패널에 넘긴다.
 * - ?ext=<ID>가 EXTENSION_IDS에 있을 때만 열리고, 그 익스텐션만 이 화면을 담을 수 있다(frame-ancestors)
 * - 확인값은 그 익스텐션 Origin으로만 보낸다. 값은 한 번만 쓸 수 있고 서버(/api/ext/trial)가 다시 확인한다
 */
export function GET(request: Request) {
  const ext = new URL(request.url).searchParams.get("ext");
  if (!isAllowedExtension(ext)) return new Response("Not Found", { status: 404 });
  const origin = `chrome-extension://${ext}`;
  const siteKey = turnstileSiteKey();
  const nonce = randomBytes(16).toString("base64");
  // 키가 없는 로컬 개발은 빈 값을 바로 넘긴다 (운영에서는 서버가 거절한다)
  const script = siteKey
    ? `window.onTurnstile = () => turnstile.render("#box", {
        sitekey: ${JSON.stringify(siteKey)}, action: "trial", size: "flexible", appearance: "interaction-only",
        callback: (token) => send({ token }),
        "expired-callback": () => send({ expired: true }),
        "error-callback": () => { send({ error: true }); return true; },
        "before-interactive-callback": () => send({ interactive: true }),
      });`
    : `send({ token: "" });`;
  const html = `<!doctype html><html><head><meta charset="utf-8"><meta name="robots" content="noindex"><title>E2P.AI</title>
<style>html,body{margin:0;background:transparent}</style></head><body><div id="box"></div>
<script nonce="${nonce}">const send = (m) => parent.postMessage({ source: "e2p-verify", ...m }, ${JSON.stringify(origin)});
${script}</script>
${siteKey ? `<script nonce="${nonce}" src="https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit&onload=onTurnstile" async defer></script>` : ""}
</body></html>`;
  return new Response(html, {
    headers: {
      "Content-Type": "text/html; charset=utf-8",
      "Cache-Control": "private, no-store",
      "X-Content-Type-Options": "nosniff",
      "Referrer-Policy": "strict-origin-when-cross-origin",
      "Content-Security-Policy": [
        "default-src 'none'",
        `script-src 'nonce-${nonce}' https://challenges.cloudflare.com`,
        "frame-src https://challenges.cloudflare.com",
        "connect-src https://challenges.cloudflare.com",
        "style-src 'unsafe-inline'",
        "base-uri 'none'",
        "form-action 'none'",
        `frame-ancestors ${origin}`,
      ].join("; "),
    },
  });
}
