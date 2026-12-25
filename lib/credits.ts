/**
 * 크레딧 원장 (사람이 직접 검토할 코드 — CLAUDE.md 2장, 9장).
 * - 추가만 하는 거래 내역. 잔액은 내역에서 계산.
 * - 예약 → 성공 시 확정 / 실패·취소 시 반환. 사용자 행 잠금(FOR UPDATE)으로 원자적 처리(음수 잔액 금지).
 * - 차단: 하루 block_fee.free_per_day회까지 반환, 그 뒤(센 사유만)는 차감. 이미지 판정 차단·시스템 오류는 항상 반환.
 * - 취소: 하루 cancel_fee.free_per_day회까지 반환, 그 뒤는 차감 (취소해도 이미 보낸 AI 호출은 비용이 나간다).
 * - 차감 없이 끝난 요청이 하루 uncharged_daily_limit건이면 새 예약을 거절한다 (반환을 반복해 전체 AI 예산을 소진하는 것 방지).
 * - 확정·반환 없이 reservation_ttl_minutes가 지난 예약은 자동 반환.
 * - 멱등성 키로 같은 이벤트·요청의 중복 처리를 막는다.
 * - 서버에서만 실행.
 */
import "server-only";
import { randomUUID } from "node:crypto";
import creditConfig from "@/config/credits.json";
import type { CreditType, Prisma } from "@prisma/client";
import { db } from "@/lib/db";
import { OTHER_MODES } from "@/lib/history";
import { cleanupExpiredLimits } from "@/lib/limits";

type Tx = Prisma.TransactionClient;

export const CREDIT_CONFIG = creditConfig as {
  signup: { amount: number; credit_type: CreditType; expires_days: number };
  daily: { amount: number; credit_type: CreditType };
  monthly_promo_budget: number;
  daily_limit: number;
  cost: { generate: number; start_end: number; convert: number; fit: number; fit_extra: number };
  fit: { edits_included: number; edits_extra: number; free_misses: number };
  day_utc_offset_hours: number;
  reservation_ttl_minutes: number;
  block_fee: { free_per_day: number; counted_codes: string[] };
  cancel_fee: { free_per_day: number };
  uncharged_daily_limit: number;
};

/** 하루 시작 시각 (설정 시간대 기준 자정, 기본 한국) */
export function dayStart(now = new Date()) {
  const off = CREDIT_CONFIG.day_utc_offset_hours * 3_600_000;
  return new Date(Math.floor((now.getTime() + off) / 86_400_000) * 86_400_000 - off);
}

/**
 * 정산 항목(멱등성 키 settle:*)의 note 규칙
 * - "generate": 성공 확정
 * - "convert": 변환 성공 확정 (하루 생성 상한에 세지 않는다)
 * - "fit": 사진에 맞추기 확정 / "fit_edits": 수정 요청 추가 구매 (둘 다 하루 생성 상한에 세지 않는다)
 * - "block:<CODE>": 차단, 반환 / "block_fee:<CODE>": 차단, 차감
 * - "cancel": 취소, 반환 / "cancel_fee": 취소, 차감
 * - "error" | "stale": 반환
 */
export type SettleReason =
  | { type: "generate" }
  | { type: "convert" }
  | { type: "fit" }
  | { type: "block"; code: string }
  | { type: "error" | "cancel" | "stale" };

/** 오늘 센 차단 수 (락 안에서 호출해야 동시 요청에도 정확) */
async function countedBlocksToday(tx: Tx, userId: string, now = new Date()) {
  const notes = CREDIT_CONFIG.block_fee.counted_codes.flatMap((c) => [`block:${c}`, `block_fee:${c}`]);
  return tx.creditEntry.count({
    where: {
      userId,
      kind: { in: ["confirm", "release"] },
      idempotencyKey: { startsWith: "settle:" },
      note: { in: notes },
      createdAt: { gte: dayStart(now) },
    },
  });
}

/** 오늘 취소한 요청 수 (락 안에서 호출) */
async function cancelsToday(tx: Tx, userId: string) {
  return tx.creditEntry.count({
    where: {
      userId,
      kind: { in: ["confirm", "release"] },
      idempotencyKey: { startsWith: "settle:" },
      note: { in: ["cancel", "cancel_fee"] },
      createdAt: { gte: dayStart() },
    },
  });
}

/** 오늘 차감 없이 끝난 요청(취소·차단·오류·만료)이 상한에 닿았는지. 요청마다 settle: 항목은 하나뿐이다 (락 안에서 호출) */
async function unchargedLimitReached(tx: Tx, userId: string) {
  const n = await tx.creditEntry.count({
    where: { userId, kind: "release", idempotencyKey: { startsWith: "settle:" }, createdAt: { gte: dayStart() } },
  });
  return n >= CREDIT_CONFIG.uncharged_daily_limit;
}

/** 같은 사용자의 원장 작업을 직렬화 (트랜잭션 종료 시 자동 해제) */
async function lockUser(tx: Tx, userId: string) {
  // 사용자 행 잠금(트랜잭션 끝에 자동 해제). 세션 상태를 쓰지 않으므로 Hyperdrive(트랜잭션 풀링)에서도 안전하다
  const rows = await tx.$queryRaw<{ id: string }[]>`SELECT "id" FROM "User" WHERE "id" = ${userId} FOR UPDATE`;
  if (!rows.length) throw new Error("user not found");
}

const active = (now: Date) => ({ OR: [{ expiresAt: null }, { expiresAt: { gt: now } }] });

/** 유효한 지급분별 남은 양 (만료 임박 순) */
async function grantBalances(tx: Tx, userId: string, now = new Date()) {
  const grants = await tx.creditEntry.findMany({
    where: { userId, kind: "grant", ...active(now) },
    select: { id: true, creditType: true, expiresAt: true },
  });
  if (!grants.length) return [];
  const sums = await tx.creditEntry.groupBy({
    by: ["grantId"],
    where: { userId, grantId: { in: grants.map((g) => g.id) } },
    _sum: { amount: true },
  });
  const left = new Map(sums.map((s) => [s.grantId, s._sum.amount ?? 0]));
  return grants
    .map((g) => ({ ...g, left: left.get(g.id) ?? 0 }))
    .filter((g) => g.left > 0)
    .sort((a, b) => (a.expiresAt?.getTime() ?? Infinity) - (b.expiresAt?.getTime() ?? Infinity));
}

export async function getBalance(userId: string) {
  await releaseStaleReservations(userId).catch((e) => console.error("[credits] stale release failed", String(e).slice(0, 200)));
  const gs = await grantBalances(db, userId);
  return {
    total: gs.reduce((n, g) => n + g.left, 0),
    nextExpiry: gs.find((g) => g.expiresAt)?.expiresAt ?? null,
  };
}

/** 지급. 멱등성 키가 이미 있으면 아무것도 하지 않는다. */
export async function grantCredits(args: {
  userId: string;
  amount: number;
  creditType: CreditType;
  expiresAt: Date | null;
  idempotencyKey: string;
  note?: string;
}) {
  if (args.amount <= 0) throw new Error("amount must be positive");
  if (args.creditType === "promo" && !args.expiresAt) throw new Error("promo credits need an expiry");
  return db.$transaction(async (tx) => {
    if (await tx.creditEntry.findUnique({ where: { idempotencyKey: args.idempotencyKey } })) return false;
    const id = randomUUID();
    await tx.creditEntry.create({
      data: {
        id,
        grantId: id,
        userId: args.userId,
        kind: "grant",
        creditType: args.creditType,
        amount: args.amount,
        expiresAt: args.expiresAt,
        idempotencyKey: args.idempotencyKey,
        note: args.note,
      },
    });
    return true;
  });
}

/** 가입 무료 지급. 월 프로모션 예산을 넘으면 지급하지 않는다. */
export async function grantSignupCredits(userId: string) {
  const s = CREDIT_CONFIG.signup;
  const monthStart = new Date();
  monthStart.setUTCDate(1);
  monthStart.setUTCHours(0, 0, 0, 0);
  const used = await db.creditEntry.aggregate({
    // 가입 지급만 예산에 센다. 관리자가 직접 준 크레딧(note "admin: …")·하루 무료 지급(note "daily")은 예산과 별개
    where: {
      kind: "grant",
      creditType: "promo",
      createdAt: { gte: monthStart },
      NOT: [{ note: { startsWith: "admin:" } }, { note: "daily" }],
    },
    _sum: { amount: true },
  });
  if ((used._sum.amount ?? 0) + s.amount > CREDIT_CONFIG.monthly_promo_budget) {
    console.warn("[credits] monthly promo budget reached; signup grant skipped", { userId });
    return false;
  }
  return grantCredits({
    userId,
    amount: s.amount,
    creditType: s.credit_type,
    expiresAt: new Date(Date.now() + s.expires_days * 86_400_000),
    idempotencyKey: `signup:${userId}`,
    note: "signup",
  });
}

/**
 * 하루 무료 지급. 설정 시간대 자정 기준 하루 한 번, 다음 자정에 소멸한다(쌓이지 않음).
 * 그날 처음 잔액을 보거나 생성할 때 지급하므로 오지 않는 사용자에게는 지급되지 않는다.
 * 정지 계정은 지급하지 않는다. 멱등성 키(daily:userId:자정시각)로 하루 한 번만.
 */
export async function grantDailyCredits(userId: string, now = new Date()) {
  const d = CREDIT_CONFIG.daily;
  if (!d || d.amount <= 0) return false;
  const user = await db.user.findUnique({ where: { id: userId }, select: { suspendedAt: true } });
  if (!user || user.suspendedAt) return false;
  const start = dayStart(now);
  return grantCredits({
    userId,
    amount: d.amount,
    creditType: d.credit_type,
    expiresAt: new Date(start.getTime() + 86_400_000),
    idempotencyKey: `daily:${userId}:${start.getTime()}`,
    note: "daily",
  }).catch((e) => {
    // 동시에 두 번 들어오면 유니크 키 충돌 → 이미 지급된 것
    if ((e as { code?: string }).code === "P2002") return false;
    throw e;
  });
}

export type ReserveResult = { ok: true } | { ok: false; reason: "NO_CREDITS" | "DAILY_LIMIT" };

/** 요청 시작 시 예약. 만료 임박 지급분부터 차감. */
export async function reserveCredits(userId: string, requestId: string, cost = CREDIT_CONFIG.cost.generate) {
  await releaseStaleReservations(userId);
  sweepAllStale();
  return db.$transaction(async (tx): Promise<ReserveResult> => {
    await lockUser(tx, userId);
    if (await tx.creditEntry.findFirst({ where: { requestId, kind: "reserve" } })) return { ok: true };
    return reserveLocked(tx, userId, requestId, cost);
  });
}

/** 예약 본체 (lockUser 뒤, 같은 트랜잭션 안에서만 호출) */
async function reserveLocked(tx: Tx, userId: string, requestId: string, cost: number): Promise<ReserveResult> {
  if (await unchargedLimitReached(tx, userId)) return { ok: false, reason: "DAILY_LIMIT" };

  // 하루 상한은 성공한 생성만 센다 (차단 수수료 제외; note 없는 건 이전 기록)
  const today = await tx.creditEntry.count({
    where: {
      userId,
      kind: "confirm",
      OR: [{ note: null }, { note: "generate" }],
      createdAt: { gte: dayStart() },
    },
  });
  if (today >= CREDIT_CONFIG.daily_limit) return { ok: false, reason: "DAILY_LIMIT" };

  const gs = await grantBalances(tx, userId);
  if (gs.reduce((n, g) => n + g.left, 0) < cost) return { ok: false, reason: "NO_CREDITS" };

  let need = cost;
  for (const g of gs) {
    if (!need) break;
    const take = Math.min(g.left, need);
    need -= take;
    await tx.creditEntry.create({
      data: {
        id: randomUUID(),
        userId,
        kind: "reserve",
        creditType: g.creditType,
        amount: -take,
        grantId: g.id,
        requestId,
        idempotencyKey: `reserve:${requestId}:${g.id}`,
      },
    });
  }
  return { ok: true };
}

/**
 * 변환 무료 권리 (2026-11-30 결정, total_plan.md 1.5):
 * - 권리는 "가장 최근에 성공한 생성"에만 붙는다. 새로 생성하면 이전 생성의 권리는 사라진다.
 * - 그 생성에서 아직 무료 변환을 쓰지 않았으면(쓴 것이 반환됐으면 안 쓴 것) 무료.
 * - 무료 사용은 0크레딧 예약(grantId = convert_free:<원본 요청 ID>)으로 원장에 남긴다.
 *   정산은 일반 예약과 같다: 성공 → 확정(권리 사용), 시스템 오류·취소 → 반환(권리 되살아남).
 */
const FREE_GRANT = (sourceRequestId: string) => `convert_free:${sourceRequestId}`;

async function freeAvailableLocked(tx: Tx, userId: string, sourceRequestId: string) {
  const latest = await tx.generationLog.findFirst({
    where: { userId, outcome: "ok", mode: { notIn: OTHER_MODES } },
    orderBy: { createdAt: "desc" },
    select: { requestId: true },
  });
  if (latest?.requestId !== sourceRequestId) return false;
  const claims = await tx.creditEntry.findMany({
    where: { userId, kind: "reserve", grantId: FREE_GRANT(sourceRequestId) },
    select: { requestId: true },
  });
  if (!claims.length) return true;
  const released = await tx.creditEntry.count({
    where: { requestId: { in: claims.map((c) => c.requestId!) }, kind: "release" },
  });
  return released >= claims.length;
}

/** 화면 표시용: 이 생성에서 무료 변환이 남았는지 (실제 판정은 reserveConvert가 잠금 안에서 다시 한다) */
export async function freeConvertAvailable(userId: string, sourceRequestId: string) {
  return freeAvailableLocked(db as unknown as Tx, userId, sourceRequestId);
}

export type ConvertReserveResult = { ok: true; free: boolean } | { ok: false; reason: "NO_CREDITS" | "DAILY_LIMIT" };

/**
 * 변환 예약. 내부 변환(sourceRequestId)이고 무료 권리가 남았으면 0크레딧 예약, 아니면 cost만큼 예약.
 * 외부 변환(sourceRequestId = null)은 항상 cost.
 */
export async function reserveConvert(userId: string, requestId: string, sourceRequestId: string | null, cost = CREDIT_CONFIG.cost.convert) {
  await releaseStaleReservations(userId);
  sweepAllStale();
  return db.$transaction(async (tx): Promise<ConvertReserveResult> => {
    await lockUser(tx, userId);
    const existing = await tx.creditEntry.findFirst({ where: { requestId, kind: "reserve" } });
    if (existing) return { ok: true, free: existing.grantId.startsWith("convert_free:") };
    // 무료 변환도 AI를 부를 수 있으므로 같은 상한을 먼저 본다
    if (await unchargedLimitReached(tx, userId)) return { ok: false, reason: "DAILY_LIMIT" };
    if (sourceRequestId && (await freeAvailableLocked(tx, userId, sourceRequestId))) {
      await tx.creditEntry.create({
        data: {
          id: randomUUID(),
          userId,
          kind: "reserve",
          creditType: "promo",
          amount: 0,
          grantId: FREE_GRANT(sourceRequestId),
          requestId,
          idempotencyKey: `reserve:${requestId}:free`,
          note: "convert_free",
        },
      });
      return { ok: true, free: true };
    }
    const r = await reserveLocked(tx, userId, requestId, cost);
    return r.ok ? { ok: true, free: false } : r;
  });
}

export type SettleResult = {
  /** 이번 요청을 정산했는지 (이미 정산됐으면 false) */
  settled: boolean;
  /** 크레딧이 차감됐는지 (성공, 차단 수수료, 무료 횟수를 넘긴 취소) */
  charged: boolean;
  /** 차단 수수료로 차감됐는지 */
  blockFee: boolean;
  /** 이번 차단으로 무료 횟수를 다 썼다 → 다음 센 차단부터 차감 */
  blockWarn: boolean;
};

/** 확정 또는 반환. 한 요청은 한 번만 정산된다. 차단·취소는 오늘 센 횟수에 따라 결정. */
async function settle(userId: string, requestId: string, reason: SettleReason): Promise<SettleResult> {
  return db.$transaction(async (tx) => {
    const none: SettleResult = { settled: false, charged: false, blockFee: false, blockWarn: false };
    await lockUser(tx, userId);
    const reserves = await tx.creditEntry.findMany({ where: { userId, requestId, kind: "reserve" } });
    if (!reserves.length) return none;
    const settled = await tx.creditEntry.findFirst({
      where: { requestId, kind: { in: ["confirm", "release"] } },
    });
    if (settled) return none;

    let confirm = reason.type === "generate" || reason.type === "convert" || reason.type === "fit";
    let note: string = reason.type;
    let blockFee = false;
    let blockWarn = false;
    if (reason.type === "block") {
      note = `block:${reason.code}`;
      if (CREDIT_CONFIG.block_fee.counted_codes.includes(reason.code)) {
        const before = await countedBlocksToday(tx, userId);
        const free = CREDIT_CONFIG.block_fee.free_per_day;
        if (before >= free) {
          confirm = true;
          blockFee = true;
          note = `block_fee:${reason.code}`;
        } else {
          blockWarn = before + 1 === free;
        }
      }
    }

    if (reason.type === "cancel" && (await cancelsToday(tx, userId)) >= CREDIT_CONFIG.cancel_fee.free_per_day) {
      confirm = true;
      note = "cancel_fee";
    }

    if (confirm) {
      await tx.creditEntry.create({
        data: {
          id: randomUUID(),
          userId,
          kind: "confirm",
          creditType: reserves[0].creditType,
          amount: 0,
          grantId: reserves[0].grantId,
          requestId,
          idempotencyKey: `settle:${requestId}`,
          note,
        },
      });
    } else {
      for (const [i, r] of reserves.entries()) {
        await tx.creditEntry.create({
          data: {
            id: randomUUID(),
            userId,
            kind: "release",
            creditType: r.creditType,
            amount: -r.amount,
            grantId: r.grantId,
            requestId,
            idempotencyKey: i === 0 ? `settle:${requestId}` : `release:${requestId}:${r.grantId}`,
            note: i === 0 ? note : null,
          },
        });
      }
    }
    return { settled: true, charged: confirm, blockFee, blockWarn };
  });
}

/** 생성 성공 → 확정 */
export const confirmCredits = (userId: string, requestId: string) => settle(userId, requestId, { type: "generate" });
/** 변환 성공 → 확정 (무료 예약이면 무료 권리 사용) */
export const confirmConvert = (userId: string, requestId: string) => settle(userId, requestId, { type: "convert" });
/** 사진에 맞추기 성공 → 확정 (안 맞는 곳이 없어도 AI를 썼으므로 차감) */
export const confirmFit = (userId: string, requestId: string) => settle(userId, requestId, { type: "fit" });
/** 차단 → 오늘 센 차단 수에 따라 반환 또는 차감 */
export const settleBlocked = (userId: string, requestId: string, code: string) =>
  settle(userId, requestId, { type: "block", code });
/** 시스템 오류 → 항상 반환. 취소 → 하루 무료 횟수까지 반환, 그 뒤 차감 */
export const releaseCredits = (userId: string, requestId: string, why: "error" | "cancel" = "error") =>
  settle(userId, requestId, { type: why });

/**
 * 확정·반환 없이 오래 남은 예약을 반환한다 (생성 중 서버가 죽은 경우 등).
 * userId가 없으면 전체 사용자 대상 (정리 작업용). 반환한 요청 수를 돌려준다.
 */
export async function releaseStaleReservations(userId?: string, now = new Date()) {
  const cutoff = new Date(now.getTime() - CREDIT_CONFIG.reservation_ttl_minutes * 60_000);
  const stale = await db.$queryRaw<{ userId: string; requestId: string }[]>`
    SELECT DISTINCT r."userId", r."requestId"
    FROM "CreditEntry" r
    WHERE r.kind = 'reserve'
      AND r."createdAt" < ${cutoff}
      AND r."requestId" IS NOT NULL
      AND (${userId ?? null}::text IS NULL OR r."userId" = ${userId ?? null})
      AND NOT EXISTS (
        SELECT 1 FROM "CreditEntry" s
        WHERE s."requestId" = r."requestId" AND s.kind IN ('confirm', 'release')
      )
    LIMIT 200`;
  let n = 0;
  for (const s of stale) {
    if ((await settle(s.userId, s.requestId, { type: "stale" })).settled) n++;
  }
  if (n) console.warn("[credits] released stale reservations", { count: n });
  return n;
}

/** 전체 사용자 예약 정리. 요청이 들어올 때 최대 1분에 한 번, 응답을 기다리지 않고 돌린다. */
let lastSweep = 0;
function sweepAllStale() {
  if (Date.now() - lastSweep < 60_000) return;
  lastSweep = Date.now();
  releaseStaleReservations().catch((e) => console.error("[credits] stale sweep failed", String(e).slice(0, 200)));
  cleanupExpiredLimits().catch((e) => console.error("[credits] limit cleanup failed", String(e).slice(0, 200)));
}

export type BuyEditsResult = { ok: true; editsAllowed: number } | { ok: false; reason: "NO_CREDITS" | "DAILY_LIMIT" | "NOT_FOUND" };

/**
 * 사진에 맞추기: 수정 요청 추가 구매. 차감과 횟수 늘리기를 한 트랜잭션에서 한다 (한쪽만 되는 일이 없게).
 * 기다릴 AI 호출이 없으므로 예약과 확정을 함께 남긴다. 같은 purchaseId로 다시 와도 한 번만 (멱등).
 */
export async function buyFitEdits(userId: string, sessionId: string, purchaseId: string): Promise<BuyEditsResult> {
  await releaseStaleReservations(userId);
  return db.$transaction(async (tx): Promise<BuyEditsResult> => {
    await lockUser(tx, userId);
    const s = await tx.fitSession.findFirst({ where: { id: sessionId, userId }, select: { editsAllowed: true } });
    if (!s) return { ok: false, reason: "NOT_FOUND" };
    const existing = await tx.creditEntry.findFirst({ where: { requestId: purchaseId } });
    // 이미 처리한 구매면 횟수를 다시 늘리지 않고 지금 값을 돌려준다
    if (existing) return { ok: true, editsAllowed: s.editsAllowed };
    const r = await reserveLocked(tx, userId, purchaseId, CREDIT_CONFIG.cost.fit_extra);
    if (!r.ok) return r;
    const reserve = await tx.creditEntry.findFirstOrThrow({ where: { requestId: purchaseId, kind: "reserve" } });
    await tx.creditEntry.create({
      data: {
        id: randomUUID(),
        userId,
        kind: "confirm",
        creditType: reserve.creditType,
        amount: 0,
        grantId: reserve.grantId,
        requestId: purchaseId,
        idempotencyKey: `settle:${purchaseId}`,
        note: "fit_edits",
      },
    });
    const u = await tx.fitSession.update({ where: { id: sessionId }, data: { editsAllowed: { increment: CREDIT_CONFIG.fit.edits_extra } }, select: { editsAllowed: true } });
    return { ok: true, editsAllowed: u.editsAllowed };
  });
}
