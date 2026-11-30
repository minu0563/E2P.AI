import h3 from "@/profiles/minimax-h3-i2v.json";
import wan from "@/profiles/wan22-i2v.json";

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
  /** 본문 단어 수 상한 (플레이스홀더 제외). Wan 공식 확장기 기준 100 */
  max_words?: number;
  /** 부정 프롬프트 블록을 같이 내는지 */
  negative_prompt?: boolean;
  /** 시작·끝 이미지 모드 지원 (없으면 지원) */
  start_end?: boolean;
  /** 결과 화면 안내용 기본 fps (Wan I2V-A14B 16fps) */
  fps?: number;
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

/** 대상 모델 프로필. 확장 시 프로필 파일만 추가한다. */
export const PROFILES: Record<string, Profile> = {
  [h3.profile]: h3 as Profile,
  [wan.profile]: wan as Profile,
};

export const DEFAULT_PROFILE = h3.profile;

/** 생성기 주소의 모델 이름 (/generate/h3, /generate/wan) → 프로필 */
export const MODEL_SLUGS = { h3: h3.profile, wan: wan.profile } as const;
export type ModelSlug = keyof typeof MODEL_SLUGS;
export const isModelSlug = (v: unknown): v is ModelSlug => typeof v === "string" && v in MODEL_SLUGS;
export const slugFor = (profileId: string): ModelSlug =>
  (Object.entries(MODEL_SLUGS).find(([, id]) => id === profileId)?.[0] as ModelSlug | undefined) ?? "h3";
/** 마지막으로 쓴 모델을 기억하는 쿠키 (/generate가 이 모델로 보낸다) */
export const MODEL_COOKIE = "gen_model";

export function getProfile(id: string) {
  return PROFILES[id];
}
