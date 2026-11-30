/** MiniMax H3: 기존 조립기·검사를 그대로 감싼다 (동작 변경 없음) */
import { cameraSentence } from "@/lib/camera";
import { generationSystem } from "@/system/prompts";
import type { Profile } from "@/lib/profile";
import { BlocksSchema, assemblePrompt, blocksJsonSchema, checkOutput, type Blocks } from "../assemble";
import { checkQuality } from "../quality";
import { IR_FIELDS, IR_VERSION, fitActions, irCtxFrom } from "../ir";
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
    ir: {
      fields: IR_FIELDS,
      extraInputs: ["sound", "music", "dialogue"],
      fromBlocks: (b, ctx, safety) => ({
        v: IR_VERSION,
        mode: "i2v",
        source: "h3",
        subject: { noun: b.subject_noun, ref: b.subject_noun === "none" ? "" : `the ${b.subject_noun}`, detail: b.subject },
        scene: { composition: b.composition, location: b.location, lighting: b.lighting },
        look: b.style,
        sceneChange: b.scene_change,
        camera: b.camera,
        actions: b.segments.map((s) => ({ text: s.action, start: s.start, end: s.end })),
        keyAction: b.key_action_segment,
        event: b.event,
        sound: b.soundscape,
        music: b.background_music,
        dialogue: ctx.dialogue?.trim()
          ? { text: ctx.dialogue, at: b.dialogue_segment, voice: b.voice, mode: ctx.dialogueMode ?? "on_screen" }
          : null,
        hold: { keepPose: b.keep_original_pose, frameExtension: b.frame_extension, keep: [], negativeTags: [] },
        ctx: irCtxFrom(ctx, safety),
      }),
      toBlocks: (ir, duration) => {
        const fit = fitActions(ir.actions, ir.keyAction, 6);
        const n = fit.actions.length;
        // 시간이 없는 동작(예: Wan)은 영상 길이를 고르게 나눈다
        const segments = fit.actions.map((a, i) => ({
          start: a.start ?? Math.round((i * duration) / n),
          end: a.end ?? Math.round(((i + 1) * duration) / n),
          action: a.text,
        }));
        return {
          subject_noun: ir.subject.noun,
          subject: ir.subject.detail,
          composition: ir.scene?.composition ?? "",
          location: ir.scene?.location ?? "",
          lighting: ir.scene?.lighting ?? "",
          style: ir.look,
          camera: ir.camera,
          keep_original_pose: ir.hold.keepPose,
          frame_extension: ir.hold.frameExtension,
          scene_change: ir.sceneChange,
          event: ir.event,
          segments,
          key_action_segment: fit.keyAction,
          dialogue_segment: ir.dialogue ? Math.min(ir.dialogue.at, n - 1) : -1,
          voice: ir.dialogue?.voice ?? "",
          soundscape: ir.sound,
          background_music: ir.music,
        };
      },
    },
  };
}
