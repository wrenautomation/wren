/**
 * The Granule overlay on wren's knobs (dev only; the host decides): click a part, drag its values,
 * release to save to `tune.json`. The dev server's Granule adapter sends each saved file back.
 * `palette`: wren's looks, colors and curves for the color and curve editors.
 */
import { Granule, type Palette } from "@william_jin/granule/react";
import { LOOK_NAMES, PRESETS, wholeVars } from "./theme.js";
import { tune } from "./tune.js";

const ui = (names: string) => names.split(" ").map((n) => `--ui-${n}`);

const PALETTE: Palette = {
  name: "Wren",
  looks: [
    { name: LOOK_NAMES.wren, vars: wholeVars(PRESETS.wren) },
    { name: LOOK_NAMES.night, vars: wholeVars(PRESETS.night) },
  ],
  groups: [
    { name: "Text", vars: ui("ink ink-2 ink-3 on-accent on-ink link") },
    { name: "Surface", vars: ui("canvas paper tile band window glass float-paper term") },
    { name: "Accent", vars: ui("accent primary active focus live wash accent-tint") },
    {
      name: "Status",
      vars: ui("good good-ink good-tint bad bad-tint warn warn-ink warn-tint needs needs-tint"),
    },
    { name: "Lines", vars: ui("hair edge fill hover scrim") },
    {
      name: "Charts",
      vars: ui("chart-1 chart-2 chart-3 chart-4 chart-5 line-0 line-1 line-2 line-3"),
    },
  ],
  curves: ui("ease spring leave expo back"),
};

export function GranuleOverlay({ at }: { at?: { left: number; bottom: number } }) {
  return <Granule tune={tune} palette={PALETTE} {...(at ? { at } : {})} />;
}
