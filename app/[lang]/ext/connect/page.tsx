import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { getCurrentUser, hasCurrentConsent } from "@/lib/auth";
import { isAllowedExtension, isChallenge, isState } from "@/lib/ext-auth";
import { getLocale } from "@/lib/i18n";
import { ConnectButtons } from "./connect-buttons";

export const metadata: Metadata = { title: "Connect extension", robots: { index: false, follow: false } };

const T = {
  ko: {
    title: "E2P.AI 익스텐션 연결",
    body: "크롬 익스텐션에서 이 계정으로 프롬프트를 만들 수 있게 연결합니다. 크레딧·기록은 웹과 같이 씁니다.",
    account: "연결할 계정",
    connect: "연결",
    cancel: "취소",
    invalid: "연결 요청이 올바르지 않습니다. 익스텐션에서 다시 시도해 주세요.",
    error: "연결하지 못했습니다. 잠시 후 다시 시도해 주세요.",
    noExt: "익스텐션을 찾지 못했습니다. 크롬 익스텐션의 [계정 연결]에서 다시 시도해 주세요.",
    done: "연결했습니다. 이 탭은 곧 닫힙니다.",
    cancelled: "연결을 취소했습니다. 이 탭은 닫아도 됩니다.",
  },
  en: {
    title: "Connect the E2P.AI extension",
    body: "Lets the Chrome extension make prompts with this account. Credits and history are shared with the website.",
    account: "Account",
    connect: "Connect",
    cancel: "Cancel",
    invalid: "This connection request isn't valid. Please try again from the extension.",
    error: "Couldn't connect. Please try again in a moment.",
    noExt: "Couldn't find the extension. Please try again from Connect in the Chrome extension.",
    done: "Connected. This tab will close shortly.",
    cancelled: "Cancelled. You can close this tab.",
  },
};

/**
 * 익스텐션 계정 연결 화면 (익스텐션이 일반 탭으로 연다). lib/ext-auth.ts 참고.
 * 로그인 전이면 로그인 화면으로 보냈다가 이 주소로 돌아온다.
 */
export default async function ExtConnectPage({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const t = T[(await getLocale()) === "ko" ? "ko" : "en"];
  const { ext, challenge, state } = await searchParams;
  const valid = isAllowedExtension(typeof ext === "string" ? ext : null) && isChallenge(challenge) && isState(state);
  if (!valid) {
    return (
      <main className="mx-auto max-w-sm px-4 py-20 text-center text-sm text-danger">
        <p role="alert">{t.invalid}</p>
      </main>
    );
  }
  const extId = ext as string;
  const ch = challenge as string;
  const st = state as string;
  const user = await getCurrentUser();
  if (!user || !(await hasCurrentConsent(user.id))) {
    const back = `/ext/connect?ext=${extId}&challenge=${ch}&state=${st}`;
    redirect(`/login?next=${encodeURIComponent(back)}`);
  }
  return (
    <main className="mx-auto flex min-h-[calc(100vh-3.5rem)] max-w-sm flex-col justify-center px-4 py-16">
      <h1 className="text-xl font-semibold tracking-tight">{t.title}</h1>
      <p className="mt-3 text-sm text-muted">{t.body}</p>
      <div className="mt-6 rounded-md border border-border bg-surface px-4 py-3 text-sm">
        <p className="text-xs text-faint">{t.account}</p>
        <p className="mt-0.5 font-medium">{user.email}</p>
      </div>
      <ConnectButtons ext={extId} challenge={ch} state={st} t={t} />
    </main>
  );
}
