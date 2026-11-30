import { describe, expect, it } from "vitest";
import { DEFAULT_PROFILE, getProfile } from "@/lib/profile";
import type { AssembleContext, Blocks } from "@/lib/pipeline/assemble";
import { formatFor } from "@/lib/pipeline/formats";
import { assembleFromIR, prepareIR } from "@/lib/pipeline/convert";
import { irFromRead, looksLikeFormat, parseSource, type ReadParts } from "@/lib/pipeline/read";

const h3 = getProfile(DEFAULT_PROFILE)!;
const wan = getProfile("wan22-i2v")!;
const PH = h3.placeholder;

const h3Text = (o: Partial<Blocks> = {}, c: Partial<AssembleContext> = {}) =>
  formatFor(h3).assemble(
    {
      subject_noun: "woman",
      subject: "wears a beige trench coat",
      composition: "A medium shot.",
      location: "A city street.",
      lighting: "Soft daylight.",
      style: "",
      camera: "",
      keep_original_pose: false,
      frame_extension: "",
      scene_change: "",
      event: "",
      segments: [
        { start: 0, end: 3, action: "She turns toward the camera." },
        { start: 3, end: 8, action: "She waves." },
      ],
      key_action_segment: 1,
      dialogue_segment: 1,
      voice: "",
      soundscape: "Street noise.",
      background_music: "Soft piano.",
      ...o,
    },
    {
      duration: 8,
      aspectRatio: "",
      personCentric: true,
      imageType: "photo",
      keyMode: "auto",
      placeholder: PH,
      segmentRender: "timed",
      sceneRender: "full",
      ...c,
    },
  ).prompt;

const read = (o: Partial<ReadParts> = {}): ReadParts => ({
  subject_noun: "woman",
  subject_ref: "the woman",
  subject_detail: "",
  composition: "",
  location: "",
  lighting: "",
  look: "",
  scene_change: "",
  camera: "",
  actions: ["She turns toward the camera.", "She waves."],
  key_action_index: 1,
  voice: "",
  ...o,
});
const opts = { placeholder: PH, duration: 5, inputWasSuggestive: false, neutralized: false };

describe("형식 확인 (코드)", () => {
  it("H3 결과는 H3 형식, Wan 형식은 아님", () => {
    const t = h3Text();
    expect(looksLikeFormat("h3", t, PH)).toBe(true);
    expect(looksLikeFormat("wan", t, PH)).toBe(false);
  });
  it("Wan 영어 단락은 Wan 형식, H3 형식은 아님", () => {
    const t = "The woman slowly turns her head toward the camera. Then she raises her right hand and waves gently. Static shot, the camera stays fixed.";
    expect(looksLikeFormat("wan", t, PH)).toBe(true);
    expect(looksLikeFormat("h3", t, PH)).toBe(false);
  });
  it("한국어 요청·짧은 글·질문은 거절", () => {
    expect(looksLikeFormat("wan", "해변을 천천히 달리다가 뒤를 돌아보는 영상 만들어줘", PH)).toBe(false);
    expect(looksLikeFormat("wan", "make her dance", PH)).toBe(false);
    expect(looksLikeFormat("h3", "please write an H3 prompt of a woman dancing", PH)).toBe(false);
  });
  it("Wan 빈칸은 한국어여도 글자 비율에 넣지 않는다", () => {
    const t = `The woman turns toward the camera and smiles softly. Then the woman ${PH}`;
    expect(looksLikeFormat("wan", t, PH)).toBe(true);
  });
});

describe("원본 읽기 (코드가 떼는 부분)", () => {
  it("H3: 소리·음악·대사 원문·길이", () => {
    const p = parseSource("h3", h3Text({}, { dialogue: "안녕하세요" }), PH);
    expect(p.sound).toBe("Street noise.");
    expect(p.music).toBe("Soft piano.");
    expect(p.dialogue).toEqual({ text: "안녕하세요", mode: "on_screen" });
    expect(p.duration).toBe(8);
    expect(p.body).toContain("[Shot 1]");
    expect(p.body).not.toContain("overall_soundscape");
  });
  it("H3: 음악 N/A는 비움, 보이스오버", () => {
    const p = parseSource("h3", h3Text({ background_music: "" }, { dialogue: "Hi", dialogueMode: "voiceover" }), PH);
    expect(p.music).toBe("");
    expect(p.dialogue?.mode).toBe("voiceover");
  });
  it("Wan: 부정 프롬프트는 떼어 낸다", () => {
    const p = parseSource("wan", "The woman waves at the camera with a smile.\n\nNegative prompt: blurry, worst quality", PH);
    expect(p.body).toBe("The woman waves at the camera with a smile.");
    expect(p.placeholder).toBe(false);
  });
});

describe("읽은 항목 → IR → 대상", () => {
  it("H3 원문 → Wan: 소리·음악·대사·장면 묘사는 제외, 기본 스타일 문구는 옮기지 않음", () => {
    const parsed = parseSource("h3", h3Text({}, { dialogue: "Hello" }), PH);
    const ir = irFromRead("h3", parsed, read({ look: "Live-action", location: "A city street." }), opts)!;
    expect(ir.look).toBe("");
    expect(ir.ctx.duration).toBe(8);
    expect(ir.ctx.imageType).toBe("photo");
    const r = assembleFromIR(prepareIR(ir, wan), wan);
    expect(r.violations).toEqual([]);
    expect(r.out.prompt).toContain("She turns toward the camera. She waves.");
    expect(r.out.prompt).not.toMatch(/Hello|Street noise|piano/);
  });
  it("Wan 원문 → H3: 장면은 지어내지 않고, 소리는 기본 문구", () => {
    const parsed = parseSource("wan", "The woman turns toward the camera and waves. The camera slowly pushes in.", PH);
    const ir = irFromRead("wan", parsed, read({ camera: "The camera slowly pushes in.", actions: ["The woman turns toward the camera and waves."], key_action_index: 0 }), {
      ...opts,
      duration: h3.duration.default,
    })!;
    expect(ir.scene).toBeNull();
    const r = assembleFromIR(prepareIR(ir, h3, { sound: "Gentle wind." }), h3);
    expect(r.violations).toEqual([]);
    expect(r.out.prompt).toContain("The video continues directly from <Picture 1>");
    expect(r.out.prompt).toContain("The camera slowly pushes in.");
    expect(r.out.prompt).toContain("overall_soundscape: Gentle wind.");
  });
  it("빈칸이 있으면 빈칸 모드, 모델이 남긴 빈칸 문장은 지운다", () => {
    const parsed = parseSource("wan", `The woman turns toward the camera. Then the woman ${PH}`, PH);
    const ir = irFromRead("wan", parsed, read({ actions: ["The woman turns toward the camera.", `Then the woman ${PH}`], key_action_index: 1 }), opts)!;
    expect(ir.ctx.keyMode).toBe("placeholder");
    expect(ir.actions.map((a) => a.text)).toEqual(["The woman turns toward the camera."]);
    const r = assembleFromIR(prepareIR(ir, h3), h3);
    expect(r.violations).toEqual([]);
    expect(r.out.prompt.split(PH).length - 1).toBe(1);
  });
  it("조립기 고정 문장은 동작으로 옮기지 않고, 동작이 하나도 없으면 null(형식 불일치)", () => {
    const parsed = parseSource("wan", "Static shot, the camera stays fixed. The background stays the same.", PH);
    expect(irFromRead("wan", parsed, read({ actions: ["Static shot, the camera stays fixed.", "The background stays the same."] }), opts)).toBeNull();
  });
  it("고정 카메라 문장은 카메라 빈칸(고정)으로", () => {
    const parsed = parseSource("wan", "The woman waves. Static shot, the camera stays fixed.", PH);
    const ir = irFromRead("wan", parsed, read({ camera: "Static shot, the camera stays fixed." }), opts)!;
    expect(ir.camera).toBe("");
  });
});
