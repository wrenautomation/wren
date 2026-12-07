/// <reference types="node" />
import { readdirSync, readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { TUNE } from "./tune.js";

// One home per tuned value (vireo/designs/2026-12-07-granule.md, rule 1): tune.css loads before
// :root in tailwind.css, so a second definition there would win and the knob would do nothing.
const css = (name: string) => readFileSync(new URL(name, import.meta.url), "utf8");
const defines = (text: string, prop: string) =>
  new RegExp(`(^|[;{\\s])${prop}\\s*:`, "m").test(text.replace(/\/\*[\s\S]*?\*\//g, ""));

describe("tune knobs", () => {
  const props = Object.entries(TUNE.knobs).flatMap(([key, k]) => (k.css ? [[key, k.css]] : []));

  it("no stylesheet but tune.css defines a knob's property", () => {
    const sheets = readdirSync(new URL(".", import.meta.url)).filter(
      (f) => f.endsWith(".css") && f !== "tune.css",
    );
    expect(sheets).toContain("tailwind.css");
    for (const sheet of sheets) {
      const text = css(sheet);
      for (const [key, prop] of props)
        expect(defines(text, prop as string), `${key} in ${sheet}`).toBe(false);
    }
  });

  it("a knob's start sits in its range", () => {
    for (const [key, k] of Object.entries(TUNE.knobs)) {
      expect(k.start, key).toBeGreaterThanOrEqual(k.schema.minimum);
      expect(k.start, key).toBeLessThanOrEqual(k.schema.maximum);
    }
  });
});
