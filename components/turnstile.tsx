"use client";

import Script from "next/script";
import { useCallback, useEffect, useRef, useState } from "react";

type TurnstileApi = {
  render(el: HTMLElement, opts: Record<string, unknown>): string;
  remove(id: string): void;
};
declare global {
  interface Window {
    turnstile?: TurnstileApi;
  }
}

/**
 * 봇 방지(Cloudflare Turnstile) 위젯. 확인되면 onToken(값), 만료·오류면 onToken(null).
 * - quiet: 사람이 눌러야 할 때만 상자를 보인다 (대부분은 아무것도 보이지 않고 확인된다)
 * - 확인값은 한 번만 쓸 수 있으므로, 다시 받으려면 key를 바꿔 새로 그린다
 */
export function Turnstile({
  siteKey,
  action,
  onToken,
  quiet = false,
  className = "",
}: {
  siteKey: string;
  action: "login" | "trial";
  onToken: (v: string | null) => void;
  quiet?: boolean;
  className?: string;
}) {
  const box = useRef<HTMLDivElement>(null);
  const [loaded, setLoaded] = useState(false);
  const mount = useCallback(() => {
    if (!box.current || !window.turnstile) return;
    return window.turnstile.render(box.current, {
      sitekey: siteKey,
      action,
      ...(quiet && { appearance: "interaction-only", size: "flexible" }),
      callback: (v: string) => onToken(v),
      "expired-callback": () => onToken(null),
      "error-callback": () => onToken(null),
    });
  }, [siteKey, action, quiet, onToken]);
  useEffect(() => {
    if (!loaded) return;
    const id = mount();
    return () => {
      if (id) window.turnstile?.remove(id);
    };
  }, [loaded, mount]);
  return (
    <>
      <Script
        src="https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit"
        strategy="afterInteractive"
        onReady={() => setLoaded(true)}
      />
      <div ref={box} className={`flex justify-center ${className}`} />
    </>
  );
}
