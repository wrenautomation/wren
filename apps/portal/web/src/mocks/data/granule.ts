/** Granule's knobs for page stories: @wren/ui's real tune.json, with one value of William's the agent changed and one agent why. */
import { TUNE, type TuneFile } from "@wren/ui";

const knobs = structuredClone(TUNE.knobs);
const at = "2026-12-06T12:00:00.000Z";
Object.assign(knobs["motion.arrive.blur"] ?? {}, {
  value: 5,
  by: "agent",
  why: "6 px smeared the second line into the first at 480 ms",
  at,
  prev: { value: 6, by: "william" },
});
Object.assign(knobs["motion.enter.ms"] ?? {}, {
  value: 240,
  by: "agent",
  why: "matches the demo's soft entrance",
  at,
});
Object.assign(knobs["motion.swap.blur"] ?? {}, { value: 3, by: "william", at });

export const TUNE_DEMO: TuneFile = { ...TUNE, knobs };
