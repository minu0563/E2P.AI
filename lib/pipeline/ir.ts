/**
 * i2v 모델 중립 구조 (IR, 순수 함수·타입, 테스트 대상).
 * 생성 때 모델 블록(JSON)에서 만들어 기록에 같이 저장하고, 변환은 저장된 IR만 쓴다(클라이언트가 보낸 IR은 받지 않는다).
 * 모델마다 블록 ↔ IR 두 함수와 지원 항목 목록을 둔다(formats/*). 모델끼리 일대일 변환기는 만들지 않는다.
 */
import * as z from "zod";
import type { Pace } from "@/lib/profile";
import type { AssembleContext, KeyActionMode } from "./assemble";

export const IR_VERSION = 1;

/** 변환 안내에 쓰는 IR 항목 (화면이 언어별 문구로 바꾼다) */
export const IR_FIELDS = [
  /** 장면·인물 묘사(복장·구도·장소·조명). 이미지에 보이는 것을 다시 쓰는 칸 */
  "scene_description",
  "actions",
  "scene_change",
  "camera",
  /** 사용자가 요청한 스타일·색감 */
  "look",
  "sound",
  "music",
  "dialogue",
  /** 렌즈 응시 */
  "gaze",
  /** 시작·끝 이미지(끝 프레임 도착) */
  "end_frame",
  /** 빈칸 뒤에 이어지는 동작 */
  "actions_after_placeholder",
] as const;
export type IrField = (typeof IR_FIELDS)[number];

const Noun = z.enum(["woman", "man", "person", "character", "none"]);

export const I2vIRSchema = z.object({
  v: z.literal(IR_VERSION),
  mode: z.literal("i2v"),
  /** 만든 형식 (h3 | wan) */
  source: z.string(),
  subject: z.object({
    /** 중심 인물 지칭어 (사람이 중심이 아니면 none) */
    noun: Noun,
    /** 짧은 지칭 ("the woman", "the red car"). 풍경이면 "" */
    ref: z.string(),
    /** 지칭어 뒤 복장·소품 서술 (H3만) */
    detail: z.string(),
  }),
  /** 이미지 장면 묘사 (H3만). 원본 형식에 없으면 null → 대상이 "이미지에서 그대로 이어짐"으로 쓴다 */
  scene: z.object({ composition: z.string(), location: z.string(), lighting: z.string() }).nullable(),
  /** 사용자가 요청한 스타일·색감 (H3 style, Wan look) */
  look: z.string(),
  sceneChange: z.string(),
  /** 카메라 문장. "" = 고정 카메라 */
  camera: z.string(),
  /** 순서대로 이어지는 동작 (H3는 구간 시간이 있다) */
  actions: z.array(z.object({ text: z.string(), start: z.number().optional(), end: z.number().optional() })).min(1).max(8),
  /** 핵심 동작 번호. 빈칸 모드면 빈칸이 이 동작 뒤에 들어간다 */
  keyAction: z.number().int(),
  /** 화면 미리보기용 한 줄 요약 */
  event: z.string(),
  sound: z.string(),
  music: z.string(),
  /** 대사 원문 (사용자 입력 그대로). 없으면 null */
  dialogue: z
    .object({ text: z.string(), at: z.number().int(), voice: z.string(), mode: z.enum(["on_screen", "voiceover"]) })
    .nullable(),
  /** 형식별 고정 조건 (원래 형식으로 되돌릴 때 그대로 쓰기 위해) */
  hold: z.object({
    keepPose: z.boolean(),
    frameExtension: z.string(),
    keep: z.array(z.string()),
    negativeTags: z.array(z.string()),
  }),
  ctx: z.object({
    duration: z.number(),
    aspectRatio: z.string(),
    pace: z.enum(["slow", "normal", "fast"]),
    imageType: z.enum(["photo", "illustration", "cgi"]),
    personCentric: z.boolean(),
    keyMode: z.enum(["user", "placeholder", "auto"]),
    allowFrameExtension: z.boolean(),
    gaze: z.enum(["auto", "camera"]),
    endFrame: z.boolean(),
    /** 출력 검사 기준 (생성 때 안전 판정 결과) */
    inputWasSuggestive: z.boolean(),
    neutralized: z.boolean(),
  }),
});
export type I2vIR = z.infer<typeof I2vIRSchema>;

/** IR의 조립 문맥 → 대상 형식의 AssembleContext (플레이스홀더·시간 표기·장면 서술은 대상 프로필 설정) */
export function irContext(
  ir: I2vIR,
  target: { placeholder: string; segment_render?: "sequential" | "timed"; scene_render?: "anchor" | "full" },
  duration = ir.ctx.duration,
): AssembleContext {
  return {
    endFrame: ir.ctx.endFrame,
    duration,
    aspectRatio: ir.ctx.aspectRatio,
    personCentric: ir.ctx.personCentric,
    imageType: ir.ctx.imageType,
    keyMode: ir.ctx.keyMode as KeyActionMode,
    placeholder: target.placeholder,
    pace: ir.ctx.pace as Pace,
    dialogue: ir.dialogue?.text ?? "",
    dialogueMode: ir.dialogue?.mode ?? "on_screen",
    allowFrameExtension: ir.ctx.allowFrameExtension,
    gaze: ir.ctx.gaze,
    segmentRender: target.segment_render ?? "sequential",
    // 원본에 장면 묘사가 없으면(예: Wan) 장면을 새로 지어내지 않고 "이미지에서 그대로 이어짐" 방식으로
    sceneRender: ir.scene ? (target.scene_render ?? "full") : "anchor",
  };
}

/** 생성 때 조립 문맥 + 안전 판정 → IR 문맥 */
export function irCtxFrom(ctx: AssembleContext, safety: { inputWasSuggestive: boolean; neutralized: boolean }): I2vIR["ctx"] {
  return {
    duration: ctx.duration,
    aspectRatio: ctx.aspectRatio,
    pace: ctx.pace ?? "normal",
    imageType: ctx.imageType,
    personCentric: ctx.personCentric,
    keyMode: ctx.keyMode,
    allowFrameExtension: !!ctx.allowFrameExtension,
    gaze: ctx.gaze ?? "auto",
    endFrame: !!ctx.endFrame,
    inputWasSuggestive: safety.inputWasSuggestive,
    neutralized: safety.neutralized,
  };
}

/** 이 IR에서 실제로 내용이 있는 항목 */
export function presentFields(ir: I2vIR): Set<IrField> {
  const s = new Set<IrField>(["actions"]);
  const has = (t?: string | null) => !!t && !!t.trim();
  if (ir.scene && (has(ir.scene.composition) || has(ir.scene.location) || has(ir.scene.lighting) || has(ir.subject.detail))) s.add("scene_description");
  if (has(ir.sceneChange)) s.add("scene_change");
  if (has(ir.camera)) s.add("camera");
  if (has(ir.look)) s.add("look");
  if (has(ir.sound)) s.add("sound");
  if (has(ir.music) && !/^(none|n\/?a|no( background)? music|없음|-)\.?$/i.test(ir.music.trim())) s.add("music");
  if (ir.dialogue && has(ir.dialogue.text)) s.add("dialogue");
  if (ir.ctx.gaze === "camera") s.add("gaze");
  if (ir.ctx.endFrame) s.add("end_frame");
  if (ir.ctx.keyMode === "placeholder" && ir.keyAction < ir.actions.length - 1) s.add("actions_after_placeholder");
  return s;
}

/** "the woman" → woman (H3 지칭어 목록 밖이면 사람 중심일 때 person, 아니면 none) */
export function nounFromRef(ref: string, personCentric: boolean): I2vIR["subject"]["noun"] {
  const t = ref.toLowerCase();
  if (/\b(woman|girl|lady)\b/.test(t)) return "woman";
  if (/\b(man|boy|guy)\b/.test(t)) return "man";
  if (/\bcharacter\b/.test(t)) return "character";
  if (/\b(person|people|figure)\b/.test(t)) return "person";
  return personCentric ? "person" : "none";
}

/** 동작이 max개보다 많으면 뒤쪽을 마지막 동작에 이어 붙인다 (핵심 동작 번호도 맞춘다) */
export function fitActions(actions: I2vIR["actions"], keyAction: number, max: number) {
  if (actions.length <= max) return { actions, keyAction: Math.min(Math.max(keyAction, 0), actions.length - 1) };
  const head = actions.slice(0, max - 1);
  const tail = actions.slice(max - 1);
  const end = (t: string) => {
    const s = t.trim();
    return /[.!?'"]$/.test(s) ? s : `${s}.`;
  };
  const merged = { text: tail.map((a) => end(a.text)).join(" "), start: tail[0].start, end: tail.at(-1)!.end };
  return { actions: [...head, merged], keyAction: Math.min(Math.max(keyAction, 0), max - 1) };
}

/** 사용자가 대상 형식에 더 넣을 수 있는 항목 (원본에 없을 때만 칸을 보여 준다) */
export type ExtraInputKey = "sound" | "music" | "dialogue";

/** 모델 모듈의 IR 부분: 지원 항목, 추가 입력 칸, 블록 ↔ IR */
export interface IrModule<B> {
  /** 이 형식이 출력에 쓰는 IR 항목 */
  fields: readonly IrField[];
  /** 원본에 없으면 사용자가 채울 수 있는 칸 (자유 서술 칸은 두지 않는다) */
  extraInputs: readonly ExtraInputKey[];
  /** 생성 결과 블록 → IR (생성 때 저장) */
  fromBlocks(b: B, ctx: AssembleContext, safety: { inputWasSuggestive: boolean; neutralized: boolean }): I2vIR;
  /** IR → 이 형식의 블록 (조립·출력 검사는 형식 묶음이 한다) */
  toBlocks(ir: I2vIR, duration: number): B;
}
