import * as z from "zod";
import appConfig from "@/config/app.json";

const extra = z.string().max(appConfig.limits.max_field_chars).optional();

/**
 * 변환 요청 본문. 모르는 키는 거절한다(strict) — 클라이언트가 IR·블록·결과를 보내는 경로를 두지 않는다
 * (검사 없는 경로 우회 방지, total_plan.md 1.3).
 * - internal: 요청 ID만 받고 서버가 저장된 IR을 찾는다.
 * - external: 원본 모델 + 붙여 넣은 원본 형식 텍스트 (서버가 형식 확인·안전 검사·읽기를 한다).
 */
export const ConvertBody = z
  .object({
    source: z.discriminatedUnion("kind", [
      z.object({ kind: z.literal("internal"), requestId: z.string().uuid() }).strict(),
      z
        .object({
          kind: z.literal("external"),
          profile: z.string().max(64),
          text: z.string().trim().min(1).max(appConfig.limits.max_convert_chars),
        })
        .strict(),
    ]),
    target: z.string().max(64),
    extras: z.object({ sound: extra, music: extra, dialogue: extra }).strict().default({}),
    dialogueMode: z.enum(["on_screen", "voiceover"]).optional(),
  })
  .strict();
