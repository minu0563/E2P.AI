import { describe, expect, it } from "vitest";
import { DEFAULT_PROFILE, getProfile } from "@/lib/profile";
import type { AssembleContext, Blocks } from "@/lib/pipeline/assemble";
import { formatFor } from "@/lib/pipeline/formats";
import type { WanBlocks } from "@/lib/pipeline/formats/wan";
import { I2vIRSchema, fitActions, irContext, nounFromRef, presentFields } from "@/lib/pipeline/ir";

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
  camera: "",
  keep_original_pose: false,
  frame_extension: "",
  scene_change: "",
  event: "waves",
  segments: [
    { start: 0, end: 3, action: "She turns toward the camera." },
    { start: 3, end: 8, action: "She raises her right hand and waves." },
  ],
  key_action_segment: 1,
  dialogue_segment: -1,
  voice: "",
  soundscape: "Street noise.",
  background_music: "",
  ...o,
});

const wanBlocks = (o: Partial<WanBlocks> = {}): WanBlocks => ({
  subject: "the woman",
  actions: ["The woman slowly turns her head toward the camera.", "Then she raises her right hand and waves gently."],
  key_action_index: 1,
  scene_change: "",
  look: "",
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

/** 블록 → IR → 블록으로 되돌려 조립한 결과가 원래 조립 결과와 같은지 */
function roundTrip(p: typeof h3, blocks: unknown, c: AssembleContext) {
  const f = formatFor(p);
  const ir = f.ir.fromBlocks(blocks, c, safe);
  expect(I2vIRSchema.parse(ir)).toEqual(ir);
  const back = f.ir.toBlocks(ir, c.duration);
  return { before: f.assemble(blocks, c), after: f.assemble(back, irContext(ir, p)) };
}

describe("IR 왕복: 결과 문자열이 그대로", () => {
  const h3Cases: [string, Partial<Blocks>, Partial<AssembleContext>][] = [
    ["기본", {}, {}],
    ["빈칸 모드", {}, { keyMode: "placeholder" }],
    ["대사", { dialogue_segment: 1, voice: "a soft voice" }, { dialogue: "안녕하세요" }],
    ["보이스오버", {}, { dialogue: "Hello", dialogueMode: "voiceover" }],
    ["시작·끝", {}, { endFrame: true }],
    ["카메라·변경·스타일·음악", { camera: "The camera slowly pushes in.", scene_change: "The street turns into a beach.", style: "Anime style", background_music: "Soft piano." }, {}],
    ["자세 유지·프레임 확장·시선", { keep_original_pose: true, frame_extension: "The frame widens to show her shoes." }, { allowFrameExtension: true, gaze: "camera" }],
    ["빠름", {}, { pace: "fast" }],
    ["일러스트, 인물 아님", { subject_noun: "none", subject: "a red car" }, { imageType: "illustration", personCentric: false }],
  ];
  for (const [name, b, c] of h3Cases) {
    it(`H3: ${name}`, () => {
      const { before, after } = roundTrip(h3, h3Blocks(b), ctx(h3, c));
      expect(after).toEqual(before);
    });
  }

  const wanCases: [string, Partial<WanBlocks>, Partial<AssembleContext>][] = [
    ["기본", {}, {}],
    ["빈칸 모드", {}, { keyMode: "placeholder" }],
    ["카메라·스타일·변경", { camera: "The camera pans left.", look: "warm tones", scene_change: "Snow begins to fall." }, {}],
    ["동작 셋·태그 없음", { actions: ["A.", "B.", "C."], key_action_index: 2, keep: [], negative_tags: [] }, { pace: "fast" }],
  ];
  for (const [name, b, c] of wanCases) {
    it(`Wan: ${name}`, () => {
      const { before, after } = roundTrip(wan, wanBlocks(b), ctx(wan, c));
      expect(after).toEqual(before);
    });
  }
});

describe("IR 도우미", () => {
  it("동작이 많으면 뒤쪽을 마지막에 이어 붙인다", () => {
    const r = fitActions([{ text: "A" }, { text: "B." }, { text: "C" }, { text: "D" }], 3, 3);
    expect(r.actions.map((a) => a.text)).toEqual(["A", "B.", "C. D."]);
    expect(r.keyAction).toBe(2);
  });

  it("지칭 → 지칭어", () => {
    expect(nounFromRef("the woman", true)).toBe("woman");
    expect(nounFromRef("the man in a suit", true)).toBe("man");
    expect(nounFromRef("the red car", false)).toBe("none");
    expect(nounFromRef("the dancer", true)).toBe("person");
  });

  it("내용이 있는 항목: Wan에는 장면 묘사·소리가 없다", () => {
    const f = formatFor(wan);
    const ir = f.ir.fromBlocks(wanBlocks({ camera: "The camera pans left." }), ctx(wan), safe);
    expect([...presentFields(ir)].sort()).toEqual(["actions", "camera"]);
    const h = formatFor(h3).ir.fromBlocks(h3Blocks(), ctx(h3, { dialogue: "Hi" }), safe);
    expect(presentFields(h).has("scene_description")).toBe(true);
    expect(presentFields(h).has("sound")).toBe(true);
    expect(presentFields(h).has("dialogue")).toBe(true);
    expect(presentFields(h).has("music")).toBe(false);
  });
});

describe("0단계 확인: H3에서 소리·음악이 비어도 출력 검사 통과", () => {
  it("소리 비움 → 기본 문구, 음악 비움 → N/A", () => {
    const f = formatFor(h3);
    const out = f.assemble(h3Blocks({ soundscape: "", background_music: "" }), ctx(h3));
    expect(out.prompt).toContain("overall_soundscape: Natural ambient sound of the scene.");
    expect(out.prompt).toContain("non_diegetic_music: N/A");
    expect(f.check(out, { mode: "auto", inputWasSuggestive: false })).toEqual([]);
  });
});
