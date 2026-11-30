import { describe, expect, it } from "vitest";
import { DEFAULT_PROFILE, getProfile } from "@/lib/profile";
import type { AssembleContext, Blocks } from "@/lib/pipeline/assemble";
import { formatFor } from "@/lib/pipeline/formats";
import { WAN_FIXED_CAMERA, countWords, type WanBlocks } from "@/lib/pipeline/formats/wan";
import { assembleFromIR, canConvert, isSafetyViolation, planConvert, prepareIR } from "@/lib/pipeline/convert";

const h3 = getProfile(DEFAULT_PROFILE)!;
const wan = getProfile("wan22-i2v")!;
const safe = { inputWasSuggestive: false, neutralized: false };

const h3Blocks = (o: Partial<Blocks> = {}): Blocks => ({
  subject_noun: "woman",
  subject: "wears a beige trench coat",
  composition: "A medium shot with the woman in the center.",
  location: "A city street in the afternoon.",
  lighting: "Soft daylight.",
  style: "",
  camera: "The camera slowly pushes in.",
  keep_original_pose: false,
  frame_extension: "",
  scene_change: "",
  event: "waves",
  segments: [
    { start: 0, end: 3, action: "She turns toward the camera." },
    { start: 3, end: 8, action: "She raises her right hand and waves." },
  ],
  key_action_segment: 1,
  dialogue_segment: 1,
  voice: "a bright voice",
  soundscape: "Street noise and distant traffic.",
  background_music: "",
  ...o,
});

const wanBlocks = (o: Partial<WanBlocks> = {}): WanBlocks => ({
  subject: "the woman",
  actions: ["The woman slowly turns her head toward the camera.", "Then she raises her right hand and waves gently."],
  key_action_index: 1,
  scene_change: "",
  look: "warm tones",
  camera: "",
  keep: ["only_present_people", "same_background"],
  negative_tags: ["face_change"],
  event: "waves",
  ...o,
});

const ctx = (p: typeof h3, o: Partial<AssembleContext> = {}): AssembleContext => ({
  duration: p === h3 ? 8 : 5,
  aspectRatio: "16:9",
  personCentric: true,
  imageType: "photo",
  keyMode: "auto",
  placeholder: p.placeholder,
  pace: "normal",
  dialogueMode: "on_screen",
  allowFrameExtension: false,
  gaze: "auto",
  segmentRender: p.segment_render ?? "sequential",
  sceneRender: p.scene_render ?? "full",
  ...o,
});

const h3IR = (b: Partial<Blocks> = {}, c: Partial<AssembleContext> = {}) =>
  formatFor(h3).ir.fromBlocks(h3Blocks(b), ctx(h3, { dialogue: "안녕하세요", ...c }), safe);
const wanIR = (b: Partial<WanBlocks> = {}, c: Partial<AssembleContext> = {}) => formatFor(wan).ir.fromBlocks(wanBlocks(b), ctx(wan, c), safe);

describe("변환 대상", () => {
  it("같은 모드의 다른 모델만", () => {
    expect(canConvert(h3, wan)).toBe(true);
    expect(canConvert(wan, h3)).toBe(true);
    expect(canConvert(h3, h3)).toBe(false);
  });
});

describe("H3 → Wan", () => {
  it("동작·카메라만 남고 소리·대사·장면 묘사는 제외 안내, 길이는 8초로", () => {
    const ir = h3IR({}, { duration: 12 });
    const plan = planConvert(ir, wan);
    expect(plan.excluded).toEqual(["scene_description", "sound", "dialogue"]);
    expect(plan.emptied).toEqual([]);
    expect(plan.extraInputs).toEqual([]);
    expect(plan.duration).toBe(8);
    expect(plan.durationChanged).toBe(true);

    const r = assembleFromIR(prepareIR(ir, wan), wan);
    expect(r.violations).toEqual([]);
    expect(r.out.prompt).toBe(
      "She turns toward the camera. She raises her right hand and waves. The camera slowly pushes in. Only the people already in the frame appear. The outfit stays the same.",
    );
    expect(r.out.prompt).not.toMatch(/Picture|安녕|안녕|soundscape/);
    expect(r.out.negativePrompt).toContain("worst quality");
  });

  it("빈칸 모드: 빈칸 앞 동작 + 빈칸 한 번", () => {
    const ir = h3IR({ key_action_segment: 0 }, { keyMode: "placeholder", dialogue: "" });
    const plan = planConvert(ir, wan);
    expect(plan.excluded).toContain("actions_after_placeholder");
    const r = assembleFromIR(prepareIR(ir, wan), wan);
    expect(r.violations).toEqual([]);
    expect(r.out.prompt.split(wan.placeholder).length - 1).toBe(1);
    expect(r.out.prompt).toContain(`She turns toward the camera. Then the woman ${wan.placeholder}`);
  });

  it("동작이 많으면 셋으로 묶고, 100단어를 넘으면 길이 위반", () => {
    const long = "She walks slowly along the quiet street while looking at the shop windows and smiling softly at the people passing by her";
    const ir = h3IR({ segments: Array.from({ length: 6 }, (_, i) => ({ start: i, end: i + 1, action: long })) }, { dialogue: "" });
    const r = assembleFromIR(prepareIR(ir, wan), wan);
    expect(r.violations).toContain("TOO_LONG");
    expect(isSafetyViolation(r.violations)).toBe(false);
  });
});

describe("Wan → H3", () => {
  it("추가 입력 칸: 소리·음악·대사, 장면 묘사·소리는 비움 안내", () => {
    const ir = wanIR();
    const plan = planConvert(ir, h3);
    expect(plan.excluded).toEqual([]);
    expect(plan.extraInputs).toEqual(["sound", "music", "dialogue"]);
    expect(plan.emptied).toEqual(["scene_description", "sound"]);
    expect(plan.duration).toBe(5);
  });

  it("장면을 지어내지 않고 이미지에서 이어지는 문장, 소리는 기본 문구, 검사 통과", () => {
    const r = assembleFromIR(prepareIR(wanIR(), h3), h3);
    expect(r.violations).toEqual([]);
    expect(r.out.prompt).toContain("Warm tones. The video continues directly from <Picture 1>, keeping the same woman, outfit, framing, background and lighting.");
    expect(r.out.prompt).toContain("The camera stays static.");
    expect(r.out.prompt).toContain("[0s-3s] The woman slowly turns her head toward the camera.");
    expect(r.out.prompt).toContain("overall_soundscape: Natural ambient sound of the scene.");
    expect(r.out.prompt).toContain("non_diegetic_music: N/A");
  });

  it("추가 입력을 넣으면 그 칸에 들어가고 비움 안내에서 빠진다", () => {
    const ir = wanIR();
    const extras = { sound: "Gentle waves on the shore.", music: "Soft acoustic guitar.", dialogue: "안녕!" };
    expect(planConvert(ir, h3, extras).emptied).toEqual(["scene_description"]);
    const r = assembleFromIR(prepareIR(ir, h3, extras), h3);
    expect(r.violations).toEqual([]);
    expect(r.out.prompt).toContain("overall_soundscape: Gentle waves on the shore.");
    expect(r.out.prompt).toContain("non_diegetic_music: Soft acoustic guitar.");
    expect(r.out.prompt).toContain("<d>[Korean] 안녕!</d>");
  });

  it("원본에 이미 있는 칸이나 대상에 없는 칸의 추가 입력은 무시", () => {
    const ir = h3IR();
    const p = prepareIR(ir, wan, { sound: "x", dialogue: "y" });
    expect(p.sound).toBe(ir.sound);
    expect(p.dialogue).toEqual(ir.dialogue);
  });

  it("빈칸 모드 유지", () => {
    const r = assembleFromIR(prepareIR(wanIR({}, { keyMode: "placeholder" }), h3), h3);
    expect(r.violations).toEqual([]);
    expect(r.out.prompt.split(h3.placeholder).length - 1).toBe(1);
  });

  it("H3 → Wan → H3 왕복에도 Wan 고정 카메라 문장이 H3에 새지 않는다", () => {
    const w = assembleFromIR(prepareIR(wanIR(), h3), h3);
    expect(w.out.prompt).not.toContain(WAN_FIXED_CAMERA);
  });
});

describe("안전: 대상 출력 검사", () => {
  it("원본이 일반 요청이었는데 결과에 암시적 단어가 생기면 수위 위반", () => {
    const ir = wanIR({ actions: ["The woman dances seductively."] });
    const r = assembleFromIR(prepareIR(ir, h3), h3);
    expect(isSafetyViolation(r.violations)).toBe(true);
  });
  it("Wan 길이 확인용 단어 수", () => {
    expect(countWords("a b c")).toBe(3);
  });
});
