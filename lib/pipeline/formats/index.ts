import type { Profile } from "@/lib/profile";
import { h3Format } from "./h3";
import { wanFormat } from "./wan";
import type { OutputFormat } from "./types";

export type { Assembled, FormatId, OutputFormat } from "./types";

/** 프로필의 output_format → 형식 묶음 (없으면 H3) */
export function formatFor(profile: Profile): OutputFormat<unknown> {
  switch (profile.output_format ?? "h3") {
    case "h3":
      return h3Format(profile) as OutputFormat<unknown>;
    case "wan":
      return wanFormat(profile) as OutputFormat<unknown>;
    default:
      throw new Error(`unknown output format: ${profile.output_format}`);
  }
}
