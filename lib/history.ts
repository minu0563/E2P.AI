import type { FieldKey, Pace } from "@/lib/profile";
import type { CameraPreset } from "@/lib/camera";

/** 생성기가 아닌 기록 (변환기, 사진에 맞추기와 그 수정 요청) */
export const OTHER_MODES = ["convert", "fit", "fit_edit"];

/** 생성 당시 입력값 (GenerationLog.input). 클라이언트에서도 쓰는 타입 */
export type HistoryInput = {
  /** 대상 모델 프로필 (예전 기록에는 없음 → H3) */
  profile?: string;
  inputMode: "natural" | "fields";
  request: string;
  fields: Partial<Record<FieldKey, string>>;
  placeholder: boolean;
  duration: number;
  aspectRatio: string;
  pace: Pace;
  /** 연출 설정 (예전 기록에는 없음) */
  camera?: CameraPreset;
  gaze?: "auto" | "camera";
  dialogueMode?: "on_screen" | "voiceover";
  /** 이미지 장수: single = 한 장, start_end = 시작·끝 두 장 (이미지는 저장하지 않으므로 다시 불러오면 다시 올려야 함) */
  frames?: "single" | "start_end";
  /** 로그인 없는 체험: 생성 전에 동의한 약관 버전 (동의 시각 = 기록 시각) */
  guestConsent?: string;
};

export type HistoryItem = {
  id: string;
  createdAt: string;
  outcome: string;
  requestText: string;
  prompt: string | null;
  input: HistoryInput | null;
};

/** 기록에는 본문과 부정 프롬프트를 한 칸에 저장한다 (DB 변경 없이). 불러올 때 나눈다 */
export const NEGATIVE_MARK = "\n\nNegative prompt: ";

export function joinPrompt(prompt: string, negative?: string) {
  return negative ? `${prompt}${NEGATIVE_MARK}${negative}` : prompt;
}

export function splitPrompt(saved: string): { prompt: string; negativePrompt?: string } {
  const i = saved.indexOf(NEGATIVE_MARK);
  return i < 0 ? { prompt: saved } : { prompt: saved.slice(0, i), negativePrompt: saved.slice(i + NEGATIVE_MARK.length) };
}
