/**
 * Granule knobs at runtime (vireo/designs/2026-12-06-studio.md). `tune.json` is "now"; a part reads
 * a value with `tuned(key)`. The Granule bar (granule/bar.tsx) applies a value live while you drag
 * (`applyTune`: the knob's custom property and every `onTune` reader). A saved file comes back as
 * the dev server's hot event (`followTuneFile`), never a reload.
 */
import type { TuneDoc as TuneFile, Knob as TuneKnob } from "@wren/core/tune";
import file from "../tune.json";
import { TUNE_EVENT } from "./granule/route.js";

export type { TuneFile, TuneKnob };

export const TUNE = file as unknown as TuneFile;

/** A knob's value now. An unknown key is a build bug: it throws. */
export function tuned(key: string): number {
  const k = TUNE.knobs[key];
  if (!k) throw new Error(`no knob ${key} in tune.json`);
  return k.value;
}

type Reader = (key: string, value: number) => void;
const readers = new Set<Reader>();

/** Called on each live value; answers the unsubscribe. */
export function onTune(fn: Reader): () => void {
  readers.add(fn);
  return () => readers.delete(fn);
}

/** One live value: the knob, its custom property, every reader. */
export function applyTune(key: string, value: number): void {
  const k = TUNE.knobs[key];
  if (!k || !Number.isFinite(value)) return;
  k.value = value;
  if (k.css && typeof document !== "undefined")
    document.documentElement.style.setProperty(k.css, `${value}${k.unit ?? ""}`);
  for (const fn of readers) fn(key, value);
}

type Listener = () => void;
const listeners = new Set<Listener>();

/** Any change to a knob: its value or who set it. Answers the unsubscribe. */
export function onTuneFile(fn: Listener): () => void {
  listeners.add(fn);
  return () => listeners.delete(fn);
}

/** The file as the dev server sent it: each knob's record, a changed value applied. */
export function takeTuneFile(doc: TuneFile): void {
  for (const [key, k] of Object.entries(doc.knobs)) {
    const was = TUNE.knobs[key]?.value;
    TUNE.knobs[key] = { ...k, value: was ?? k.value };
    if (was !== k.value) applyTune(key, k.value);
  }
  for (const fn of listeners) fn();
}

interface Hot {
  on(event: string, fn: (data: TuneFile) => void): void;
  off(event: string, fn: (data: TuneFile) => void): void;
}

/** Dev server only: each `tune.json` write (the bar, `wren tune set`) lands with no reload. */
export function followTuneFile(): () => void {
  const hot = (import.meta as ImportMeta & { hot?: Hot }).hot;
  if (!hot) return () => {};
  hot.on(TUNE_EVENT, takeTuneFile);
  return () => hot.off(TUNE_EVENT, takeTuneFile);
}
