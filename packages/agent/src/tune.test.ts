import { mkdtemp, readFile, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { AGENT, cssOf, setKnob, type TuneDoc, TuneError, writeKnob } from "./tune.js";

const doc = (): TuneDoc => ({
  css: "tune.css",
  knobs: {
    "motion.enter.blur": {
      value: 4,
      start: 4,
      schema: { type: "number", minimum: 0, maximum: 12, multipleOf: 0.5 },
      unit: "px",
      css: "--ui-motion-enter-blur",
      by: AGENT,
    },
    "motion.pop.bounce": {
      value: 0.15,
      start: 0.15,
      schema: { type: "number", minimum: 0, maximum: 0.5 },
      by: AGENT,
    },
  },
});

describe("setKnob", () => {
  it("refuses an unknown key and a value outside the schema", () => {
    expect(() => setKnob(doc(), "nope", 1, "william")).toThrow(TuneError);
    expect(() => setKnob(doc(), "motion.enter.blur", 13, "william")).toThrow(/outside 0 to 12/);
    expect(() => setKnob(doc(), "motion.enter.blur", Number.NaN, "william")).toThrow(TuneError);
  });

  it("keeps a person's value in prev when the agent changes it, with the why", () => {
    const mine = setKnob(doc(), "motion.enter.blur", 6, "william", undefined, "t1");
    expect(mine.knobs["motion.enter.blur"]).toMatchObject({ value: 6, by: "william", at: "t1" });
    const agent = setKnob(mine, "motion.enter.blur", 5, AGENT, "the title grew");
    expect(agent.knobs["motion.enter.blur"]).toMatchObject({
      value: 5,
      by: AGENT,
      why: "the title grew",
      prev: { value: 6, by: "william" },
    });
    // the person's own call closes the offer
    const back = setKnob(agent, "motion.enter.blur", 6, "william");
    expect(back.knobs["motion.enter.blur"]?.prev).toBeUndefined();
    expect(back.knobs["motion.enter.blur"]?.why).toBeUndefined();
  });

  it("no prev when the agent changes its own value", () => {
    const next = setKnob(doc(), "motion.enter.blur", 5, AGENT, "softer");
    expect(next.knobs["motion.enter.blur"]?.prev).toBeUndefined();
  });
});

describe("cssOf and writeKnob", () => {
  it("makes one property per knob with css, unit on", () => {
    expect(cssOf(doc())).toContain("  --ui-motion-enter-blur: 4px; /* motion.enter.blur */");
    expect(cssOf(doc())).not.toContain("bounce");
  });

  it("writes tune.json and the css beside it", async () => {
    const dir = await mkdtemp(join(tmpdir(), "tune-"));
    const path = join(dir, "tune.json");
    await writeFile(path, JSON.stringify(doc()));
    const knob = await writeKnob(path, "motion.enter.blur", 6, "william");
    expect(knob.value).toBe(6);
    const saved = JSON.parse(await readFile(path, "utf8")) as TuneDoc;
    expect(saved.knobs["motion.enter.blur"]?.value).toBe(6);
    expect(await readFile(join(dir, "tune.css"), "utf8")).toContain("--ui-motion-enter-blur: 6px;");
  });
});
