/// <reference types="node" />
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { MOTION } from "./motion.js";
import { TUNE } from "./tune.js";

// tune.css is made from tune.json (the relay, `wren tune set`); CSS-only parts read it
const css = readFileSync(new URL("./tune.css", import.meta.url), "utf8");
const prop = (name: string) => {
  const m = css.match(new RegExp(`${name}:\\s*(-?[0-9.]+)(ms|px)?;`));
  if (!m) throw new Error(`${name} missing in tune.css`);
  return Number(m[1]);
};

describe("motion numbers", () => {
  it("tune.css matches tune.json, and every knob sits in its range", () => {
    for (const [key, k] of Object.entries(TUNE.knobs)) {
      if (k.css) expect(prop(k.css), key).toBe(k.value);
      expect(k.value, key).toBeGreaterThanOrEqual(k.schema.minimum);
      expect(k.value, key).toBeLessThanOrEqual(k.schema.maximum);
    }
  });

  it("MOTION reads tune.json", () => {
    expect(MOTION.enter.blur).toBe(TUNE.knobs["motion.enter.blur"]?.value);
    expect(MOTION.swap.inMs).toBe(TUNE.knobs["motion.swap.inMs"]?.value);
    expect(MOTION.lessMs).toBe(TUNE.knobs["motion.lessMs"]?.value);
  });

  it("exits beat entrances (MO-7)", () => {
    expect(MOTION.exit.ms).toBeLessThan(MOTION.enter.ms);
    expect(MOTION.swap.outMs).toBeLessThan(MOTION.swap.inMs);
    expect(MOTION.panel.closeMs).toBeLessThan(MOTION.panel.openMs);
  });
});
