/** 새 가입 알림: 주소 가림, 받는 주소, 바인딩 없음·발송 실패가 가입을 막지 않음 */
import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));
const env = vi.hoisted(() => ({ current: null as null | { env: Record<string, unknown>; waitUntil: (p: Promise<unknown>) => void } }));
vi.mock("@/platform/env", () => ({ workerRequest: () => env.current }));
vi.mock("@/lib/db", () => ({ db: { user: { count: async () => 7 } } }));

import { maskEmail, notifySignup } from "@/lib/signup-notice";

const user = { id: "u1", email: "someone@example.test", createdAt: new Date("2026-12-22T00:00:00Z") };

describe("새 가입 알림", () => {
  beforeEach(() => {
    vi.stubEnv("NOTIFY_EMAIL", "");
    vi.stubEnv("ADMIN_EMAILS", "ops@example.test, other@example.test");
    vi.stubEnv("APP_URL", "https://x-staging.example.test");
  });
  it("주소를 가린다", () => expect(maskEmail(user.email)).toBe("so***@example.test"));
  it("관리자 첫 주소로 보내고 전체 주소는 넣지 않는다", async () => {
    const send = vi.fn().mockResolvedValue({ messageId: "1" });
    env.current = { env: { MAIL: { send } }, waitUntil: () => {} };
    await notifySignup(user);
    const m = send.mock.calls[0][0];
    expect(m.to).toBe("ops@example.test");
    expect(m.subject).toContain("[스테이징]");
    expect(m.text).toContain("/admin/users/u1");
    expect(m.text + m.subject).not.toContain(user.email);
  });
  it("바인딩이 없거나 발송이 실패해도 예외가 없다", async () => {
    env.current = null;
    await expect(notifySignup(user)).resolves.toBeUndefined();
    env.current = { env: { MAIL: { send: vi.fn().mockRejectedValue(new Error("x")) } }, waitUntil: () => {} };
    await expect(notifySignup(user)).resolves.toBeUndefined();
  });
});
