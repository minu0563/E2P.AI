import { revokeBearer } from "@/lib/auth";
import { extPreflight, extRoute } from "@/lib/ext-route";

/** 익스텐션 연결 끊기 (그 토큰의 세션만 삭제) */
export async function POST(request: Request) {
  return extRoute(request, async () => {
    await revokeBearer(request);
    return Response.json({ ok: true });
  });
}

export const OPTIONS = extPreflight;
