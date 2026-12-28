import { describe, expect, it, vi } from "vitest";
import { edgeGuard, ipKey } from "@/platform/edge-guard.mjs";

const limiter = (success: boolean) => ({ limit: vi.fn(async () => ({ success })) });
const req = (path: string, init: RequestInit = {}, ip: string | null = "1.2.3.4") =>
  new Request(`https://x.test${path}`, { ...init, headers: { ...(ip && { "cf-connecting-ip": ip }), ...(init.headers as object) } });

describe("앞단 방어", () => {
  it("IPv6는 회선(/64) 단위로 묶고 IPv4는 그대로", () => {
    expect(ipKey("1.2.3.4")).toBe("1.2.3.4");
    expect(ipKey("::ffff:1.2.3.4")).toBe("1.2.3.4");
    expect(ipKey("2001:db8:1:2:aaaa::1")).toBe(ipKey("2001:0db8:0001:0002:ffff:1:2:3"));
    expect(ipKey("2001:db8:1:2::1")).not.toBe(ipKey("2001:db8:1:3::1"));
    expect(ipKey("2001:db8::1")).toBe("2001:db8:0:0::/64");
  });

  it("경로마다 맞는 한도를 쓴다", async () => {
    const env = { EDGE_TRIAL: limiter(true), EDGE_API: limiter(true), EDGE_PAGE: limiter(true) };
    await edgeGuard(req("/api/trial", { method: "POST" }), env);
    expect(env.EDGE_TRIAL.limit).toHaveBeenCalledWith({ key: "1.2.3.4" });
    await edgeGuard(req("/api/ext/trial", { method: "POST" }), env);
    expect(env.EDGE_TRIAL.limit).toHaveBeenCalledTimes(2);
    await edgeGuard(req("/api/trial"), env);
    await edgeGuard(req("/auth/google"), env);
    expect(env.EDGE_API.limit).toHaveBeenCalledTimes(2);
    await edgeGuard(req("/ko"), env);
    await edgeGuard(req("/api/admin/images"), env);
    expect(env.EDGE_PAGE.limit).toHaveBeenCalledTimes(2);
  });

  it("한도를 넘으면 429, 너무 큰 본문은 413", async () => {
    const env = { EDGE_TRIAL: limiter(false), EDGE_API: limiter(true), EDGE_PAGE: limiter(false) };
    const r = await edgeGuard(req("/api/trial", { method: "POST" }), env);
    expect(r?.status).toBe(429);
    expect(await r!.json()).toMatchObject({ ok: false, code: "RATE_LIMITED" });
    expect((await edgeGuard(req("/ko"), env))?.status).toBe(429);
    expect((await edgeGuard(req("/api/trial", { method: "POST", headers: { "content-length": "4000000" } }), env))?.status).toBe(413);
    // 회원 생성은 이미지 2장까지
    expect(await edgeGuard(req("/api/generate", { method: "POST", headers: { "content-length": "4000000" } }), env)).toBeNull();
    expect((await edgeGuard(req("/api/generate", { method: "POST", headers: { "content-length": "9000000" } }), env))?.status).toBe(413);
  });

  it("제한 장치가 없거나 고장 나도 사이트는 멈추지 않는다", async () => {
    expect(await edgeGuard(req("/ko"), {})).toBeNull();
    expect(await edgeGuard(req("/ko", {}, null), { EDGE_PAGE: limiter(false) })).toBeNull();
    expect(await edgeGuard(req("/ko"), { EDGE_PAGE: { limit: async () => Promise.reject(new Error("x")) } })).toBeNull();
  });
});
