import { describe, expect, it } from "vitest";
import { FeedbackBody } from "@/lib/feedback";

const id = "3f2b8c1e-8a3b-4c5d-9e6f-1a2b3c4d5e6f";

describe("평가 카드 본문", () => {
  it("평가 + 그 평가의 이유 + 문장", () => {
    const r = FeedbackBody.safeParse({ kind: "rate", requestId: id, rating: "bad", tags: ["motion_off"], comment: "  손을 흔들지 않아요 " });
    expect(r.success && r.data.kind === "rate" && r.data.comment).toBe("손을 흔들지 않아요");
  });
  it("다른 평가의 이유·모르는 키·너무 긴 문장은 거절", () => {
    expect(FeedbackBody.safeParse({ kind: "rate", requestId: id, rating: "good", tags: ["motion_off"] }).success).toBe(false);
    expect(FeedbackBody.safeParse({ kind: "rate", requestId: id, rating: "great" }).success).toBe(false);
    expect(FeedbackBody.safeParse({ kind: "rate", requestId: id, rating: "ok", comment: "a".repeat(501) }).success).toBe(false);
    expect(FeedbackBody.safeParse({ kind: "like", requestId: id }).success).toBe(false);
  });
  it("복사 표시", () => {
    expect(FeedbackBody.safeParse({ kind: "copy", requestId: id }).success).toBe(true);
  });
});
