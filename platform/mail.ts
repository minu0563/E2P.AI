import "server-only";
import { workerRequest } from "./env";

/**
 * 운영자에게 보내는 메일 (Cloudflare Email, 바인딩 MAIL). API 키가 없다. 플랫폼 의존 코드는 이 폴더에만 둔다.
 * - 받는 주소는 Cloudflare Email Routing에서 확인된(verified) 주소여야 한다. 코드·저장소에 적지 않고 NOTIFY_EMAIL(없으면 ADMIN_EMAILS 첫 주소)에서 읽는다.
 * - 로컬(next dev·테스트)에는 바인딩이 없어 보내지 않는다.
 */
type EmailBinding = { send(m: { to: string; from: { email: string; name: string }; subject: string; text: string }): Promise<unknown> };

const FROM = { email: "noreply@e2pai.app", name: "E2P.AI" };

/** 보냈으면 true, 설정이 없으면 false. 발송 실패는 예외 */
export async function mailOperator(subject: string, text: string): Promise<boolean> {
  const mail = workerRequest()?.env.MAIL as EmailBinding | undefined;
  const to = (process.env.NOTIFY_EMAIL || process.env.ADMIN_EMAILS || "").split(",")[0].trim();
  if (!mail || !to) return false;
  await mail.send({ to, from: FROM, subject, text });
  return true;
}
