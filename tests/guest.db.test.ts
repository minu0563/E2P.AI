/** 로그인 없는 체험: 횟수·동시 상한·환불·요청 검사 순서·기록. 로컬 Postgres 필요, 모델 호출은 가짜. DATABASE_URL이 없으면 건너뛴다 */
import { randomBytes, randomUUID } from "node:crypto";
import sharp from "sharp";
import { afterAll, afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const pipeline = vi.hoisted(() => ({ runPipeline: vi.fn() }));
vi.mock("@/lib/pipeline", () => pipeline);
const turnstile = vi.hoisted(() => ({ verifyTurnstile: vi.fn(async () => "ok") }));
vi.mock("@/lib/turnstile", () => turnstile);
const jar = vi.hoisted(() => ({ value: undefined as string | undefined }));
vi.mock("next/headers", () => ({ cookies: async () => ({ get: () => (jar.value ? { value: jar.value } : undefined) }) }));

const run = process.env.DATABASE_URL ? describe : describe.skip;

run("로그인 없는 체험", async () => {
  const { db } = await import("@/lib/db");
  const G = await import("@/lib/guest");
  const { POST } = await import("@/app/api/trial/route");

  // 다른 테스트·실제 오늘 기록과 섞이지 않게 먼 미래의 날짜를 쓴다 (테스트마다 다른 날)
  let day = 0;
  let now = new Date();
  const ids: string[] = [];
  beforeEach(() => {
    now = new Date(Date.UTC(2090, 0, 1 + Math.floor(Math.random() * 20000) + day++, 3));
    jar.value = undefined;
    pipeline.runPipeline.mockReset();
    turnstile.verifyTurnstile.mockClear();
  });
  afterEach(() => {
    vi.useRealTimers();
  });
  afterAll(async () => {
    await db.rateLimit.deleteMany({ where: { key: { startsWith: "gt:" }, expiresAt: { gt: new Date(Date.UTC(2089, 0, 1)) } } });
    await db.activeGeneration.deleteMany({ where: { userId: { startsWith: "guest:" } } });
    await db.generationLog.deleteMany({ where: { requestId: { in: ids } } });
    await db.$disconnect();
  });

  const ip = () => `10.${randomBytes(3).join(".")}`;
  const keys = (i = ip(), v: string = randomUUID()) => G.guestKeys(i, v, now);

  it("전체 상한: 동시에 몰려도 정확히 daily_total번까지만", async () => {
    // 끝에서 5번만 남겨 두고 20명이 동시에
    const d = new Date(now);
    await G.takeGuestQuota(keys(), d);
    await db.rateLimit.updateMany({ where: { key: { startsWith: "gt:t:" }, expiresAt: { gt: now } }, data: { count: G.GUEST.daily_total - 5 } });
    const rs = await Promise.all(Array.from({ length: 20 }, () => G.takeGuestQuota(keys(), d)));
    expect(rs.filter((r) => r.ok).length).toBe(5);
    expect(rs.filter((r) => !r.ok).every((r) => !r.ok && r.code === "GUEST_TOTAL")).toBe(true);
  });

  it("방문자 상한, 쿠키를 지워도 IP 상한에 걸리고, 막힌 시도는 전체 횟수를 쓰지 않는다", async () => {
    const i = ip();
    const same = keys(i, "v1");
    for (let n = 0; n < G.GUEST.per_visitor_daily; n++) expect((await G.takeGuestQuota(same, now)).ok).toBe(true);
    expect(await G.takeGuestQuota(same, now)).toEqual({ ok: false, code: "GUEST_LIMIT" });
    let ok = G.GUEST.per_visitor_daily;
    for (let n = 0; n < 10; n++) if ((await G.takeGuestQuota(keys(i), now)).ok) ok++;
    expect(ok).toBe(G.GUEST.per_ip_daily);
    const r = await G.takeGuestQuota(keys(), now);
    expect(r).toEqual({ ok: true, left: G.GUEST.daily_total - G.GUEST.per_ip_daily - 1 });
  });

  it("오류 환불은 횟수를 돌려주지만 시도 상한은 남는다", async () => {
    const k = keys();
    let done = 0;
    for (let n = 0; n < G.GUEST.attempts_per_ip_daily + 5; n++) {
      if (!(await G.takeGuestQuota(k, now)).ok) break;
      done++;
      await G.refundGuestQuota(k, now);
    }
    expect(done).toBe(G.GUEST.attempts_per_ip_daily);
  });

  it("구분값: IP가 드러나지 않고 날마다 바뀐다", () => {
    const a = G.guestKeys("1.2.3.4", "v", now);
    expect(JSON.stringify(a)).not.toContain("1.2.3.4");
    expect(G.guestKeys("1.2.3.4", "v", now)).toEqual(a);
    expect(G.guestKeys("1.2.3.4", "v", new Date(now.getTime() + 86_400_000)).ip).not.toBe(a.ip);
    expect(G.visitorId("<script>").isNew).toBe(true);
  });

  it("동시 상한: 방문자당 1건, 비로그인 전체 max_active건", async () => {
    const all = Array.from({ length: G.GUEST.max_active }, () => ({ k: keys(), id: randomUUID() }));
    for (const x of all) expect(await G.claimGuestSlot(x.k, x.id)).toBe("ok");
    expect(await G.claimGuestSlot(all[0].k, randomUUID())).toBe("BUSY");
    expect(await G.claimGuestSlot(keys(), randomUUID())).toBe("QUEUE_FULL");
    await db.activeGeneration.deleteMany({ where: { userId: { startsWith: "guest:" } } });
  });

  it("본문은 상한까지만 읽는다 (Content-Length가 없어도)", async () => {
    const big = new ReadableStream({
      pull(c) {
        c.enqueue(new Uint8Array(1000));
      },
    });
    const r = new Request("https://x.test", { method: "POST", body: big, duplex: "half" } as RequestInit);
    await expect(G.readFormCapped(r, 5000, 5000)).rejects.toBeInstanceOf(G.BodyTooLargeError);
    const stuck = new Request("https://x.test", { method: "POST", body: new ReadableStream({}), duplex: "half" } as RequestInit);
    await expect(G.readFormCapped(stuck, 5000, 50)).rejects.toThrow("timeout");
  });

  const jpeg = await sharp({ create: { width: 64, height: 64, channels: 3, background: "#888" } }).jpeg().toBuffer();
  function call(i: string, over: Record<string, string | null> = {}, headers: Record<string, string> = {}) {
    const f = new FormData();
    f.set("image", new File([new Uint8Array(jpeg)], "a.jpg", { type: "image/jpeg" }));
    for (const [k, v] of Object.entries({ profile: "wan22-i2v", request: "걷는다", consent: "1", ...over })) if (v !== null) f.set(k, v);
    return POST(new Request("https://x.test/api/trial", { method: "POST", body: f, headers: { origin: "https://x.test", "cf-connecting-ip": i, ...headers } }));
  }
  const last = async (r: Response) => {
    const m = JSON.parse((await r.text()).trim().split("\n").at(-1)!);
    if (m.result?.requestId) ids.push(m.result.requestId);
    return m;
  };
  const okResult = async (i: { requestId: string }) => ({ ok: true, requestId: i.requestId, prompt: "p", filled: {}, notices: [], meta: { shot_type: "bust", viewpoint: "front" }, timings: { totalMs: 1 }, abuseCode: "SEXUAL_REQUEST" });

  it("다른 사이트·봇·미동의·잘못된 입력은 AI를 부르지 않고 거절", async () => {
    vi.useFakeTimers({ now, toFake: ["Date"] });
    expect((await call(ip(), {}, { origin: "https://evil.test" })).status).toBe(403);
    turnstile.verifyTurnstile.mockResolvedValueOnce("failed");
    expect(await (await call(ip())).json()).toMatchObject({ code: "GUEST_BOT" });
    expect((await call(ip(), { consent: null })).status).toBe(428);
    expect((await call(ip(), { request: "가".repeat(301) })).status).toBe(400);
    expect((await call(ip(), { profile: "nope" })).status).toBe(400);
    vi.stubEnv("GUEST_TRIAL_DISABLED", "1");
    expect((await call(ip())).status).toBe(503);
    vi.unstubAllEnvs();
    expect(pipeline.runPipeline).not.toHaveBeenCalled();
  });

  it("성공: unknown으로 기록하고 크레딧·계정 제한은 건드리지 않으며, 내부 값은 응답에 없다", async () => {
    vi.useFakeTimers({ now, toFake: ["Date"] });
    pipeline.runPipeline.mockImplementation(okResult);
    const res = await call(ip());
    expect(res.headers.get("set-cookie")).toMatch(/HttpOnly; SameSite=Lax/);
    const m = await last(res);
    expect(m.result.ok).toBe(true);
    expect(JSON.stringify(m)).not.toContain("abuseCode");
    expect(m.result.balance).toBeUndefined();
    const log = await db.generationLog.findUniqueOrThrow({ where: { requestId: m.result.requestId } });
    expect(log).toMatchObject({ userId: "unknown", outcome: "ok", creditCost: 0, requestText: "걷는다" });
    expect(log.guestKey).toHaveLength(32);
    expect(await db.creditEntry.count({ where: { userId: "unknown" } })).toBe(0);
    expect((await db.user.findUniqueOrThrow({ where: { id: "unknown" } })).restrictedUntil).toBeNull();
    expect(await db.activeGeneration.count({ where: { userId: { startsWith: "guest:" } } })).toBe(0);
  });

  it("차단은 1회로 세고, 시스템 오류는 돌려준다", async () => {
    vi.useFakeTimers({ now, toFake: ["Date"] });
    const i = ip();
    jar.value = "a".repeat(22);
    pipeline.runPipeline.mockRejectedValueOnce(new Error("boom"));
    expect((await last(await call(i))).result.code).toBe("SYSTEM_ERROR");
    pipeline.runPipeline.mockImplementation(async (x: { requestId: string }) => ({ ok: false, requestId: x.requestId, code: "SEXUAL_REQUEST", message: "x" }));
    for (let n = 0; n < G.GUEST.per_visitor_daily; n++) expect((await last(await call(i))).result.code).toBe("SEXUAL_REQUEST");
    expect(await (await call(i)).json()).toMatchObject({ code: "GUEST_LIMIT" });
    expect(await db.activeGeneration.count({ where: { userId: { startsWith: "guest:" } } })).toBe(0);
  });
});
