import * as z from "zod";

/** 평가 카드 선택지 (화면 문구는 사전 result.feedback) */
export const RATINGS = ["good", "ok", "bad"] as const;
export type Rating = (typeof RATINGS)[number];

/** 평가별로 고를 수 있는 이유 */
export const FEEDBACK_TAGS: Record<Rating, readonly string[]> = {
  good: ["motion", "format", "detail", "fast"],
  ok: ["motion_off", "too_long", "too_short", "awkward"],
  bad: ["motion_off", "scene_changed", "wrong_format", "too_long", "blocked_wrongly"],
};

export const FEEDBACK_COMMENT_MAX = 500;

export const FeedbackBody = z.discriminatedUnion("kind", [
  z.object({ kind: z.literal("copy"), requestId: z.uuid() }).strict(),
  z
    .object({
      kind: z.literal("rate"),
      requestId: z.uuid(),
      rating: z.enum(RATINGS),
      tags: z.array(z.string().max(32)).max(6).default([]),
      comment: z.string().trim().max(FEEDBACK_COMMENT_MAX).default(""),
    })
    .strict()
    // 이유는 그 평가의 목록에 있는 것만
    .refine((b) => b.tags.every((t) => FEEDBACK_TAGS[b.rating].includes(t)), { path: ["tags"] }),
]);
