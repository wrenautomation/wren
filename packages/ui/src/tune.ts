/**
 * Granule knobs at runtime (vireo/designs/2026-12-06-studio.md). `tune.json` is "now"; a part reads
 * a value with `tuned(key)`. The Granule page posts `{granule: "set", key, value}` into the story's
 * frame while you drag: `listenForTune` applies it live (the knob's custom property, and every
 * `onTune` reader) with no reload. A release writes the file; hot reload then carries it.
 */
import file from "../tune.json";

export interface TuneKnob {
  value: number;
  start: number;
  schema: { type: "number"; minimum: number; maximum: number; multipleOf?: number };
  unit?: string;
  label?: string;
  group?: string;
  css?: string;
  by: string;
  why?: string;
  at?: string;
  prev?: { value: number; by: string };
}

export interface TuneFile {
  about?: string;
  css?: string;
  knobs: Record<string, TuneKnob>;
}

export const TUNE = file as TuneFile;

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

export interface TuneMessage {
  granule: "set";
  key: string;
  value: number;
}

const isTune = (d: unknown): d is TuneMessage =>
  typeof d === "object" &&
  d !== null &&
  (d as TuneMessage).granule === "set" &&
  typeof (d as TuneMessage).key === "string" &&
  typeof (d as TuneMessage).value === "number";

/** In a frame the Granule page opens (Storybook's preview). Answers the unsubscribe. */
export function listenForTune(): () => void {
  if (typeof window === "undefined") return () => {};
  const on = (e: MessageEvent) => {
    // only the page that framed us; values are bounded numbers, nothing runs
    if (e.source !== window.parent || !isTune(e.data)) return;
    applyTune(e.data.key, e.data.value);
  };
  window.addEventListener("message", on);
  return () => window.removeEventListener("message", on);
}
