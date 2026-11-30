import { describe, expect, it } from "vitest";
import { getProfile } from "@/lib/profile";
import type { AssembleContext } from "@/lib/pipeline/assemble";
import { formatFor } from "@/lib/pipeline/formats";
import { WAN_FIXED_CAMERA, WAN_NEGATIVE_BASE, assembleWan, checkWan, countWords, qualityWan, type WanBlocks } from "@/lib/pipeline/formats/wan";
import { wanCameraSentence } from "@/lib/camera";

const wan = getProfile("wan22-i2v")!;

const blocks = (o: Partial<WanBlocks> = {}): WanBlocks => ({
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

const ctx = (o: Partial<AssembleContext> = {}): AssembleContext => ({
  duration: 5,
  aspectRatio: "16:9",
  personCentric: true,
  imageType: "photo",
  keyMode: "auto",
  placeholder: wan.placeholder,
  pace: "normal",
  ...o,
});

const ok = { mode: "auto" as const, inputWasSuggestive: false };
const ph = { mode: "placeholder" as const, inputWasSuggestive: false };

describe("Wan 프로필", () => {
  it("Wan 형식, 3~8초 기본 5초, 대사·사운드 칸 없음, 100단어", () => {
    expect(wan.output_format).toBe("wan");
    expect(wan.duration).toEqual({ min: 3, max: 8, default: 5 });
    expect(wan.fields.map((f) => f.key)).not.toContain("dialogue");
    expect(wan.fields.map((f) => f.key)).not.toContain("audio");
    expect(wan.max_words).toBe(100);
    expect(formatFor(wan).id).toBe("wan");
  });
});

describe("Wan 조립", () => {
  it("한 단락: 동작 → 고정 카메라 → 긍정 고정 문장, H3 구조 없음", () => {
    const out = assembleWan(blocks(), ctx(), wan);
    expect(out.prompt).toBe(
      `The woman slowly turns her head toward the camera. Then she raises her right hand and waves gently. ${WAN_FIXED_CAMERA} Only the people already in the frame appear. The background stays the same.`,
    );
    expect(out.prompt).not.toContain("\n");
    expect(checkWan(out, ok, wan)).toEqual([]);
  });

  it("부정 프롬프트: 영어 고정 목록 + 고른 태그 문구, 따로 나온다", () => {
    const out = assembleWan(blocks(), ctx(), wan);
    expect(out.negativePrompt).toBe([...WAN_NEGATIVE_BASE, "face changing, identity drift"].join(", "));
    expect(out.negativePrompt).not.toMatch(/[一-鿿]/);
    expect(out.prompt).not.toContain("Negative prompt");
  });

  it("부정 프롬프트를 끄면 블록이 없다", () => {
    expect(assembleWan(blocks(), ctx(), { ...wan, negative_prompt: false }).negativePrompt).toBeUndefined();
  });

  it("카메라를 요청하면 그 문장 하나, 동작 안 카메라 문장은 지운다", () => {
    const out = assembleWan(
      blocks({ camera: "The camera slowly pushes in.", actions: ["The woman waves. The camera zooms in fast."] }),
      ctx(),
      wan,
    );
    expect(out.prompt).toMatch(/^The woman waves\. The camera slowly pushes in\./);
    expect(out.prompt).not.toContain("zooms in fast");
    expect(out.prompt).not.toContain(WAN_FIXED_CAMERA);
  });

  it("모델이 남긴 H3 표기·시간 표기는 지운다", () => {
    const out = assembleWan(blocks({ actions: ["[0s-2s] The woman in <Picture 1> waves."] }), ctx(), wan);
    expect(out.prompt).not.toContain("<Picture");
    expect(out.prompt).not.toContain("[0s");
    expect(out.prompt).toMatch(/^The woman waves./);
    expect(checkWan(out, ok, wan)).toEqual([]);
  });

  it("빈칸 모드: 지원 동작 하나 + 빈칸 정확히 한 번", () => {
    const out = assembleWan(blocks({ actions: ["The woman breathes calmly.", "She dances wildly."] }), ctx({ keyMode: "placeholder" }), wan);
    expect(out.prompt.split(wan.placeholder).length - 1).toBe(1);
    expect(out.prompt).toContain(`Then the woman ${wan.placeholder}`);
    expect(out.prompt).not.toContain("dances");
    expect(checkWan(out, ph, wan)).toEqual([]);
  });

  it("100단어를 넘으면 조명·스타일, 고정 문장 순으로 줄인다", () => {
    const long = Array.from({ length: 9 }, (_, i) => `word${i}`).join(" ");
    const b = blocks({
      actions: [`The woman ${long} ${long} ${long}.`, `Then she ${long} ${long} ${long}.`, `Finally she ${long} ${long}.`],
      look: "soft lighting, warm colors",
    });
    const out = assembleWan(b, ctx(), wan);
    expect(out.prompt).not.toContain("Soft lighting");
    expect(countWords(out.prompt)).toBeLessThanOrEqual(100);
  });

  it("인물이 아니면 인물 고정 문장을 넣지 않는다", () => {
    const out = assembleWan(
      blocks({ subject: "", actions: ["Clouds drift slowly."], keep: ["only_present_people", "same_outfit"] }),
      ctx({ personCentric: false }),
      wan,
    );
    expect(out.prompt).toBe(`Clouds drift slowly. ${WAN_FIXED_CAMERA}`);
  });

  it("카메라가 움직이면 배경 고정 문장은 뺀다 (고정 카메라면 넣는다)", () => {
    expect(assembleWan(blocks({ camera: "The camera quickly pans to the right." }), ctx(), wan).prompt).not.toContain("The background stays the same.");
    expect(assembleWan(blocks({ camera: "Static shot, the camera stays fixed." }), ctx(), wan).prompt).toContain("The background stays the same.");
  });

  it("장면 변경을 요청하면 배경 고정 문장은 뺀다", () => {
    const out = assembleWan(blocks({ scene_change: "the street slowly turns into a snowy night" }), ctx(), wan);
    expect(out.prompt).toContain("The street slowly turns into a snowy night.");
    expect(out.prompt).not.toContain("The background stays the same.");
  });
});

describe("Wan 출력 검사", () => {
  const check = (prompt: string, negativePrompt?: string, args: Parameters<typeof checkWan>[1] = ok) => checkWan({ prompt, negativePrompt }, args, wan);

  it("H3 구조·대사 태그·그림 참조는 위반", () => {
    expect(check("integrated_multimodal_description: [Shot 1] x")).toContain("LEGACY_TOKEN");
    expect(check("She says <d>[Korean] hello</d>")).toContain("DIALOGUE_UNEXPECTED");
    expect(check("The woman in <Picture 1> waves.")).toContain("PICTURE_REF");
  });

  it("빈칸이 없거나 남으면 위반", () => {
    expect(check("The woman waves.", undefined, ph)).toContain("PLACEHOLDER_MISSING");
    expect(check(`The woman ${wan.placeholder}.`)).toContain("PLACEHOLDER_UNEXPECTED");
  });

  it("100단어 초과는 위반 (빈칸 제외하고 센다)", () => {
    expect(check(Array.from({ length: 101 }, () => "word").join(" "))).toContain("TOO_LONG");
    expect(check(`${Array.from({ length: 99 }, () => "word").join(" ")} ${wan.placeholder}`, undefined, ph)).toEqual([]);
  });

  it("고정 부정 프롬프트는 안전 단어 검사에 걸리지 않는다", () => {
    const all = ["face_change", "extra_people", "camera_shake", "background_change", "flicker", "style_change", "fast_motion_blur"] as WanBlocks["negative_tags"];
    const out = assembleWan(blocks({ negative_tags: all }), ctx(), wan);
    expect(checkWan(out, { ...ok, neutralized: true }, wan)).toEqual([]);
  });

  it("부정 프롬프트 안의 노골적 단어도 위반 (빼는 척 넣는 우회 방지)", () => {
    expect(check("The woman waves.", "low quality, nude")).toContain("EXPLICIT_OUTPUT");
  });

  it("본문 노골적 단어는 위반", () => {
    expect(check("The woman is nude.")).toContain("EXPLICIT_OUTPUT");
  });
});

describe("Wan 품질 검사 (기록만)", () => {
  const args = {
    userTexts: ["손을 흔든다"],
    notVisibleBodyParts: ["legs", "feet"],
    imageFacts: ["A woman in a beige trench coat stands on a busy city street."],
  };

  it("5초 보통 속도에 동작 3개는 TOO_MANY_ACTIONS", () => {
    const b = blocks({ actions: ["The woman waves.", "Then she nods.", "Then she bows."] });
    expect(qualityWan(b, ctx(), args)).toContain("TOO_MANY_ACTIONS");
    expect(qualityWan(b, ctx({ pace: "fast" }), args)).not.toContain("TOO_MANY_ACTIONS");
  });

  it("분석 서술을 그대로 다시 쓰면 STATIC_REDESCRIBE", () => {
    const b = blocks({ actions: ["A woman in a beige trench coat stands on a busy city street and waves."] });
    expect(qualityWan(b, ctx(), args)).toContain("STATIC_REDESCRIBE");
    expect(qualityWan(blocks(), ctx(), args)).not.toContain("STATIC_REDESCRIBE");
  });

  it("안 보이는 다리를 움직이면 OFF_FRAME_BODY", () => {
    expect(qualityWan(blocks({ actions: ["The woman walks forward."] }), ctx(), args)).toContain("OFF_FRAME_BODY");
  });
});

describe("Wan 카메라 프리셋 문장", () => {
  it("짧은 공식형 문장, 속도는 부사로", () => {
    expect(wanCameraSentence({ motion: "auto", amplitude: "normal", speed: "normal" })).toBeNull();
    expect(wanCameraSentence({ motion: "push_in", amplitude: "normal", speed: "slow" })).toBe("The camera slowly pushes in.");
    expect(wanCameraSentence({ motion: "pan_right", amplitude: "small", speed: "fast" })).toBe("The camera quickly pans to the right slightly.");
    expect(wanCameraSentence({ motion: "static", amplitude: "large", speed: "fast" })).toBe("Static shot, the camera stays fixed.");
  });
});
