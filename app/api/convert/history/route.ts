import { getCurrentUser } from "@/lib/auth";
import { db } from "@/lib/db";
import { splitPrompt } from "@/lib/history";

/**
 * 내 변환 내역. ?id=요청ID 이면 한 건, 없으면 최근 30건 (본인 것, 성공한 것만).
 * 저장된 결과를 여는 것은 무료다 (다시 변환하지 않는다).
 */
export async function GET(request: Request) {
  const user = await getCurrentUser();
  if (!user) return Response.json({ ok: false, code: "LOGIN_REQUIRED" }, { status: 401 });
  const id = new URL(request.url).searchParams.get("id");
  const rows = await db.generationLog.findMany({
    where: { userId: user.id, mode: "convert", outcome: "ok", ...(id && { requestId: id }) },
    orderBy: { createdAt: "desc" },
    take: id ? 1 : 30,
    select: { requestId: true, createdAt: true, profile: true, sourceProfile: true, sourceRequestId: true, prompt: true, convert: true },
  });
  const items = rows.map((r) => {
    const c = (r.convert ?? {}) as { kind?: string; free?: boolean; excluded?: string[]; emptied?: string[] };
    return {
      id: r.requestId,
      createdAt: r.createdAt.toISOString(),
      target: r.profile,
      source: r.sourceProfile,
      sourceRequestId: r.sourceRequestId,
      kind: c.kind ?? "internal",
      free: !!c.free,
      excluded: c.excluded ?? [],
      emptied: c.emptied ?? [],
      ...splitPrompt(r.prompt ?? ""),
    };
  });
  const headers = { "Cache-Control": "private, no-store" };
  if (id && !items.length) return Response.json({ ok: false, code: "NOT_FOUND" }, { status: 404, headers });
  return Response.json({ ok: true, items }, { headers });
}
