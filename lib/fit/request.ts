import "server-only";
import type { User } from "@prisma/client";
import appConfig from "@/config/app.json";
import { isRestricted } from "@/lib/abuse";
import { checkBudget } from "@/lib/ai-budget";
import { getCurrentUser, hasCurrentConsent, hasSessionCookie } from "@/lib/auth";
import { ImageError, validateImage, type ValidatedImage } from "@/lib/image";
import { GENERATION_CONFIG, RATE_CONFIG, activeCount, clientIp, hit } from "@/lib/limits";
import { BLOCK_MESSAGES, type BlockCode } from "@/lib/safety/messages";
import { forbidden, isSameOrigin } from "@/lib/security";
import { isTestAccount } from "@/lib/test-accounts";

/** 사진에 맞추기 API 공통 확인 (생성·변환과 같은 순서). 라우트마다 따로 두면 검사 구멍이 생긴다 */
export const noStore = { "Cache-Control": "private, no-store" };
export const fail = (code: BlockCode, status: number) => Response.json({ ok: false, code, message: BLOCK_MESSAGES[code] }, { status, headers: noStore });
export const bad = (message: string, status = 400) => Response.json({ ok: false, code: "INVALID_INPUT", message }, { status, headers: noStore });

const { limits } = appConfig;
/** 이미지 1장 + 글(한글이면 글자당 3바이트) + multipart 여유 */
const MAX_BODY = limits.max_upload_bytes + 64 * 1024;

type Gate = { error: Response } | { error?: undefined; user: User; test: boolean };

/** 로그인·동의·IP 제한 */
export async function gate(request: Request): Promise<Gate> {
  if (!(await hasSessionCookie())) return { error: fail("LOGIN_REQUIRED", 401) };
  const user = await getCurrentUser();
  if (!user || !(await hasCurrentConsent(user.id))) return { error: fail("LOGIN_REQUIRED", 401) };
  const test = isTestAccount(user.email);
  if (!test && !(await hit(`ip:${clientIp(request)}`, RATE_CONFIG.ip_per_minute, 60))) return { error: fail("RATE_LIMITED", 429) };
  return { user, test };
}

/** AI를 부르거나 크레딧을 쓰는 요청: 같은 사이트 + 제한 계정·정책 확인·분당 제한·본문 크기까지 */
export async function gateAi(request: Request): Promise<Gate> {
  if (!isSameOrigin(request)) return { error: forbidden() };
  const g = await gate(request);
  if (g.error) return g;
  if (isRestricted(g.user)) return { error: fail("RESTRICTED", 429) };
  if (g.user.policyAckVersion !== process.env.TERMS_VERSION) return { error: fail("POLICY_ACK_REQUIRED", 428) };
  if (!g.test && !(await hit(`user:${g.user.id}`, RATE_CONFIG.user_per_minute, 60))) return { error: fail("RATE_LIMITED", 429) };
  if (Number(request.headers.get("content-length")) > MAX_BODY) return { error: bad("이미지 파일이 너무 큽니다.", 413) };
  return g;
}

/** 예산·전체 동시 상한. 막혔으면 응답 */
export async function capacity(): Promise<Response | null> {
  const budget = await checkBudget();
  if (!budget.ok) {
    console.warn(`[budget] fit refused: ${budget.reason}`);
    return fail("PAUSED", 503);
  }
  return (await activeCount()) >= GENERATION_CONFIG.max_active_total ? fail("QUEUE_FULL", 503) : null;
}

export async function readImage(file: FormDataEntryValue | null): Promise<ValidatedImage | Response | null> {
  if (!(file instanceof File) || file.size === 0) return null;
  if (file.size > limits.max_upload_bytes) return bad("이미지 파일이 너무 큽니다.");
  try {
    return await validateImage(new Uint8Array(await file.arrayBuffer()), limits.max_image_side, limits.max_upload_bytes);
  } catch (e) {
    return bad(e instanceof ImageError ? e.message : "이미지를 읽을 수 없습니다.");
  }
}
