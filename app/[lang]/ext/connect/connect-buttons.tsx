"use client";

import { useState } from "react";

/** [연결]: 일회용 코드를 받아 익스텐션 주소(chromiumapp.org)로 이동 → 크롬이 창을 닫고 익스텐션에 넘긴다 */
export function ConnectButtons({
  ext,
  challenge,
  state,
  cancelUrl,
  t,
}: {
  ext: string;
  challenge: string;
  state: string;
  cancelUrl: string;
  t: { connect: string; cancel: string; error: string };
}) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState(false);
  async function connect() {
    setBusy(true);
    setError(false);
    try {
      const res = await fetch("/api/ext/authorize", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ ext, challenge, state }),
      });
      const data = (await res.json()) as { ok: boolean; redirect?: string };
      if (!data.ok || !data.redirect) throw new Error("authorize failed");
      window.location.href = data.redirect;
    } catch {
      setError(true);
      setBusy(false);
    }
  }
  return (
    <div className="mt-6 flex flex-col gap-2">
      {error && <p role="alert" className="rounded-md bg-danger-soft px-3 py-2 text-sm text-danger">{t.error}</p>}
      <button onClick={connect} disabled={busy} className="btn btn-primary py-2.5">
        {t.connect}
      </button>
      <a href={cancelUrl} className="btn btn-ghost py-2.5 text-center">
        {t.cancel}
      </a>
    </div>
  );
}
