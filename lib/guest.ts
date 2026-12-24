import "server-only";
import { createHmac, randomBytes } from "node:crypto";
import aiConfig from "@/config/ai.json";
import guestConfig from "@/config/guest.json";
import { dayStart } from "@/lib/credits";
import { db } from "@/lib/db";
import { claimSlot, releaseSlot } from "@/lib/limits";
import { ipKey } from "@/platform/edge-guard.mjs";

/**
 * 로그인 없는 메인 체험의 횟수·남용 제한 (사람 검토 영역). 설정 config/guest.json.
 * - 기록·이미지는 공용 사용자 "unknown"에 모으지만, 제한은 방문자(쿠키)·IP별로 센다.
 * - 횟수는 AI를 부르기 전에 한 트랜잭션에서 먼저 뺀다(동시에 몰려도 상한을 넘지 않음). DB 오류면 생성하지 않는다.
 * - IP는 저장하지 않는다. 비밀 값과 날짜를 섞은 해시만 쓰므로 원래 IP로 되돌리거나 날짜를 넘어 이어 볼 수 없다.
 */
export const GUEST = guestConfig;
export const GUEST_USER_ID = "unknown";
const DAY = 86_400_000;
const PROD = process.env.NODE_ENV === "production";
export const GUEST_COOKIE = PROD ? "__Host-guest" : "guest";

export function guestTrialEnabled() {
  return GUEST.enabled && process.env.GUEST_TRIAL_DISABLED !== "1";
}

const dayKey = (now: Date) => dayStart(now).toISOString().slice(0, 13);

function digest(kind: string, value: string, now: Date) {
  // 운영에는 TURNSTILE_SECRET이 항상 있다(없으면 체험 자체가 거절된다). 로컬만 고정값
  const secret = process.env.TURNSTILE_SECRET || "local-dev";
  return createHmac("sha256", secret).update(`guest:${kind}:${dayKey(now)}:${value}`).digest("hex").slice(0, 32);
}

export type GuestKeys = { ip: string; visitor: string };

const COOKIE_VALUE = /^[A-Za-z0-9_-]{22}$/;
/** 방문자 쿠키 값. 없거나 모양이 틀리면 새로 만든다 (지어낸 값이어도 IP 한도는 그대로 걸린다) */
export function visitorId(cookie: string | undefined) {
  return cookie && COOKIE_VALUE.test(cookie) ? { id: cookie, isNew: false } : { id: randomBytes(16).toString("base64url"), isNew: true };
}

export function guestKeys(ip: string, visitor: string, now = new Date()): GuestKeys {
  return { ip: digest("ip", ipKey(ip), now), visitor: digest("visitor", visitor, now) };
}

export type QuotaResult = { ok: true; left: number } | { ok: false; code: "GUEST_TOTAL" | "GUEST_LIMIT" };

class Full extends Error {
  constructor(readonly code: "GUEST_TOTAL" | "GUEST_LIMIT") {
    super(code);
  }
}

const keysOf = (k: GuestKeys, now: Date) => {
  const d = dayKey(now);
  return { ip: `gt:i:${d}:${k.ip}`, ipTry: `gt:ia:${d}:${k.ip}`, visitor: `gt:v:${d}:${k.visitor}`, total: `gt:t:${d}`, totalTry: `gt:a:${d}` };
};

/** 1회를 쓴다. 네 가지 상한(방문자·IP·전체·시도) 중 하나라도 찼으면 아무것도 빼지 않는다 */
export async function takeGuestQuota(k: GuestKeys, now = new Date()): Promise<QuotaResult> {
  const keys = keysOf(k, now);
  const expiresAt = new Date(dayStart(now).getTime() + DAY + 3_600_000);
  try {
    return await db.$transaction(async (tx) => {
      const add = async (key: string, max: number, code: Full["code"]) => {
        // 상한에 닿았으면 UPDATE가 일어나지 않아 돌아오는 줄이 없다 (max ≥ 1)
        const rows = await tx.$queryRaw<{ count: number }[]>`
          INSERT INTO "RateLimit" ("key", "count", "expiresAt") VALUES (${key}, 1, ${expiresAt})
          ON CONFLICT ("key") DO UPDATE SET "count" = "RateLimit"."count" + 1
          WHERE "RateLimit"."count" < ${max}
          RETURNING "count"`;
        if (!rows.length) throw new Full(code);
        return Number(rows[0].count);
      };
      // 잠그는 순서를 고정해 교착을 막고, 모두가 만지는 전체 횟수는 마지막에 잠깐만 잠근다
      await add(keys.ipTry, GUEST.attempts_per_ip_daily, "GUEST_LIMIT");
      await add(keys.ip, GUEST.per_ip_daily, "GUEST_LIMIT");
      await add(keys.visitor, GUEST.per_visitor_daily, "GUEST_LIMIT");
      await add(keys.totalTry, GUEST.attempts_total_daily, "GUEST_TOTAL");
      const used = await add(keys.total, GUEST.daily_total, "GUEST_TOTAL");
      return { ok: true as const, left: GUEST.daily_total - used };
    });
  } catch (e) {
    if (e instanceof Full) return { ok: false, code: e.code };
    throw e;
  }
}

/** 시스템 오류로 결과를 못 준 경우만 돌려준다 (시도 횟수는 그대로 → 오류를 일부러 반복하는 것 방지) */
export async function refundGuestQuota(k: GuestKeys, now = new Date()) {
  const { ip, visitor, total } = keysOf(k, now);
  await db.rateLimit.updateMany({ where: { key: { in: [ip, visitor, total] }, count: { gt: 0 } }, data: { count: { decrement: 1 } } });
}

const SLOT = "guest:";
export const guestSlotKey = (k: GuestKeys) => SLOT + k.ip;

/** 자리 잡기: 방문자(IP)당 1건, 비로그인 전체 max_active건, 서비스 전체 상한 */
export async function claimGuestSlot(k: GuestKeys, requestId: string): Promise<"ok" | "BUSY" | "QUEUE_FULL"> {
  const key = guestSlotKey(k);
  if (!(await claimSlot(key, requestId))) return "BUSY";
  // 자리를 잡은 뒤에 센다: 동시에 몰리면 서로를 세어 모두 물러날 수는 있어도 상한을 넘지는 않는다
  const live = { expiresAt: { gt: new Date() } };
  const [guests, all] = await Promise.all([
    db.activeGeneration.count({ where: { ...live, userId: { startsWith: SLOT } } }),
    db.activeGeneration.count({ where: live }),
  ]).catch(async (e) => {
    await releaseSlot(key, requestId).catch(() => {});
    throw e;
  });
  if (guests > GUEST.max_active || all > aiConfig.concurrency.max_active_total) {
    await releaseSlot(key, requestId);
    return "QUEUE_FULL";
  }
  return "ok";
}

/**
 * 오늘 남은 전체 횟수 (화면 표시·빠른 거절용). 메인을 열 때마다 불리므로 서버 메모리에 잠깐 담아
 * 방문이 몰려도 DB 조회가 늘지 않게 한다. 정확한 판정은 takeGuestQuota가 한다.
 */
const STATUS_TTL_MS = 15_000;
let cached: { day: string; at: number; left: number } | null = null;
export async function guestLeft(now = new Date()): Promise<number> {
  const day = dayKey(now);
  if (cached && cached.day === day && now.getTime() - cached.at < STATUS_TTL_MS) return cached.left;
  const rows = await db.rateLimit.findMany({ where: { key: { in: [`gt:t:${day}`, `gt:a:${day}`] } } });
  const count = (key: string) => rows.find((r) => r.key === key)?.count ?? 0;
  const left = count(`gt:a:${day}`) >= GUEST.attempts_total_daily ? 0 : Math.max(0, GUEST.daily_total - count(`gt:t:${day}`));
  cached = { day, at: now.getTime(), left };
  return left;
}

export class BodyTooLargeError extends Error {}

/** 본문을 상한까지만 읽는다 (Content-Length를 속이거나 빼도, 일부러 아주 천천히 보내도 끊긴다) */
export async function readFormCapped(request: Request, maxBytes: number, timeoutMs: number): Promise<FormData> {
  const reader = request.body?.getReader();
  if (!reader) throw new Error("no body");
  const chunks: Uint8Array[] = [];
  let size = 0;
  let timer: ReturnType<typeof setTimeout> | undefined;
  const timeout = new Promise<never>((_, reject) => {
    timer = setTimeout(() => reject(new Error("body timeout")), timeoutMs);
  });
  try {
    for (;;) {
      const { done, value } = await Promise.race([reader.read(), timeout]);
      if (done) break;
      size += value.length;
      if (size > maxBytes) throw new BodyTooLargeError();
      chunks.push(value);
    }
  } catch (e) {
    void reader.cancel().catch(() => {});
    throw e;
  } finally {
    clearTimeout(timer);
  }
  return new Response(new Blob(chunks as BlobPart[]), { headers: { "Content-Type": request.headers.get("content-type") ?? "" } }).formData();
}
