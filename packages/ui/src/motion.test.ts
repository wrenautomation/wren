/// <reference types="node" />
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { MOTION } from "./motion.js";

// tailwind.css holds the same numbers as MOTION for CSS-only parts (designs/2026-12-05-design-palette.md, D2)
const css = readFileSync(new URL("./tailwind.css", import.meta.url), "utf8");
const prop = (name: string) => {
  const m = css.match(new RegExp(`--ui-motion-${name}:\\s*([0-9.]+)(ms|px)?;`));
  if (!m) throw new Error(`--ui-motion-${name} missing in tailwind.css`);
  return Number(m[1]);
};

describe("motion numbers", () => {
  it("CSS and MOTION agree", () => {
    expect(prop("press-scale")).toBe(MOTION.press.scale);
    expect(prop("press")).toBe(MOTION.press.ms);
    expect(prop("enter-y")).toBe(MOTION.enter.y);
    expect(prop("enter-blur")).toBe(MOTION.enter.blur);
    expect(prop("enter")).toBe(MOTION.enter.ms);
    expect(prop("arrive-y")).toBe(MOTION.arrive.y);
    expect(prop("arrive-blur")).toBe(MOTION.arrive.blur);
    expect(prop("arrive")).toBe(MOTION.arrive.ms);
    expect(prop("exit-blur")).toBe(MOTION.exit.blur);
    expect(prop("exit")).toBe(MOTION.exit.ms);
    expect(prop("swap-blur")).toBe(MOTION.swap.blur);
    expect(prop("swap-in")).toBe(MOTION.swap.inMs);
    expect(prop("swap-out")).toBe(MOTION.swap.outMs);
  });

  it("blur stays small and exits beat entrances", () => {
    for (const px of [MOTION.enter.blur, MOTION.exit.blur, MOTION.swap.blur, MOTION.pop.blur])
      expect(px).toBeLessThanOrEqual(4);
    expect(MOTION.exit.ms).toBeLessThan(MOTION.enter.ms);
    expect(MOTION.swap.outMs).toBeLessThan(MOTION.swap.inMs);
    expect(MOTION.panel.closeMs).toBeLessThan(MOTION.panel.openMs);
  });
});
