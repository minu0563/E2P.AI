/**
 * 변환 크레딧 통합 테스트 (로컬 Postgres 필요: docker compose up -d). DATABASE_URL이 없으면 건너뛴다.
 * total_plan.md 1.5: 무료 권리는 가장 최근 성공한 생성에만, 1회. 그 뒤 1크레딧. 실패하면 크레딧·무료 권리 복구.
 */
import { randomUUID } from "node:crypto";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));

const run = process.env.DATABASE_URL ? describe : describe.skip;

run("변환 크레딧 (DB)", async () => {
  const { db } = await import("@/lib/db");
  const c = await import("@/lib/credits");
  let userId = "";
  const gens: string[] = [];

  const generate = async (outcome = "ok") => {
    const requestId = randomUUID();
    await db.generationLog.create({
      data: { requestId, userId, mode: "natural", profile: "minimax-h3-i2v", requestText: "", outcome, creditCost: 1 },
    });
    if (outcome === "ok") gens.push(requestId);
    // createdAt 순서가 확실하게
    await new Promise((r) => setTimeout(r, 5));
    return requestId;
  };

  beforeAll(async () => {
    const u = await db.user.create({ data: { email: `convert-${Date.now()}@example.test` } });
    userId = u.id;
    await c.grantCredits({ userId, amount: 10, creditType: "topup", expiresAt: null, idempotencyKey: `t:${userId}` });
  });
  afterAll(async () => {
    await db.creditEntry.deleteMany({ where: { userId } });
    await db.generationLog.deleteMany({ where: { userId } });
    await db.user.delete({ where: { id: userId } });
    await db.$disconnect();
  });

  it("최근 생성의 첫 변환은 무료, 두 번째는 1크레딧", async () => {
    const g = await generate();
    const start = (await c.getBalance(userId)).total;
    expect(await c.freeConvertAvailable(userId, g)).toBe(true);

    const r1 = randomUUID();
    expect(await c.reserveConvert(userId, r1, g)).toEqual({ ok: true, free: true });
    await c.confirmConvert(userId, r1);
    expect((await c.getBalance(userId)).total).toBe(start);
    expect(await c.freeConvertAvailable(userId, g)).toBe(false);

    const r2 = randomUUID();
    expect(await c.reserveConvert(userId, r2, g)).toEqual({ ok: true, free: false });
    await c.confirmConvert(userId, r2);
    expect((await c.getBalance(userId)).total).toBe(start - 1);
  });

  it("같은 요청 ID로 다시 예약해도 한 번만 (멱등)", async () => {
    const g = await generate();
    const r = randomUUID();
    expect(await c.reserveConvert(userId, r, g)).toEqual({ ok: true, free: true });
    expect(await c.reserveConvert(userId, r, g)).toEqual({ ok: true, free: true });
    await c.releaseCredits(userId, r, "error");
  });

  it("실패(시스템 오류)면 무료 권리가 되살아나고, 유료는 크레딧이 돌아온다", async () => {
    const g = await generate();
    const r1 = randomUUID();
    expect(await c.reserveConvert(userId, r1, g)).toEqual({ ok: true, free: true });
    await c.releaseCredits(userId, r1, "error");
    expect(await c.freeConvertAvailable(userId, g)).toBe(true);

    const r2 = randomUUID();
    expect((await c.reserveConvert(userId, r2, g)).ok).toBe(true);
    await c.confirmConvert(userId, r2);
    const before = (await c.getBalance(userId)).total;
    const r3 = randomUUID();
    expect(await c.reserveConvert(userId, r3, g)).toEqual({ ok: true, free: false });
    expect((await c.getBalance(userId)).total).toBe(before - 1);
    await c.releaseCredits(userId, r3, "error");
    expect((await c.getBalance(userId)).total).toBe(before);
  });

  it("새로 생성하면 권리가 새 생성으로 옮겨가고, 이전 생성은 무료가 아니다", async () => {
    const old = await generate();
    const neu = await generate();
    expect(await c.freeConvertAvailable(userId, old)).toBe(false);
    expect(await c.freeConvertAvailable(userId, neu)).toBe(true);
    const r = randomUUID();
    expect(await c.reserveConvert(userId, r, old)).toEqual({ ok: true, free: false });
    await c.releaseCredits(userId, r, "error");
  });

  it("차단된 생성은 새 권리를 주지 않는다 (직전 성공 생성에 그대로)", async () => {
    const g = await generate();
    await generate("block");
    expect(await c.freeConvertAvailable(userId, g)).toBe(true);
  });

  it("외부 변환은 항상 1크레딧, 변환 확정은 하루 생성 상한에 세지 않는다", async () => {
    const before = (await c.getBalance(userId)).total;
    const r = randomUUID();
    expect(await c.reserveConvert(userId, r, null)).toEqual({ ok: true, free: false });
    await c.confirmConvert(userId, r);
    expect((await c.getBalance(userId)).total).toBe(before - 1);
    const n = await db.creditEntry.count({ where: { userId, kind: "confirm", note: "generate" } });
    expect(n).toBe(0);
  });

  it("동시에 두 번 눌러도 무료는 한 번만", async () => {
    const g = await generate();
    const [a, b] = await Promise.all([c.reserveConvert(userId, randomUUID(), g), c.reserveConvert(userId, randomUUID(), g)]);
    expect([a, b].filter((x) => x.ok && x.free).length).toBe(1);
  });
});
