import "server-only";
import { hasSessionCookie } from "@/lib/auth";
import { guestTrialEnabled } from "@/lib/guest";
import { turnstileSiteKey } from "@/lib/turnstile";

/** 메인에 로그인 없는 체험 카드를 보여줄지. 봇 확인 키가 없으면 운영에서는 열지 않는다 */
export async function trialVisible(): Promise<boolean> {
  return guestTrialEnabled() && (!!turnstileSiteKey() || process.env.NODE_ENV !== "production") && !(await hasSessionCookie());
}
