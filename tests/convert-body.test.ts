import { describe, expect, it } from "vitest";
import { ConvertBody } from "@/lib/convert-body";

const id = "3f2b8c1e-8a3b-4c5d-9e6f-1a2b3c4d5e6f";

describe("변환 요청 본문: 클라이언트가 보낸 IR·결과는 받지 않는다", () => {
  it("요청 ID + 대상 + 추가 입력만", () => {
    const r = ConvertBody.safeParse({ source: { kind: "internal", requestId: id }, target: "minimax-h3-i2v", extras: { sound: "waves" } });
    expect(r.success).toBe(true);
  });
  it("IR·블록·프롬프트를 같이 보내면 거절", () => {
    expect(ConvertBody.safeParse({ source: { kind: "internal", requestId: id }, target: "x", ir: { actions: [] } }).success).toBe(false);
    expect(ConvertBody.safeParse({ source: { kind: "internal", requestId: id, ir: {} }, target: "x" }).success).toBe(false);
    expect(ConvertBody.safeParse({ source: { kind: "internal", requestId: id }, target: "x", extras: { prompt: "x" } }).success).toBe(false);
  });
  it("요청 ID는 UUID만, 추가 입력은 길이 제한", () => {
    expect(ConvertBody.safeParse({ source: { kind: "internal", requestId: "abc" }, target: "x" }).success).toBe(false);
    expect(ConvertBody.safeParse({ source: { kind: "internal", requestId: id }, target: "x", extras: { sound: "a".repeat(1000) } }).success).toBe(false);
  });
});
