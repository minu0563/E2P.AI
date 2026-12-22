/** 취소·시간 초과로 끝나지 않은 AI 호출도 사용량(예산)에 잡힌다 */
import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));
const chat = vi.hoisted(() => vi.fn());
vi.mock("@/lib/inference", async () => ({
  ...(await vi.importActual<object>("@/lib/inference")),
  getInferenceClient: () => ({ provider: "workers-ai", chat }),
}));
vi.mock("@/system/safety/history", () => ({ markBlocked: async () => {}, wasBlocked: async () => false }));

import type { ChatResult } from "@/lib/inference";
import { InferenceError } from "@/lib/inference/types";
import { runPipeline } from "@/lib/pipeline";
import { FIELD_KEYS, getProfile } from "@/lib/profile";

const input = (signal?: AbortSignal, used: ChatResult[] = []) => ({
  profile: getProfile("minimax-h3-i2v")!,
  inputMode: "natural" as const,
  request: "손을 흔든다",
  fields: Object.fromEntries(FIELD_KEYS.map((k) => [k, ""])) as never,
  placeholder: false,
  duration: 6,
  aspectRatio: "",
  pace: "normal" as const,
  image: { base64: "QUJD", hash: "h" },
  signal,
  onUsage: (r: ChatResult) => used.push(r),
});

describe("끝나지 않은 호출의 사용량", () => {
  beforeEach(() => {
    chat.mockReset();
  });
  it("분석 중 취소하면 보낸 호출 2건(이미지·요청)을 추정치로 센다", async () => {
    chat.mockReturnValue(new Promise(() => {}));
    const ac = new AbortController();
    const used: ChatResult[] = [];
    const p = runPipeline(input(ac.signal, used));
    await vi.waitFor(() => expect(chat).toHaveBeenCalledTimes(2));
    ac.abort();
    expect((await p).ok).toBe(false);
    expect(used).toHaveLength(2);
    for (const r of used) expect(r.usage.inputTokens * r.usage.outputTokens).toBeGreaterThan(0);
  });
  it("보내기 전에 취소됐으면 세지 않는다", async () => {
    const ac = new AbortController();
    ac.abort();
    const used: ChatResult[] = [];
    await runPipeline(input(ac.signal, used));
    expect(chat).not.toHaveBeenCalled();
    expect(used).toHaveLength(0);
  });
  it("시간 초과는 세고, 업체가 거절한 오류는 세지 않는다", async () => {
    const used: ChatResult[] = [];
    chat.mockRejectedValue(new InferenceError("t", { timeout: true }));
    await runPipeline(input(undefined, used));
    expect(used).toHaveLength(2);
    chat.mockRejectedValue(new InferenceError("busy", { status: 429, retryable: true }));
    await runPipeline(input(undefined, used));
    expect(used).toHaveLength(2);
  });
});
