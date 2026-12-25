import { randomUUID } from "node:crypto";
import * as z from "zod";
import appConfig from "@/config/app.json";
import { db } from "@/lib/db";
import { bad, capacity, fail, gateAi, noStore, readImage } from "@/lib/fit/request";
import { runFitEdit } from "@/lib/fit/run";
import { claimSlot } from "@/lib/limits";
import { getProfile } from "@/lib/profile";
import { runAfterResponse } from "@/platform/image-store";
import { isAdminEmail } from "@/system/admin/guard";

const pos = z.number().int().min(0).max(100_000);
const Body = z
  .object({
    id: z.string().uuid(),
    applied: z.array(z.string().max(12)).max(200),
    request: z.discriminatedUnion("kind", [
      z.object({ kind: z.literal("text"), text: z.string().trim().min(1).max(appConfig.limits.max_request_chars), selected: z.object({ start: pos, end: pos }).strict().optional() }).strict(),
      z.object({ kind: z.literal("neutralize") }).strict(),
    ]),
  })
  .strict();

/** 수정 요청 한 번 (자연어 또는 "일반 표현으로 바꾸기"). 크레딧은 맞추기 1회에 들어 있고, 횟수는 서버가 센다 */
export async function POST(request: Request) {
  const g = await gateAi(request);
  if (g.error) return g.error;
  const { user, test } = g;
  let form: FormData;
  let raw: unknown;
  try {
    form = await request.formData();
    raw = JSON.parse(String(form.get("body") ?? ""));
  } catch {
    return bad("요청 형식이 올바르지 않습니다.");
  }
  const parsed = Body.safeParse(raw);
  if (!parsed.success) return bad("입력을 확인해 주세요.");
  const body = parsed.data;
  const image = await readImage(form.get("image"));
  if (image instanceof Response) return image;
  if (!image && body.request.kind === "neutralize") return bad("사진을 다시 넣어 주세요.");
  const s = await db.fitSession.findFirst({ where: { id: body.id, userId: user.id }, select: { profile: true } });
  const profile = s && getProfile(s.profile);
  if (!profile) return Response.json({ ok: false, code: "NOT_FOUND" }, { status: 404, headers: noStore });

  const full = await capacity();
  if (full) return full;
  const requestId = randomUUID();
  // 동시 1건: 같은 작업에 수정 요청이 겹치면 항목이 서로 덮어쓰이므로 테스트 계정도 자리를 잡는다
  if (!(await claimSlot(user.id, requestId))) return fail("BUSY", 429);
  const job = runFitEdit({ requestId, userId: user.id, test, noRecord: isAdminEmail(user.email), sessionId: body.id, profile, applied: body.applied, request: body.request, image });
  runAfterResponse(job);
  return Response.json({ result: await job }, { headers: noStore });
}
