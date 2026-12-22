import "server-only";
import { createHash, randomBytes } from "node:crypto";
import { cookies } from "next/headers";
import { grantSignupCredits } from "@/lib/credits";
import { db } from "@/lib/db";
import { isDisposableEmail } from "@/lib/disposable-email";
import type { GoogleIdentity } from "@/lib/google";
import { notifySignup } from "@/lib/signup-notice";

// 운영(HTTPS)에서는 __Host- 접두사: Secure·Path=/·도메인 고정이 강제되어 하위 도메인에서 덮어쓸 수 없다
const SESSION_COOKIE = process.env.NODE_ENV === "production" ? "__Host-session" : "session";
const SESSION_DAYS = 30;

const hash = (v: string) => createHash("sha256").update(v).digest("hex");
const newToken = () => randomBytes(32).toString("base64url");

/** 일회용 메일로 새로 가입하려는 경우 (기존 계정은 로그인 허용) */
export class DisposableEmailError extends Error {}

/**
 * Google 계정으로 사용자 생성/조회. 처음 가입이면 무료 크레딧 지급. 일회용 메일로는 새로 가입할 수 없다.
 * 탈퇴한 계정으로 다시 로그인하면 같은 계정을 되살린다(기록·정지·제한 이력이 이어지고, 가입 크레딧은 다시 주지 않는다).
 */
export async function upsertGoogleUser(g: GoogleIdentity) {
  const existing =
    (await db.user.findUnique({ where: { googleSub: g.sub } })) ??
    (await db.user.findUnique({ where: { email: g.email } }));
  if (!existing && isDisposableEmail(g.email)) throw new DisposableEmailError();
  const user = existing
    ? await db.user.update({
        where: { id: existing.id },
        data: {
          googleSub: g.sub,
          email: g.email,
          name: g.name,
          verifiedAt: existing.verifiedAt ?? new Date(),
          withdrawnAt: null,
        },
      })
    : await db.user.create({ data: { googleSub: g.sub, email: g.email, name: g.name, verifiedAt: new Date() } });
  // 멱등성 키(signup:userId)로 한 번만 지급
  await grantSignupCredits(user.id);
  if (!existing) void notifySignup(user); // 운영자에게 메일 (탈퇴 뒤 다시 온 계정은 새 가입이 아니다)
  return user;
}

export async function hasCurrentConsent(userId: string) {
  return !!(await db.consent.findUnique({
    where: { userId_version: { userId, version: process.env.TERMS_VERSION! } },
  }));
}

export type SessionClient = "web" | "extension";

/** 세션 하나 만들기 (DB에는 해시만). web은 쿠키로, extension은 Bearer 토큰으로 쓴다 */
export async function issueSessionToken(userId: string, client: SessionClient) {
  const token = newToken();
  const expiresAt = new Date(Date.now() + SESSION_DAYS * 86_400_000);
  await db.session.create({
    data: { userId, tokenHash: hash(token), expiresAt, client },
  });
  return { token, expiresAt };
}

export async function startSession(userId: string) {
  const { token, expiresAt } = await issueSessionToken(userId, "web");
  (await cookies()).set(SESSION_COOKIE, token, {
    httpOnly: true,
    secure: process.env.NODE_ENV === "production",
    sameSite: "lax",
    path: "/",
    expires: expiresAt,
  });
}

/** 로그인 쿠키가 있는지만 (DB 조회 없음). 익명 요청을 DB 전에 거르는 용도 — 권한 판단은 getCurrentUser로 */
export async function hasSessionCookie() {
  return (await cookies()).has(SESSION_COOKIE);
}

export async function getCurrentUser() {
  const token = (await cookies()).get(SESSION_COOKIE)?.value;
  return token ? userFromToken(token, "web") : null;
}

/**
 * 토큰으로 사용자 찾기. 세션 종류가 맞아야 한다 (익스텐션 토큰을 쿠키로, 웹 쿠키를 Bearer로 쓸 수 없다).
 * 만료·정지·탈퇴면 null.
 */
async function userFromToken(token: string, client: SessionClient) {
  const session = await db.session.findUnique({
    where: { tokenHash: hash(token) },
    include: { user: true },
  });
  if (!session || session.client !== client || session.expiresAt < new Date()) return null;
  if (session.user.suspendedAt) return null; // 정지된 계정 (관리자 화면에서 정지 시 세션도 지운다)
  if (session.user.withdrawnAt) return null; // 탈퇴한 계정 (탈퇴 시 세션도 지운다)
  return session.user;
}

/**
 * 세션 쿠키 지우기. `__Host-` 쿠키는 Secure·Path=/가 붙은 Set-Cookie만 브라우저가 받아들이므로
 * 속성 없이 지우면(cookies().delete(name)) 무시되어 쿠키가 남는다 → 만들 때와 같은 속성으로 지운다.
 */
async function clearSessionCookie() {
  (await cookies()).delete({
    name: SESSION_COOKIE,
    path: "/",
    httpOnly: true,
    secure: process.env.NODE_ENV === "production",
    sameSite: "lax",
  });
}

/** Authorization: Bearer <토큰> (크롬 익스텐션) */
function bearer(request: Request) {
  const m = /^Bearer ([A-Za-z0-9_-]{20,100})$/.exec(request.headers.get("authorization") ?? "");
  return m?.[1] ?? null;
}

/** 익스텐션 요청의 사용자 (토큰이 없거나 틀리면 null) */
export async function getBearerUser(request: Request) {
  const token = bearer(request);
  return token ? userFromToken(token, "extension") : null;
}

/** 익스텐션 연결 끊기: 그 토큰의 세션만 지운다 */
export async function revokeBearer(request: Request) {
  const token = bearer(request);
  if (token) await db.session.deleteMany({ where: { tokenHash: hash(token), client: "extension" } });
}

export async function endSession() {
  const jar = await cookies();
  const token = jar.get(SESSION_COOKIE)?.value;
  if (token) await db.session.deleteMany({ where: { tokenHash: hash(token) } });
  await clearSessionCookie();
}

/**
 * 탈퇴: 행은 지우지 않고 표시만 한다(로그인·생성 불가, 모든 세션 삭제). 생성 기록·크레딧 내역·이미지는 지우지 않고
 * 개인정보처리방침의 보관 기간이 지나면 정리 작업(lib/retention.ts)이 파기한다.
 */
export async function withdrawUser(userId: string) {
  await db.$transaction([
    db.user.update({ where: { id: userId }, data: { withdrawnAt: new Date() } }),
    db.session.deleteMany({ where: { userId } }),
  ]);
  await clearSessionCookie();
}

/** 현재 약관 버전 동의 기록 (동의 시각·버전) */
export async function recordConsent(userId: string) {
  const version = process.env.TERMS_VERSION!;
  await db.consent.upsert({
    where: { userId_version: { userId, version } },
    create: { userId, version },
    update: {},
  });
}
