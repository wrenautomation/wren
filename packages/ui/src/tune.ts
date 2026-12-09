/**
 * Granule knobs at runtime (`@william_jin/granule`, vireo/designs/2026-12-07-granule.md).
 * `tune.json` is "now"; a part reads a value with `tuned(key)`. The overlay (granule.tsx) applies
 * a value live while you drag and follows each saved file from the save server.
 */
import { createTune, type Knob, type TokenFile, type TuneDoc } from "@william_jin/granule/runtime";
import file from "../tune.json";

export type { Knob as TuneKnob, TuneDoc as TuneFile };

/** The one runtime for wren's knobs: the overlay and every reader share it. */
export const tune = createTune(file as TokenFile);
export const TUNE = tune.doc;
export const tuned = tune.tuned;
export const applyTune = tune.apply;
export const onTune = tune.onTune;
export const onTuneFile = tune.onFile;
