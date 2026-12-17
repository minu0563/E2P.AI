"use client";

import { useState } from "react";

type Status = "idle" | "busy" | "done" | "cancelled" | "error" | "noExt";

/**
 * [연결]: 일회용 코드를 받아 같은 탭의 익스텐션 content script(handoff.js)에 넘긴다.
 * 익스텐션이 토큰으로 바꾼 뒤 이 탭을 닫는다. 응답이 없으면(익스텐션 없음·다른 익스텐션 ID) 안내만 한다.
 */
export function ConnectButtons({
  ext,
  challenge,
  state,
  t,
}: {
  ext: string;
  challenge: string;
  state: string;
  t: { connect: string; cancel: string; error: string; noExt: string; done: string; cancelled: string };
}) {
  const [status, setStatus] = useState<Status>("idle");

  /** 익스텐션에 메시지를 보내고 응답(ext-connect-ok/fail)을 기다린다 */
  function tell(type: "ext-connect" | "ext-cancel", extra: Record<string, string> = {}) {
    return new Promise<"ok" | "fail" | "none">((resolve) => {
      const onMessage = (e: MessageEvent) => {
        if (e.source !== window || e.origin !== window.location.origin) return;
        const d = e.data as { source?: string; type?: string; state?: string } | null;
        if (d?.source !== "e2p-ext" || d.state !== state) return;
        if (d.type === "ext-connect-ok" || d.type === "ext-connect-fail") {
          finish(d.type === "ext-connect-ok" ? "ok" : "fail");
        }
      };
      const timer = setTimeout(() => finish("none"), 8000);
      function finish(r: "ok" | "fail" | "none") {
        clearTimeout(timer);
        window.removeEventListener("message", onMessage);
        resolve(r);
      }
      window.addEventListener("message", onMessage);
      window.postMessage({ source: "e2p-web", type, ext, state, ...extra }, window.location.origin);
    });
  }

  async function connect() {
    setStatus("busy");
    try {
      const res = await fetch("/api/ext/authorize", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ ext, challenge, state }),
      });
      const data = (await res.json()) as { ok: boolean; code?: string };
      if (!data.ok || !data.code) throw new Error("authorize failed");
      const r = await tell("ext-connect", { code: data.code });
      setStatus(r === "ok" ? "done" : r === "none" ? "noExt" : "error");
    } catch {
      setStatus("error");
    }
  }

  async function cancel() {
    setStatus("cancelled");
    await tell("ext-cancel");
  }

  if (status === "done" || status === "cancelled") {
    return <p role="status" className="mt-6 rounded-md bg-surface-2 px-3 py-2.5 text-sm">{status === "done" ? t.done : t.cancelled}</p>;
  }
  const message = status === "error" ? t.error : status === "noExt" ? t.noExt : null;
  return (
    <div className="mt-6 flex flex-col gap-2">
      {message && <p role="alert" className="rounded-md bg-danger-soft px-3 py-2 text-sm text-danger">{message}</p>}
      <button onClick={connect} disabled={status === "busy"} className="btn btn-primary py-2.5">
        {t.connect}
      </button>
      <button onClick={cancel} disabled={status === "busy"} className="btn btn-ghost py-2.5">
        {t.cancel}
      </button>
    </div>
  );
}
