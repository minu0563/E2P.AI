/**
 * 대상 모델별 출력 형식 (작성 지시 · 블록 스키마 · 조립 · 출력 검사 · 품질 검사).
 * 파이프라인(분석 → 안전 판정 → 작성 → 조립 → 검사)은 하나이고, 모델마다 이 묶음만 다르다.
 */
import type * as z from "zod";
import type { CameraPreset } from "@/lib/camera";
import type { AssembleContext, Fields, KeyActionMode, OutputViolation } from "../assemble";
import type { QualityWarning } from "../quality";
import type { IrModule } from "../ir";

export type FormatId = "h3" | "wan";

/** 조립 결과: 본문 + (형식이 쓰면) 부정 프롬프트 */
export type Assembled = { prompt: string; negativePrompt?: string };

export type CheckArgs = {
  mode: KeyActionMode;
  inputWasSuggestive: boolean;
  neutralized?: boolean;
  hasDialogue?: boolean;
  endFrame?: { duration: number };
};

export type QualityArgs = {
  userTexts: string[];
  notVisibleBodyParts: string[];
  imageFacts: string[];
};

export interface OutputFormat<B = unknown> {
  id: FormatId;
  schema: z.ZodType<B>;
  jsonSchema: Record<string, unknown>;
  /** 생성 모델 시스템 프롬프트 (서비스 규칙 + 출력 형식 + 가이드) */
  system(guide: string, opts: { startEnd?: boolean }): string;
  /** 카메라 프리셋 → 이 모델의 카메라 문장 (auto면 null) */
  cameraSentence(p: CameraPreset): string | null;
  /** 프리셋 카메라 문장으로 모델 결과를 덮어쓴다 */
  withCamera(blocks: B, sentence: string): B;
  assemble(blocks: B, ctx: AssembleContext): Assembled;
  check(out: Assembled, args: CheckArgs): OutputViolation[];
  quality(blocks: B, ctx: AssembleContext, args: QualityArgs): QualityWarning[];
  /** 항목별 입력 칸 회색 미리보기 값 */
  filled(blocks: B, facts: { appearance: string }, keyMode: KeyActionMode): Partial<Fields>;
  /** 모델 중립 구조(IR) 변환: 지원 항목·추가 입력 칸·블록 ↔ IR */
  ir: IrModule<B>;
}
