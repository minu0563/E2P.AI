import { getBearerUser } from "@/lib/auth";
import { extPreflight, extRoute } from "@/lib/ext-route";
import { handleGenerate } from "@/lib/generate-request";
import { BLOCK_MESSAGES } from "@/lib/safety/messages";

/** 익스텐션 생성 요청 (Bearer 토큰). 검사·처리는 웹과 같은 handleGenerate, 자연어 + 이미지 한 장만 */
export async function POST(request: Request) {
  return extRoute(request, async () => {
    const user = await getBearerUser(request);
    if (!user) return Response.json({ ok: false, code: "LOGIN_REQUIRED", message: BLOCK_MESSAGES.LOGIN_REQUIRED }, { status: 401 });
    return handleGenerate(request, user, { naturalOnly: true, client: "extension" });
  });
}

export const OPTIONS = extPreflight;
