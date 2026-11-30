/**
 * 외부 프롬프트 읽기 (순수 함수, 테스트 대상). total_plan.md 1.3·1.6.
 * 붙여넣은 텍스트가 원본 모델 형식인지 코드로 먼저 확인하고, 코드로 확실히 떼어낼 수 있는 부분(H3 소리·음악·대사,
 * 빈칸, 영상 길이, Wan 부정 프롬프트)은 코드가 뗀다. 나머지(동작·카메라 등 나누기)는 LLM이 한 번 읽는다.
 * 맞지 않는 자연어(요청·질문·대화)는 "이 모델 형식이 아니에요"로 거절한다 — 변환기를 만능 생성기로 쓰지 못하게.
 */
import type { FormatId } from "./formats";
import { IR_VERSION, type I2vIR } from "./ir";
import { NEGATIVE_MARK } from "@/lib/history";

export type ParsedSource = {
  /** LLM이 나눌 본문 (H3: 설명 필드, Wan: 한 단락) */
  body: string;
  sound: string;
  music: string;
  dialogue: { text: string; mode: "on_screen" | "voiceover" } | null;
  placeholder: boolean;
  endFrame: boolean;
  /** 텍스트에서 읽은 영상 길이(초). 없으면 null */
  duration: number | null;
};

const H3_FIELD = /integrated_multimodal_description\s*:/i;
const H3_ANY = /integrated_multimodal_description|overall_soundscape|non_diegetic_music|\[Shot \d+\]|<Picture \d+>/i;

const letters = (t: string) => t.match(/\p{L}/gu) ?? [];
/** 글자 중 라틴 문자 비율 (영어 단락인지) */
const latinRatio = (t: string) => {
  const ls = letters(t);
  if (!ls.length) return 0;
  return ls.filter((c) => /[A-Za-z]/.test(c)).length / ls.length;
};
const wordCount = (t: string) => t.split(/\s+/).filter((w) => /[A-Za-z]/.test(w)).length;

function field(text: string, name: string) {
  const m = new RegExp(`${name}\\s*:\\s*([\\s\\S]*?)(?=\\n\\s*\\n|\\n?\\s*(?:integrated_multimodal_description|overall_soundscape|non_diegetic_music)\\s*:|$)`, "i").exec(text);
  return m ? m[1].trim() : "";
}

/** 코드 확인: 원본 모델 형식처럼 생겼는지 (LLM이 한 번 더 본다) */
export function looksLikeFormat(format: FormatId, text: string, placeholder: string): boolean {
  const t = text.split(placeholder).join(" ").trim();
  if (format === "h3") return H3_FIELD.test(t) && wordCount(field(t, "integrated_multimodal_description")) >= 5;
  // Wan: 영어 한 단락(부정 프롬프트는 뒤에 따로 있을 수 있음), H3 구조 표기 없음
  const body = t.split(/\n\s*negative prompt\s*:/i)[0];
  return !H3_ANY.test(body) && latinRatio(body) >= 0.9 && wordCount(body) >= 6 && wordCount(body) <= 250;
}

export function parseSource(format: FormatId, text: string, placeholder: string): ParsedSource {
  const placeholderUsed = text.includes(placeholder);
  if (format === "wan") {
    const i = text.indexOf(NEGATIVE_MARK);
    const cut = i >= 0 ? text.slice(0, i) : text.split(/\n\s*negative prompt\s*:/i)[0];
    return { body: cut.trim(), sound: "", music: "", dialogue: null, placeholder: placeholderUsed, endFrame: false, duration: null };
  }
  const desc = field(text, "integrated_multimodal_description");
  const sound = field(text, "overall_soundscape");
  const musicRaw = field(text, "non_diegetic_music");
  const music = /^(n\/?a|none|no( background)? music|-)?\.?$/i.test(musicRaw) ? "" : musicRaw;
  // 대사: <d>[Language] …</d> 원문을 코드가 그대로 꺼낸다 (모델이 고치지 않게)
  const lines = [...desc.matchAll(/<d>\s*(?:\[[^\]]*\]\s*)?([\s\S]*?)<\/d>/gi)].map((m) => m[1].trim()).filter(Boolean);
  const dialogue = lines.length ? { text: lines.join(" "), mode: /off-screen voiceover/i.test(desc) ? ("voiceover" as const) : ("on_screen" as const) } : null;
  const endFrame = /Picture 2/.test(text);
  // 영상 길이: [0s-8s] 구간의 끝, 또는 시작·끝 정렬 문장의 끝 초
  const ends = [...desc.matchAll(/\[\d+(?:\.\d+)?s?\s*-\s*(\d+(?:\.\d+)?)s\]/gi)].map((m) => Number(m[1]));
  const fl = /aligns with the (\d+(?:\.\d+)?)-second mark/i.exec(text);
  const duration = ends.length ? Math.max(...ends) : fl ? Number(fl[1]) : null;
  return { body: desc, sound, music, dialogue, placeholder: placeholderUsed, endFrame, duration: duration && duration > 0 ? Math.round(duration) : null };
}

/** LLM이 나눈 항목 (system/prompts-convert.ts ConvertReadSchema와 같은 모양) */
export type ReadParts = {
  subject_noun: "woman" | "man" | "person" | "character" | "none";
  subject_ref: string;
  subject_detail: string;
  composition: string;
  location: string;
  lighting: string;
  look: string;
  scene_change: string;
  camera: string;
  actions: string[];
  key_action_index: number;
  voice: string;
};

/** H3 조립기가 기본으로 넣는 문장 (원본 사용자가 고른 스타일이 아니다) */
const DEFAULT_LOOK = /^(live-action|3d cg|illustrated in the same art style as <picture 1>)\.?$/i;
/** 조립기가 넣는 고정 문장: 동작으로 옮기지 않는다 */
const FIXED_SENTENCE =
  /^(?:the video continues directly from|everything else stays as in|the camera stays static|static shot, the camera stays fixed|only the people already in the frame appear|the background stays the same|the outfit stays the same|the shot ends on the final frame)/i;

/**
 * 붙여넣은 원본 → IR. 이미지가 없으므로 실사 사진으로 가정한다(안전 기준).
 * duration: 텍스트에서 읽은 길이, 없으면 대상 기본 길이 (길이 바꿈 안내가 엉뚱하게 뜨지 않게).
 * 읽을 동작이 하나도 없으면 null (호출 측이 형식 불일치로 거절).
 */
export function irFromRead(
  source: FormatId,
  parsed: ParsedSource,
  read: ReadParts,
  opts: { placeholder: string; duration: number; inputWasSuggestive: boolean; neutralized: boolean },
): I2vIR | null {
  const strip = (t: string) => t.split(opts.placeholder).join(" ").replace(/\s{2,}/g, " ").trim();
  const actions = read.actions.map(strip).filter((a) => a && !FIXED_SENTENCE.test(a) && !/^then\b[^.!?]*$/i.test(a) && /[A-Za-z]/.test(a));
  // 동작이 없으면 지어내지 않는다 → 형식 불일치로 거절
  if (!actions.length) return null;
  const key = parsed.placeholder ? actions.length - 1 : Math.min(Math.max(read.key_action_index, 0), actions.length - 1);
  const personCentric = read.subject_noun !== "none";
  const look = DEFAULT_LOOK.test(read.look.trim()) ? "" : read.look.trim();
  const camera = /\b(static|fixed)\b/i.test(read.camera) && !/\b(pan|push|pull|zoom|track|tilt|orbit|dolly|follow)/i.test(read.camera) ? "" : read.camera.trim();
  const hasScene = source === "h3" && [read.subject_detail, read.composition, read.location, read.lighting].some((x) => x.trim());
  return {
    v: IR_VERSION,
    mode: "i2v",
    source,
    subject: { noun: read.subject_noun, ref: read.subject_ref.trim(), detail: source === "h3" ? read.subject_detail.trim() : "" },
    scene: hasScene ? { composition: read.composition.trim(), location: read.location.trim(), lighting: read.lighting.trim() } : null,
    look,
    sceneChange: read.scene_change.trim(),
    camera,
    actions: actions.map((text) => ({ text })),
    keyAction: key,
    event: "",
    sound: parsed.sound,
    music: parsed.music,
    dialogue: parsed.dialogue ? { text: parsed.dialogue.text, at: -1, voice: read.voice.trim(), mode: parsed.dialogue.mode } : null,
    hold: { keepPose: false, frameExtension: "", keep: [], negativeTags: [] },
    ctx: {
      duration: parsed.duration ?? opts.duration,
      aspectRatio: "",
      pace: "normal",
      imageType: "photo",
      personCentric,
      keyMode: parsed.placeholder ? "placeholder" : "user",
      allowFrameExtension: false,
      gaze: "auto",
      endFrame: parsed.endFrame,
      inputWasSuggestive: opts.inputWasSuggestive,
      neutralized: opts.neutralized,
    },
  };
}
