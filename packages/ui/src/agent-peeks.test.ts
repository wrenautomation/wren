import { describe, expect, it } from "vitest";
import { controlFor, wordOf } from "./agent-peeks.js";

const opts = (n: number) => Array.from({ length: n }, (_, i) => ({ label: `o${i}` }));

describe("controlFor", () => {
  it("picks the part from the schema", () => {
    expect(controlFor({ options: opts(3) })).toBe("chips");
    expect(controlFor({ options: opts(4) })).toBe("chips");
    expect(controlFor({ options: opts(5) })).toBe("list");
    expect(controlFor({ options: [{ label: "a", hint: "why" }, { label: "b" }] })).toBe("list");
    expect(controlFor({ options: [], schema: { type: "boolean" } })).toBe("switch");
    expect(controlFor({ options: opts(4), schema: { type: "array" } })).toBe("any");
    expect(controlFor({ options: [], schema: { type: "string", format: "date" } })).toBe("days");
    expect(controlFor({ options: [], schema: { type: "array", format: "date-range" } })).toBe(
      "dates",
    );
  });

  it("draws layouts when every option has a wireframe", () => {
    const wire = [["nav"], ["hero"]] as const;
    expect(
      controlFor({
        options: [
          { label: "a", wire },
          { label: "b", wire },
        ],
      }),
    ).toBe("tiles");
    const face = (tone: "primary" | "quiet") => ({ tone, text: "Export" });
    expect(
      controlFor({
        options: [
          { label: "Solid", face: face("primary") },
          { label: "Quiet", face: face("quiet") },
        ],
      }),
    ).toBe("tiles");
    // one without: a plain pick
    expect(controlFor({ options: [{ label: "a", wire }, { label: "b" }] })).toBe("chips");
  });

  it("slides a range over 12 steps, steps a shorter one", () => {
    const n = (minimum: number, maximum: number, multipleOf?: number) =>
      controlFor({ options: [], schema: { type: "integer", minimum, maximum, multipleOf } });
    expect(n(0, 12)).toBe("stepper");
    expect(n(0, 13)).toBe("range");
    expect(n(0, 2_000, 50)).toBe("range");
    expect(n(0, 100, 10)).toBe("stepper");
    // no bounds: nothing to slide over
    expect(controlFor({ options: [], schema: { type: "number" } })).toBe("stepper");
  });
});

describe("wordOf", () => {
  it("says the value as the sentence's word", () => {
    expect(wordOf({ value: 1_500, schema: { "x-unit": "drafts" } })).toBe("1,500 drafts");
    expect(wordOf({ value: 2_000, schema: { maximum: 2_000, "x-all": "every patient" } })).toBe(
      "every patient",
    );
    expect(wordOf({ value: false, schema: { "x-words": ["skip them", "keep them"] } })).toBe(
      "keep them",
    );
    expect(wordOf({ value: 4_000, schema: { "x-prefix": "$" } })).toBe("$4,000");
    expect(wordOf({ value: true })).toBe("Yes");
    expect(wordOf({ value: [] })).toBe("none");
    expect(wordOf({ value: ["a", "b"] })).toBe("a and b");
    expect(wordOf({ value: ["a", "b", "c", "d"] })).toBe("a, b and 2 more");
    expect(
      wordOf({ value: "2026-12-11", schema: { format: "date", "x-from": "2026-12-07" } }),
    ).toBe("Friday");
    expect(
      wordOf({ value: "2026-12-08", schema: { format: "date", "x-from": "2026-12-07" } }),
    ).toBe("Tomorrow");
    expect(wordOf({ value: "CSV" })).toBe("CSV");
    const range = { format: "date-range", type: "array" } as const;
    expect(wordOf({ value: ["2026-12-22", "2026-12-29"], schema: range })).toBe("Dec 22 – 29");
    expect(wordOf({ value: ["2026-12-28", "2027-01-03"], schema: range })).toBe("Dec 28 – Jan 3");
    expect(wordOf({ value: ["2026-12-22"], schema: range })).toBe("Dec 22");
  });
});
