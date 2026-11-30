import { describe, expect, it } from "vitest";
import { getProfile, DEFAULT_PROFILE } from "@/lib/profile";
import { assemblePrompt, checkOutput, type AssembleContext, type Blocks } from "@/lib/pipeline/assemble";
import { formatFor } from "@/lib/pipeline/formats";

const h3 = getProfile(DEFAULT_PROFILE)!;

const blocks: Blocks = {
  subject_noun: "woman",
  subject: "with long black hair wears a beige trench coat",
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
};

const ctx: AssembleContext = {
  duration: 8,
  aspectRatio: "16:9",
  personCentric: true,
  imageType: "photo",
  keyMode: "auto",
  placeholder: h3.placeholder,
  pace: "normal",
  segmentRender: h3.segment_render,
  sceneRender: h3.scene_render,
};

describe("출력 형식: H3", () => {
  it("형식 묶음이 기존 조립기와 같은 결과를 낸다", () => {
    const f = formatFor(h3);
    expect(f.id).toBe("h3");
    const out = f.assemble(blocks, ctx);
    expect(out.prompt).toBe(assemblePrompt(blocks, ctx));
    expect(out.negativePrompt).toBeUndefined();
    const args = { mode: "auto" as const, inputWasSuggestive: false };
    expect(f.check(out, args)).toEqual(checkOutput({ profile: h3, prompt: out.prompt, ...args }));
  });
});
