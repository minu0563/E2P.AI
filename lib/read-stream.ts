import type { Progress, Result } from "@/app/[lang]/generate/result-panel";

/** NDJSON 스트림을 읽어 단계는 표시하고 마지막 결과를 돌려준다 */
export async function readStream(
  body: ReadableStream<Uint8Array>,
  onProgress: (p: Progress) => void,
): Promise<Result | { ok: false; code: "CANCELLED" } | null> {
  const reader = body.getReader();
  const decoder = new TextDecoder();
  let buf = "";
  let result: Result | null = null;
  for (;;) {
    const { value, done } = await reader.read();
    if (done) break;
    buf += decoder.decode(value, { stream: true });
    let nl: number;
    while ((nl = buf.indexOf("\n")) >= 0) {
      const line = buf.slice(0, nl).trim();
      buf = buf.slice(nl + 1);
      if (!line) continue;
      const msg = JSON.parse(line) as { type: "stage"; stage: "analyzing" | "writing" } | { type: "result"; result: Result };
      if (msg.type === "stage") onProgress({ status: "active", stage: msg.stage });
      else result = msg.result;
    }
  }
  if (!result) throw new Error("stream ended without result");
  return result;
}
