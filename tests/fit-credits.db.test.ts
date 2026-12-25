/** 사진에 맞추기 크레딧·횟수 통합 테스트 (로컬 Postgres 필요). DATABASE_URL이 없으면 건너뛴다. total_plan.md 1.6 */
import { randomUUID } from "node:crypto";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));
const run = process.env.DATABASE_URL ? describe : describe.skip;

run("사진에 맞추기 크레딧 (DB)", async () => {
  const { db } = await import("@/lib/db");
  const c = await import("@/lib/credits");
  const { purgeExpired } = await import("@/lib/retention");
  let userId = "";
  const session = (o = {}) =>
    db.fitSession.create({
      data: { id: randomUUID(), userId, profile: "wan22-i2v", source: "x", base: "x", status: "ready", imageHash: "h", analysis: {}, editsAllowed: 5, ...o },
    });
  const total = async () => (await c.getBalance(userId)).total;

  beforeAll(async () => {
    userId = (await db.user.create({ data: { email: `fit-${Date.now()}@example.test` } })).id;
    await c.grantCredits({ userId, amount: 3, creditType: "topup", expiresAt: null, idempotencyKey: `t:${userId}` });
  });
  afterAll(async () => {
    await db.creditEntry.deleteMany({ where: { userId } });
    await db.generationLog.deleteMany({ where: { userId } });
    await db.fitSession.deleteMany({ where: { userId } });
    await db.user.delete({ where: { id: userId } });
    await db.$disconnect();
  });

  it("맞추기 1회 = 1크레딧, 확정 기록은 하루 생성 상한에 세지 않는다", async () => {
    const r = randomUUID();
    expect(await c.reserveCredits(userId, r, 1)).toEqual({ ok: true });
    await c.confirmFit(userId, r);
    expect(await total()).toBe(2);
    expect((await db.creditEntry.findFirst({ where: { requestId: r, kind: "confirm" } }))?.note).toBe("fit");
  });
  it("추가 구매: 1크레딧에 5번, 같은 구매 ID로 여러 번(동시에도) 보내도 한 번만", async () => {
    const s = await session();
    const p = randomUUID();
    const rs = await Promise.all([1, 2, 3].map(() => c.buyFitEdits(userId, s.id, p)));
    expect(rs.every((r) => r.ok)).toBe(true);
    expect((await db.fitSession.findUniqueOrThrow({ where: { id: s.id } })).editsAllowed).toBe(10);
    expect(await total()).toBe(1);
    // 확정까지 되어 만료 정리로 되돌아가지 않는다
    await c.releaseStaleReservations(userId, new Date(Date.now() + 86_400_000));
    expect(await total()).toBe(1);
  });
  it("남의 작업·크레딧 부족이면 횟수도 크레딧도 그대로", async () => {
    const s = await session();
    expect(await c.buyFitEdits(userId, randomUUID(), randomUUID())).toEqual({ ok: false, reason: "NOT_FOUND" });
    expect(await total()).toBe(1);
    expect((await c.buyFitEdits(userId, s.id, randomUUID())).ok).toBe(true);
    expect(await c.buyFitEdits(userId, s.id, randomUUID())).toEqual({ ok: false, reason: "NO_CREDITS" });
    expect((await db.fitSession.findUniqueOrThrow({ where: { id: s.id } })).editsAllowed).toBe(10);
  });
  it("맞추기 기록은 무료 변환의 '최근 생성'이 되지 않는다", async () => {
    const g = randomUUID();
    const base = { userId, profile: "minimax-h3-i2v", requestText: "", outcome: "ok", creditCost: 1 };
    await db.generationLog.create({ data: { ...base, requestId: g, mode: "natural" } });
    await new Promise((r) => setTimeout(r, 5));
    await db.generationLog.create({ data: { ...base, requestId: randomUUID(), mode: "fit" } });
    expect(await c.freeConvertAvailable(userId, g)).toBe(true);
  });
  it("보관 기간: 관리자 작업은 하루, 보통 작업은 남는다", async () => {
    const old = new Date(Date.now() - 2 * 86_400_000);
    const a = await session({ noRecord: true, createdAt: old });
    const b = await session({ createdAt: old });
    await purgeExpired();
    expect(await db.fitSession.findUnique({ where: { id: a.id } })).toBeNull();
    expect(await db.fitSession.findUnique({ where: { id: b.id } })).not.toBeNull();
  });
});
