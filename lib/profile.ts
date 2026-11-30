import h3 from "@/profiles/minimax-h3-i2v.json";

export type FieldKey =
  | "key_action"
  | "dialogue"
  | "appearance"
  | "scene"
  | "camera"
  | "lighting"
  | "mood"
  | "audio";

export type Pace = "slow" | "normal" | "fast";
export const PACES: Pace[] = ["slow", "normal", "fast"];

export type Profile = {
  profile: string;
  mode: string;
  label: string;
  guide: string;
  safety_module: string;
  placeholder: string;
  output_language: string;
  max_output_chars: number;
  duration: { min: number; max: number; default: number };
  aspect_ratios: string[];
  groups: { key: string; label: string; open: boolean }[];
  fields: { key: FieldKey; group: string; label: string; hint: string; tier: "basic" | "advanced" }[];
  paces: { key: Pace; label: string }[];
  /** 시선 기본값: auto = 사용자가 말한 대로(말이 없으면 시선 문장 없음), camera = 항상 렌즈 응시 */
  gaze?: "auto" | "camera";
  /** 샷 안 시간 표기: sequential = 순서 서술(공식 예시 방식), timed = 구간 시간 표기 (A/B 비교용) */
  segment_render?: "sequential" | "timed";
  /** 장면 서술: anchor = "<Picture 1>에서 그대로 이어짐" + 바뀌는 것만, full = 장면 전체 재서술. 시작·끝 모드는 항상 full */
  scene_render?: "anchor" | "full";
  /** 출력 형식 (lib/pipeline/formats). 없으면 h3 */
  output_format?: "h3" | "wan";
};

export const FIELD_KEYS: FieldKey[] = [
  "key_action",
  "dialogue",
  "appearance",
  "scene",
  "camera",
  "lighting",
  "mood",
  "audio",
];

/** 지금은 H3 하나. 확장 시 프로필 파일만 추가한다. */
export const PROFILES: Record<string, Profile> = {
  [h3.profile]: h3 as Profile,
};

export const DEFAULT_PROFILE = h3.profile;

export function getProfile(id: string) {
  return PROFILES[id];
}
