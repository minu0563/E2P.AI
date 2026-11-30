/** MiniMax H3: 기존 조립기·검사를 그대로 감싼다 (동작 변경 없음) */
import { cameraSentence } from "@/lib/camera";
import { generationSystem } from "@/system/prompts";
import type { Profile } from "@/lib/profile";
import { BlocksSchema, assemblePrompt, blocksJsonSchema, checkOutput, type Blocks } from "../assemble";
import { checkQuality } from "../quality";
import type { OutputFormat } from "./types";

export function h3Format(profile: Profile): OutputFormat<Blocks> {
  return {
    id: "h3",
    schema: BlocksSchema,
    jsonSchema: blocksJsonSchema,
    system: (guide, opts) => generationSystem(guide, opts),
    cameraSentence,
    withCamera: (b, camera) => ({ ...b, camera }),
    assemble: (b, ctx) => ({ prompt: assemblePrompt(b, ctx) }),
    check: (out, args) => checkOutput({ profile, prompt: out.prompt, ...args }),
    quality: (b, ctx, args) => checkQuality(b, ctx, args),
    filled: (b, facts, keyMode) => ({
      scene: b.location,
      appearance: facts.appearance,
      ...(keyMode === "auto" && { key_action: b.event }),
      camera: b.camera || "고정 카메라",
      lighting: b.lighting,
      audio: b.soundscape,
    }),
  };
}
