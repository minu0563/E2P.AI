import "server-only";
import { createHash, randomBytes } from "node:crypto";
import { db } from "@/lib/db";
import { issueSessionToken } from "@/lib/auth";

/**
 * 크롬 익스텐션 계정 연결 (사람 검토 영역 — 인증).
 *
 * 1. 익스텐션이 chrome.identity.launchWebAuthFlow로 /ext/connect?ext=<ID>&challenge=…&state=… 를 연다
 * 2. 로그인한 사용자가 [연결]을 누르면 /api/ext/authorize가 일회용 코드를 만들고
 *    https://<ID>.chromiumapp.org/?code=…&state=… 로 돌려보낸다
 * 3. 익스텐션이 /api/ext/token에 code + verifier를 보내면, sha256(verifier)가 challenge와 같을 때만
 *    세션(client="extension")을 하나 만들어 토큰을 준다. 코드는 한 번 쓰면 지운다.
 *
 * 토큰은 기존 Session 표를 쓰므로 정지·탈퇴(세션 삭제)·만료 때 함께 끊긴다.
 * 허용하는 익스텐션 ID는 환경 변수 EXTENSION_IDS(쉼표로 여러 개: 로컬 개발용 ID, 스토어 ID).
 */

const CODE_TTL_MS = 2 * 60_000;
const sha256 = (v: string) => createHash("sha256").update(v).digest();
const hashHex = (v: string) => sha256(v).toString("hex");

/** 허용된 익스텐션 ID 목록 (크롬 ID는 a~p 32자) */
export function extensionIds(): string[] {
  return (process.env.EXTENSION_IDS ?? "")
    .split(",")
    .map((s) => s.trim())
    .filter((s) => /^[a-p]{32}$/.test(s));
}

export const isAllowedExtension = (id: string | null | undefined): id is string => !!id && extensionIds().includes(id);

/** 연결이 끝나면 돌아갈 주소 (크롬이 가로채서 익스텐션에 넘긴다) */
export const extRedirectBase = (id: string) => `https://${id}.chromiumapp.org/`;

export const isChallenge = (v: unknown): v is string => typeof v === "string" && /^[A-Za-z0-9_-]{43}$/.test(v);
export const isState = (v: unknown): v is string => typeof v === "string" && /^[A-Za-z0-9_-]{16,64}$/.test(v);
const isVerifier = (v: unknown): v is string => typeof v === "string" && /^[A-Za-z0-9_-]{43,128}$/.test(v);
const isCode = (v: unknown): v is string => typeof v === "string" && /^[A-Za-z0-9_-]{43}$/.test(v);

/** 요청이 허용된 익스텐션에서 왔는지 (Origin: chrome-extension://<ID>) */
export function extensionOrigin(request: Request): string | null {
  const m = /^chrome-extension:\/\/([a-p]{32})$/.exec(request.headers.get("origin") ?? "");
  return m && isAllowedExtension(m[1]) ? m[0] : null;
}

/** 익스텐션 응답용 CORS 헤더 (허용된 익스텐션 Origin만 되돌려 준다) */
export function corsHeaders(request: Request): Record<string, string> {
  const origin = extensionOrigin(request);
  if (!origin) return {};
  return {
    "Access-Control-Allow-Origin": origin,
    "Access-Control-Allow-Methods": "GET, POST, OPTIONS",
    "Access-Control-Allow-Headers": "Authorization, Content-Type",
    "Access-Control-Max-Age": "600",
    Vary: "Origin",
  };
}

/** 연결 코드 만들기 (로그인한 사용자가 연결 화면에서 [연결]을 눌렀을 때). 만료된 코드는 이때 같이 지운다 */
export async function createAuthCode(userId: string, extId: string, challenge: string) {
  const code = randomBytes(32).toString("base64url");
  await db.extAuthCode.deleteMany({ where: { expiresAt: { lt: new Date() } } });
  await db.extAuthCode.create({
    data: { codeHash: hashHex(code), userId, challenge, extId, expiresAt: new Date(Date.now() + CODE_TTL_MS) },
  });
  return code;
}

/**
 * 코드 + verifier → 익스텐션 토큰. 실패 사유는 구분하지 않는다(null).
 * 코드는 먼저 지운다: 같은 코드로 두 번 요청이 와도 하나만 성공한다.
 */
export async function exchangeAuthCode(code: unknown, verifier: unknown, extId: string) {
  if (!isCode(code) || !isVerifier(verifier)) return null;
  const row = await db.extAuthCode.findUnique({ where: { codeHash: hashHex(code) }, include: { user: true } });
  if (!row) return null;
  const { count } = await db.extAuthCode.deleteMany({ where: { id: row.id } });
  if (count !== 1) return null;
  if (row.expiresAt < new Date() || row.extId !== extId) return null;
  if (sha256(verifier).toString("base64url") !== row.challenge) return null;
  if (row.user.suspendedAt || row.user.withdrawnAt) return null;
  return issueSessionToken(row.userId, "extension");
}
