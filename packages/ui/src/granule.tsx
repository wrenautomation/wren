/**
 * The Granule overlay on wren's knobs (dev only; the host decides): click a part, drag its values,
 * release to save to `tune.json`. `import.meta.hot` here: saved files land with no reload.
 */
import { Granule } from "@william_jin/granule/react";
import type { Hot } from "@william_jin/granule/runtime";
import { tune } from "./tune.js";

// the ui package has no vite/client types; Vite fills this on a dev server
const hot = (import.meta as ImportMeta & { hot?: Hot }).hot;

export function GranuleOverlay({ at }: { at?: { left: number; bottom: number } }) {
  return <Granule tune={tune} hot={hot} {...(at ? { at } : {})} />;
}
