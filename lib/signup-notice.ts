import "server-only";
import { db } from "@/lib/db";
import { runAfterResponse } from "@/platform/image-store";
import { mailOperator } from "@/platform/mail";

/** 앞 두 글자만 남긴다 (메일함에 가입자 주소가 쌓이지 않게. 전체 주소는 관리자 화면에서) */
export const maskEmail = (email: string) => {
  const [name, domain = ""] = email.split("@");
  return `${name.slice(0, 2)}***@${domain}`;
};

/** 새 가입을 운영자에게 메일로 알린다. 로그인을 늦추지 않고, 실패해도 가입에는 영향 없음 */
export function notifySignup(user: { id: string; email: string; createdAt: Date }) {
  const task = (async () => {
    const total = await db.user.count({ where: { withdrawnAt: null } });
    const site = process.env.APP_URL ?? "";
    const staging = site.includes("staging") ? "[스테이징] " : "";
    const sent = await mailOperator(
      `${staging}E2P.AI 새 가입: ${maskEmail(user.email)}`,
      [
        "새 사용자가 가입했습니다.",
        "",
        `계정: ${maskEmail(user.email)}`,
        `시각: ${user.createdAt.toLocaleString("ko-KR", { timeZone: "Asia/Seoul" })} (한국)`,
        `전체 가입자: ${total}명`,
        "",
        `관리자 화면: ${site}/admin/users/${user.id}`,
      ].join("\n"),
    );
    if (!sent) console.warn("[mail] signup notice skipped (MAIL binding or recipient missing)");
  })().catch((e) => console.error("[mail] signup notice failed", String((e as { code?: string })?.code ?? ""), String(e).slice(0, 200)));
  runAfterResponse(task);
  return task;
}
