/**
 * The Granule overlay on wren's knobs (dev only; the host decides): click a part, drag its values,
 * release to save to `tune.json`. The dev server's Granule adapter sends each saved file back.
 */
import { Granule } from "@william_jin/granule/react";
import { tune } from "./tune.js";

export function GranuleOverlay({ at }: { at?: { left: number; bottom: number } }) {
  return <Granule tune={tune} {...(at ? { at } : {})} />;
}
