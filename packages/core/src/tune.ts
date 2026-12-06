/**
 * Granule knobs on disk (vireo/designs/2026-12-06-studio.md, Decision 3): `tune.json` holds "now";
 * `css` names a file made from it, one custom property per knob that has `css`.
 * Writers: the Granule bar's dev route (a person, @wren/ui/granule/vite) and `wren tune set` (the agent). No locks: an agent
 * write over a person's value keeps it in `prev` with a why, so the page can offer it back.
 */
import { readFile, rename, writeFile } from "node:fs/promises";
import { dirname, join } from "node:path";

export interface Knob {
  value: number;
  /** the agent's start */
  start: number;
  schema: { type: "number"; minimum: number; maximum: number; multipleOf?: number };
  unit?: "px" | "ms" | "";
  label?: string;
  group?: string;
  /** custom property this knob sets, e.g. `--ui-motion-enter-blur` */
  css?: string;
  /** who set it last: a person's name, or `agent` */
  by: string;
  why?: string;
  at?: string;
  /** a person's value the agent changed; the page offers it back */
  prev?: { value: number; by: string };
}

export interface TuneDoc {
  about?: string;
  /** made from the knobs, relative to this file */
  css?: string;
  knobs: Record<string, Knob>;
}

export const AGENT = "agent";

export class TuneError extends Error {}

/** One write. Throws `TuneError` on an unknown key or a value outside the schema. */
export function setKnob(
  doc: TuneDoc,
  key: string,
  value: number,
  by: string,
  why?: string,
  at = new Date().toISOString(),
): TuneDoc {
  const k = doc.knobs[key];
  if (!k) throw new TuneError(`no knob ${key}`);
  const { minimum, maximum } = k.schema;
  if (!Number.isFinite(value) || value < minimum || value > maximum)
    throw new TuneError(`${key}: ${value} is outside ${minimum} to ${maximum}`);
  const overPerson = by === AGENT && k.by !== AGENT && k.value !== value;
  const next: Knob = { ...k, value, by, at };
  if (why) next.why = why;
  else delete next.why;
  if (overPerson) next.prev = { value: k.value, by: k.by };
  else if (by !== AGENT) delete next.prev; // the person's own call closes the offer
  return { ...doc, knobs: { ...doc.knobs, [key]: next } };
}

const cssValue = (k: Knob) => `${k.value}${k.unit ?? ""}`;

/** The made CSS: `:root` with one property per knob that names one. */
export function cssOf(doc: TuneDoc): string {
  const lines = Object.entries(doc.knobs)
    .filter(([, k]) => k.css)
    .map(([key, k]) => `  ${k.css}: ${cssValue(k)}; /* ${key} */`);
  return `/* Made from tune.json by Granule (wren tune set, the Granule bar). Do not edit. */\n:root {\n${lines.join("\n")}\n}\n`;
}

export async function readTune(path: string): Promise<TuneDoc> {
  const doc = JSON.parse(await readFile(path, "utf8")) as TuneDoc;
  if (!doc || typeof doc.knobs !== "object") throw new TuneError(`${path}: no knobs`);
  return doc;
}

async function writeAtomic(path: string, text: string): Promise<void> {
  const tmp = `${path}.${process.pid}.tmp`;
  await writeFile(tmp, text);
  await rename(tmp, path);
}

/** Read, set, write `tune.json` and its CSS. Answers the new knob. */
export async function writeKnob(
  path: string,
  key: string,
  value: number,
  by: string,
  why?: string,
): Promise<Knob> {
  const doc = setKnob(await readTune(path), key, value, by, why);
  await writeAtomic(path, `${JSON.stringify(doc, null, 2)}\n`);
  if (doc.css) await writeAtomic(join(dirname(path), doc.css), cssOf(doc));
  return doc.knobs[key] as Knob;
}
