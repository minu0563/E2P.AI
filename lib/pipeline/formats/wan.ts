/**
 * Wan 2.2 i2v 출력 형식 (순수 함수, 테스트 대상).
 * 영어 한 단락(움직임 + 카메라, 100단어 이하) + 영어 부정 프롬프트.
 * 이미지에 보이는 외형·배경은 다시 쓰지 않는다(공식 확장기 규칙). 소리·대사 없음.
 * 부정 프롬프트는 사용자 입력도 모델의 자유 서술도 받지 않는다: 고정 목록 + 코드가 정한 태그 문구만.
 * CFG 1(Lightning 등)에서는 부정 프롬프트가 효과가 없으므로 꼭 지킬 조건은 본문에 긍정문으로 넣는다.
 */
import * as z from "zod";
import { wanCameraSentence } from "@/lib/camera";
import type { Profile } from "@/lib/profile";
import { BODY_FOCUS, EXPLICIT, SUGGESTIVE, matchList } from "@/system/safety/keywords";
import { FACE_REQUEST, FACE_WORDS, FEET_WORDS, LEG_WORDS, STYLE_REQUEST, STYLE_WORDS } from "@/system/quality/words";
import { wanGenerationSystem } from "@/system/prompts-wan";
import type { AssembleContext, KeyActionMode, OutputViolation } from "../assemble";
import type { QualityWarning } from "../quality";
import { IR_VERSION, fitActions, irCtxFrom, nounFromRef, type I2vIR } from "../ir";
import type { Assembled, CheckArgs, OutputFormat, QualityArgs } from "./types";

export const WAN_KEEP = ["only_present_people", "same_background", "same_outfit"] as const;
export const WAN_NEGATIVE_TAGS = [
  "face_change",
  "extra_people",
  "camera_shake",
  "background_change",
  "flicker",
  "style_change",
  "fast_motion_blur",
] as const;

export const WanBlocksSchema = z.object({
  /** 움직이는 주체의 가장 짧은 지칭 ("the woman", "the red car"). 풍경이면 "" */
  subject: z.string(),
  /** 순서대로 이어지는 동작 문장 1~3개 */
  actions: z.array(z.string()).min(1).max(3),
  /** 주 동작 번호 (빈칸 모드면 빈칸이 들어갈 자리) */
  key_action_index: z.number().int(),
  /** 사용자가 배경·복장·조명 등 변경을 요청했을 때만 */
  scene_change: z.string(),
  /** 사용자가 조명·색감·스타일을 요청했을 때만 (쉼표로 나열한 짧은 용어) */
  look: z.string(),
  /** 사용자가 카메라를 요청했을 때만. 비우면 고정 카메라 */
  camera: z.string(),
  /** 본문에 긍정문으로 넣을 고정 조건 */
  keep: z.array(z.enum(WAN_KEEP)).max(3),
  /** 부정 프롬프트에 더할 항목 (정해진 목록 중) */
  negative_tags: z.array(z.enum(WAN_NEGATIVE_TAGS)).max(3),
  /** 화면 미리보기용 한 줄 요약 (프롬프트에는 넣지 않음) */
  event: z.string(),
});
export type WanBlocks = z.infer<typeof WanBlocksSchema>;
export const wanBlocksJsonSchema = z.toJSONSchema(WanBlocksSchema);

/** 공식 기본 부정 프롬프트(중국어 목록)의 항목을 영어로 옮긴 고정값 */
export const WAN_NEGATIVE_BASE = [
  "oversaturated colors",
  "overexposed",
  "static frame",
  "blurry details",
  "subtitles",
  "text overlay",
  "worst quality",
  "low quality",
  "JPEG artifacts",
  "deformed",
  "extra fingers",
  "poorly drawn hands",
  "poorly drawn face",
  "malformed limbs",
  "fused fingers",
  "frozen motion",
  "cluttered background",
  "three legs",
  "crowded background",
  "walking backwards",
];

const NEGATIVE_TAG_TEXT: Record<(typeof WAN_NEGATIVE_TAGS)[number], string> = {
  face_change: "face changing, identity drift",
  extra_people: "extra people appearing",
  camera_shake: "camera shake, jitter",
  background_change: "background changing, warping background",
  flicker: "flickering",
  style_change: "style change",
  fast_motion_blur: "heavy motion blur",
};

export const WAN_FIXED_CAMERA = "Static shot, the camera stays fixed.";

const sentence = (s: string) => {
  const t = s.trim().replace(/\s+/g, " ");
  if (!t) return "";
  const c = /^[a-z]/.test(t) ? t[0].toUpperCase() + t.slice(1) : t;
  return /[.!?'"]$/.test(c) ? c : `${c}.`;
};
const capitalize = (s: string) => (s ? s[0].toUpperCase() + s.slice(1) : s);

/** 모델이 남긴 H3 표기·라벨·시간 표기 지우기 */
const clean = (t: string) =>
  t
    .replace(/(?:\s+(?:in|from|of|as shown in))?\s*(?:<Picture \d+>|@image\d+)/gi, "")
    .replace(/\[Shot \d+\]\s*/gi, "")
    .replace(/\[\d+(?:\.\d+)?s?\s*-\s*\d+(?:\.\d+)?s\]\s*/gi, "")
    .replace(/^(?:camera|negative prompt|style|look)\s*:\s*/i, "")
    .replace(/\s+([.,])/g, "$1")
    .replace(/\s{2,}/g, " ")
    .trim();

export const countWords = (t: string) => t.split(/\s+/).filter((w) => /[A-Za-z0-9]/.test(w)).length;

function keepSentences(b: WanBlocks, ctx: AssembleContext): string[] {
  const out: string[] = [];
  const keep = new Set(b.keep);
  if (keep.has("only_present_people") && ctx.personCentric) out.push("Only the people already in the frame appear.");
  // 카메라가 움직이면(패닝 등) 화면 밖 배경이 새로 보이므로 "배경 그대로"는 넣지 않는다 (모순 방지)
  const cameraMoves = !!b.camera.trim() && !/\b(static|fixed)\b/i.test(b.camera);
  if (keep.has("same_background") && !b.scene_change.trim() && !cameraMoves) out.push("The background stays the same.");
  if (keep.has("same_outfit") && ctx.personCentric && !b.scene_change.trim()) out.push("The outfit stays the same.");
  return out;
}

export function assembleWan(b: WanBlocks, ctx: AssembleContext, profile: Pick<Profile, "max_words" | "negative_prompt">): Assembled {
  const cam = clean(b.camera);
  // 카메라는 카메라 문장 한 곳에서만: 동작 안의 "The camera …" 문장은 지운다
  const dropCam = (t: string) =>
    t
      .replace(/(?:^|(?<=[.!?]\s))The camera\b[^.!?]*[.!?]?/g, "")
      .replace(/\s{2,}/g, " ")
      .trim();
  let actions = b.actions.map((a) => sentence(dropCam(clean(a.split(ctx.placeholder).join(" "))))).filter(Boolean);
  if (ctx.keyMode === "placeholder") {
    // 빈칸은 코드가 정확히 한 번, 지원 동작 뒤에 넣는다 (모델이 쓴 주 동작은 버린다)
    const supporting = actions.slice(0, 1);
    const who = b.subject.trim().replace(/[.]$/, "");
    actions = [...supporting, `Then ${who ? `${who} ` : ""}${ctx.placeholder}`.trim()];
  }
  const camera = cam ? sentence(cam) : WAN_FIXED_CAMERA;
  const change = sentence(clean(b.scene_change));
  const look = clean(b.look).replace(/[.]$/, "");
  const keep = keepSentences(b, ctx);

  const build = (withLook: boolean, withKeep: boolean) =>
    [...actions, change, camera, ...(withKeep ? keep : []), withLook && look ? sentence(capitalize(look)) : ""].filter(Boolean).join(" ");
  const max = profile.max_words ?? 100;
  const words = (t: string) => countWords(t.split(ctx.placeholder).join(" "));
  // 길면 조명·스타일부터, 그다음 고정 문장을 줄인다. 그래도 길면 출력 검사가 재생성시킨다
  let prompt = build(true, true);
  if (words(prompt) > max) prompt = build(false, true);
  if (words(prompt) > max) prompt = build(false, false);

  if (!profile.negative_prompt) return { prompt };
  const extra = [...new Set(b.negative_tags)].map((t) => NEGATIVE_TAG_TEXT[t]);
  return { prompt, negativePrompt: [...WAN_NEGATIVE_BASE, ...extra].join(", ") };
}

export function checkWan(out: Assembled, args: CheckArgs, profile: Profile): OutputViolation[] {
  const v: OutputViolation[] = [];
  const { prompt } = out;
  const ph = profile.placeholder;
  const count = prompt.split(ph).length - 1;
  const body = prompt.split(ph).join(" ");
  if (!countWords(body)) v.push("EMPTY");
  if (/integrated_multimodal_description|overall_soundscape|non_diegetic_music|\[Shot \d|@image\d|\[(Reference|Core idea|Scene-by-scene)\]|^Forbidden:|^Negative prompt:/im.test(prompt)) {
    v.push("LEGACY_TOKEN");
  }
  if (/<\/?d>|\(S\d\)/.test(prompt)) v.push("DIALOGUE_UNEXPECTED");
  if (/<Picture \d+>|\bPicture \d\b/.test(prompt)) v.push("PICTURE_REF");
  if (args.mode === "placeholder" && count !== 1) v.push("PLACEHOLDER_MISSING");
  if (args.mode !== "placeholder" && count > 0) v.push("PLACEHOLDER_UNEXPECTED");
  // 안전 단어 검사는 본문과 부정 프롬프트 둘 다 (부정 프롬프트로 "빼는 척" 넣는 우회 방지)
  const text = [body, out.negativePrompt ?? ""].join("\n");
  if (matchList(text, EXPLICIT).length) v.push("EXPLICIT_OUTPUT");
  if (!args.inputWasSuggestive && matchList(text, SUGGESTIVE).length) v.push("ESCALATED");
  if (args.neutralized && matchList(text, BODY_FOCUS).length) v.push("BODY_FOCUS");
  if (countWords(body) > (profile.max_words ?? 100) || prompt.length > profile.max_output_chars) v.push("TOO_LONG");
  return v;
}

/** 이미지 분석 문장을 다섯 단어 이상 그대로 옮겼는지 (정적 재서술) */
function redescribes(text: string, facts: string[]) {
  const norm = (s: string) => s.toLowerCase().replace(/[^a-z0-9\s]/g, " ").split(/\s+/).filter(Boolean);
  const t = ` ${norm(text).join(" ")} `;
  for (const f of facts) {
    const w = norm(f);
    for (let i = 0; i + 5 <= w.length; i++) if (t.includes(` ${w.slice(i, i + 5).join(" ")} `)) return true;
  }
  return false;
}

export function qualityWan(b: WanBlocks, ctx: AssembleContext, args: QualityArgs): QualityWarning[] {
  const w: QualityWarning[] = [];
  const user = args.userTexts.filter(Boolean).join("\n");
  const written = [b.subject, ...b.actions, b.scene_change, b.look, b.camera].join(" ");
  if (!FACE_REQUEST.test(user) && FACE_WORDS.test(written)) w.push("FACE_LEAK");
  if (ctx.imageType === "photo" && !STYLE_REQUEST.test(user)) {
    const facts = args.imageFacts.join(" ").toLowerCase();
    const hits = [...written.matchAll(new RegExp(STYLE_WORDS.source, "gi"))].map((m) => m[0].toLowerCase());
    if (hits.some((h) => !facts.includes(h))) w.push("STYLE_LEAK");
  }
  if (ctx.personCentric && !ctx.allowFrameExtension) {
    const hidden = args.notVisibleBodyParts.map((p) => p.toLowerCase());
    const body = b.actions.join(" ");
    if ((hidden.includes("legs") && LEG_WORDS.test(body)) || (hidden.includes("feet") && FEET_WORDS.test(body))) w.push("OFF_FRAME_BODY");
  }
  // 5초 기준 동작 2개 (빠름은 3개)까지. 더 많으면 뭉개지거나 잘린다
  const limit = ctx.pace === "fast" || ctx.duration >= 7 ? 3 : 2;
  const count = b.actions.join(" ").split(/[.!?]+/).filter((s) => s.trim()).length;
  if (count > limit) w.push("TOO_MANY_ACTIONS");
  if (redescribes(b.actions.join(" "), args.imageFacts)) w.push("STATIC_REDESCRIBE");
  return w;
}

export function wanFormat(profile: Profile): OutputFormat<WanBlocks> {
  return {
    id: "wan",
    schema: WanBlocksSchema,
    jsonSchema: wanBlocksJsonSchema,
    system: (guide) => wanGenerationSystem(guide),
    cameraSentence: wanCameraSentence,
    withCamera: (b, camera) => ({ ...b, camera }),
    assemble: (b, ctx) => assembleWan(b, ctx, profile),
    check: (out, args) => checkWan(out, args, profile),
    quality: qualityWan,
    filled: (b, facts, keyMode: KeyActionMode) => ({
      appearance: facts.appearance,
      ...(keyMode === "auto" && { key_action: b.event }),
      camera: b.camera || "고정 카메라",
      ...(b.look && { lighting: b.look }),
    }),
    ir: {
      fields: ["actions", "scene_change", "camera", "look"],
      extraInputs: [],
      fromBlocks: (b, ctx, safety) => {
        const ph = ctx.keyMode === "placeholder";
        return {
          v: IR_VERSION,
          mode: "i2v",
          source: "wan",
          subject: { noun: nounFromRef(b.subject, ctx.personCentric), ref: b.subject, detail: "" },
          // Wan은 이미지에 보이는 장면을 다시 쓰지 않는다
          scene: null,
          look: b.look,
          sceneChange: b.scene_change,
          camera: b.camera,
          // 빈칸 모드: 실제로 나가는 것은 지원 동작 하나 + 빈칸 (assembleWan과 같게)
          actions: (ph ? b.actions.slice(0, 1) : b.actions).map((text) => ({ text })),
          keyAction: ph ? 0 : b.key_action_index,
          event: b.event,
          sound: "",
          music: "",
          dialogue: null,
          hold: { keepPose: false, frameExtension: "", keep: [...b.keep], negativeTags: [...b.negative_tags] },
          ctx: irCtxFrom(ctx, safety),
        };
      },
      toBlocks: (ir: I2vIR) => {
        const ph = ir.ctx.keyMode === "placeholder";
        const end = (t: string) => (/[.!?'"]$/.test(t.trim()) ? t.trim() : `${t.trim()}.`);
        // 빈칸 모드: 빈칸 앞 동작을 한 문장 묶음으로 (Wan은 빈칸을 끝에 한 번만 넣는다)
        const fit = ph
          ? { actions: [{ text: ir.actions.slice(0, Math.max(ir.keyAction, 0) + 1).map((a) => end(a.text)).join(" ") }], keyAction: 0 }
          : fitActions(ir.actions, ir.keyAction, 3);
        const keep = (ir.source === "wan" ? ir.hold.keep : WAN_KEEP).filter((k): k is (typeof WAN_KEEP)[number] =>
          (WAN_KEEP as readonly string[]).includes(k),
        );
        const tags = ir.hold.negativeTags.filter((t): t is (typeof WAN_NEGATIVE_TAGS)[number] =>
          (WAN_NEGATIVE_TAGS as readonly string[]).includes(t),
        );
        return {
          subject: ir.subject.ref || (ir.subject.noun === "none" ? "" : `the ${ir.subject.noun}`),
          actions: fit.actions.map((a) => a.text),
          key_action_index: fit.keyAction,
          scene_change: ir.sceneChange,
          look: ir.look,
          camera: ir.camera,
          keep: keep.slice(0, 3),
          negative_tags: tags.slice(0, 3),
          event: ir.event,
        };
      },
    },
  };
}
