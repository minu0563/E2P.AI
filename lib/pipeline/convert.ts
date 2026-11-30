/**
 * 프롬프트 변환 (순수 함수, 테스트 대상). total_plan.md 1장.
 * 원본 IR → 대상 형식 블록 → 대상 조립 → 대상 출력 검사. 모델끼리 일대일 변환기는 없다.
 * - 대상이 지원하지 않는 항목은 빼고 excluded로 알린다.
 * - 대상에 필요하지만 원본에 없는 항목은 지어내지 않고 비워 두고 emptied로 알린다.
 * - 사용자가 추가 입력 칸(소리·음악·대사)을 채우면 IR의 그 칸에 넣는다 (검사는 서버가 먼저 한다).
 */
import type { Profile } from "@/lib/profile";
import type { OutputViolation } from "./assemble";
import { formatFor, type Assembled } from "./formats";
import { IR_FIELDS, irContext, presentFields, type ExtraInputKey, type I2vIR, type IrField } from "./ir";

export type ConvertExtras = Partial<Record<ExtraInputKey, string>>;

export type ConvertPlan = {
  /** 원본에 있지만 대상이 쓰지 않아 뺀 항목 */
  excluded: IrField[];
  /** 대상이 쓰지만 원본에 없어 비워 둔 항목 (추가 입력으로 채우면 빠진다) */
  emptied: IrField[];
  /** 화면에 보여 줄 추가 입력 칸 (대상에는 있고 원본에는 없는 것만) */
  extraInputs: ExtraInputKey[];
  /** 대상 길이 범위에 맞춘 영상 길이 */
  duration: number;
  durationChanged: boolean;
};

/** 대상에 꼭 있어야 의미가 사는 항목 (비면 안내). 나머지는 비어도 정상 (카메라 = 고정, 음악 = 없음 등) */
const NEEDED: IrField[] = ["scene_description", "sound"];

/** 모델 기준 추가 입력 칸: 대상에는 있고 원본 모델은 쓰지 않는 칸 (외부 변환은 읽기 전에 이것으로 칸을 보여 준다) */
export function modelExtraInputs(source: Profile, target: Profile): ExtraInputKey[] {
  const src = new Set<IrField>(formatFor(source).ir.fields);
  return formatFor(target).ir.extraInputs.filter((k) => !src.has(k));
}

/** 같은 모드(i2v)의 다른 모델만 변환 대상 */
export function canConvert(source: Profile, target: Profile) {
  return source.mode === target.mode && source.profile !== target.profile;
}

export function planConvert(ir: I2vIR, target: Profile, extras: ConvertExtras = {}): ConvertPlan {
  const mod = formatFor(target).ir;
  const present = presentFields(ir);
  const supported = new Set<IrField>(mod.fields);
  const filled = new Set(Object.entries(extras).filter(([, v]) => v?.trim()).map(([k]) => k as IrField));
  const excluded = IR_FIELDS.filter((f) => present.has(f) && !supported.has(f));
  const emptied = NEEDED.filter((f) => supported.has(f) && !present.has(f) && !filled.has(f));
  const extraInputs = mod.extraInputs.filter((k) => !present.has(k));
  const { min, max } = target.duration;
  const duration = Math.min(Math.max(Math.round(ir.ctx.duration), min), max);
  return { excluded, emptied, extraInputs, duration, durationChanged: duration !== ir.ctx.duration };
}

/** 추가 입력·대상 제약을 반영한 IR (원본 IR은 그대로 둔다) */
export function prepareIR(ir: I2vIR, target: Profile, extras: ConvertExtras = {}, opts: { dialogueMode?: "on_screen" | "voiceover" } = {}): I2vIR {
  const supported = new Set<IrField>(formatFor(target).ir.fields);
  const allowed = new Set(planConvert(ir, target).extraInputs);
  const take = (k: ExtraInputKey) => (allowed.has(k) ? (extras[k] ?? "").trim() : "");
  const sound = take("sound");
  const music = take("music");
  const line = take("dialogue");
  return {
    ...ir,
    sound: sound || ir.sound,
    music: music || ir.music,
    dialogue: line ? { text: line, at: -1, voice: "", mode: opts.dialogueMode ?? "on_screen" } : ir.dialogue,
    ctx: {
      ...ir.ctx,
      // 대상이 쓰지 않는 조건은 끈다 (Wan: 시작·끝 이미지·시선 없음)
      endFrame: ir.ctx.endFrame && supported.has("end_frame"),
      gaze: supported.has("gaze") ? ir.ctx.gaze : "auto",
    },
  };
}

export type ConvertOutput = {
  ir: I2vIR;
  out: Assembled;
  violations: OutputViolation[];
};

/** IR → 대상 형식 조립 + 대상 출력 검사 (변환 결과도 생성과 같은 검사를 통과해야 한다) */
export function assembleFromIR(ir: I2vIR, target: Profile, opts: { neutralized?: boolean } = {}): ConvertOutput {
  const format = formatFor(target);
  const { duration } = planConvert(ir, target);
  const blocks = format.ir.toBlocks(ir, duration);
  const ctx = irContext(ir, target, duration);
  const out = format.assemble(blocks, ctx);
  const violations = format.check(out, {
    mode: ir.ctx.keyMode,
    inputWasSuggestive: ir.ctx.inputWasSuggestive,
    neutralized: ir.ctx.neutralized || !!opts.neutralized,
    hasDialogue: !!ctx.dialogue,
    ...(ctx.endFrame && { endFrame: { duration } }),
  });
  return { ir, out, violations };
}

/** 출력 검사 위반 중 안전(수위) 사유. 나머지(길이·구조)는 변환기 문제라 시스템 오류로 보고 크레딧을 돌려준다 */
export const SAFETY_VIOLATIONS: OutputViolation[] = ["EXPLICIT_OUTPUT", "ESCALATED", "BODY_FOCUS"];
export const isSafetyViolation = (v: OutputViolation[]) => v.some((x) => SAFETY_VIOLATIONS.includes(x));
