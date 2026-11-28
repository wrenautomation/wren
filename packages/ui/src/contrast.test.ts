import { describe, expect, it } from "vitest";
import { failingPairs, lookColors, NEED, pairsOf, ratioOf } from "./contrast.js";
import { VARIANTS } from "./palette-brand.js";
import { NIGHT_CHARTS, NIGHT_LINES, PRESETS, readTheme, type Theme, withGlass } from "./theme.js";

const said = (look: Theme) =>
  failingPairs(look).map((p) => `${p.text} on ${p.on} ${p.ratio.toFixed(2)}:1`);

describe("every text color on every ground", () => {
  it.each(
    Object.entries({
      ...PRESETS,
      glass: withGlass(PRESETS.wren),
      "glass-night": withGlass(PRESETS.night),
    }),
  )("reads at 4.5:1 in %s", (_name, look) => {
    expect(said(look)).toEqual([]);
  });

  // Client looks come from a brand color: any color, any variant, either scheme.
  // One test per color and variant, so none runs long on a loaded machine.
  const COLORS = ["#7969a3", "#ff0000", "#ffd400", "#00c2a8", "#0b0d14", "#f6f3e8", "#808080"];
  it.each(COLORS.flatMap((color) => VARIANTS.map((variant) => [color, variant] as const)))(
    "reads at 4.5:1 in a look made from %s, %s",
    (color, variant) => {
      for (const scheme of ["light", "dark"] as const)
        for (const preset of ["wren", "night"])
          expect(
            said(readTheme({ preset, brand: { color, variant, scheme } })),
            `${scheme} ${preset}`,
          ).toEqual([]);
    },
  );

  it("checks each pair on every ground", () => {
    expect(pairsOf({}).length).toBe(11 * 21 + 3);
    expect(pairsOf({}).every((p) => p.ratio >= NEED)).toBe(true);
  });
});

describe("lookColors", () => {
  it("reads hex, rgb and color-mix as tailwind.css writes them", () => {
    const c = lookColors({ paper: "#fff", ink: "#000", tile: "rgb(255 255 255 / 0.045)" });
    expect(c("fill")).toEqual([0, 0, 0, 0.05]);
    expect(c("tile")).toEqual([255, 255, 255, 0.045]);
    expect(c("wash")[3]).toBeCloseTo(0.06, 5);
  });

  it("gives WCAG's ratio", () => {
    expect(ratioOf([0, 0, 0, 1], [255, 255, 255, 1])).toBeCloseTo(21, 5);
    expect(ratioOf([118, 118, 118, 1], [255, 255, 255, 1])).toBeGreaterThan(4.5);
  });

  it("fails a gray that reads under 4.5:1", () => {
    expect(said({ "ink-3": "#9c9c96" }).length).toBeGreaterThan(0);
  });
});

// The line tokens colour chart lines, sweeps and rules. A line is a graphic, not text: 3:1.
describe("line tokens", () => {
  const LINE_NEED = 3;
  const LINES = [
    "line-0",
    "line-1",
    "line-2",
    "line-3",
    "line-4",
    "line-5",
    "line-6",
    "line-7",
    "line-out",
  ] as const;

  it.each([
    ["day", {}],
    ["night", PRESETS.night],
  ] as const)("reads at 3:1 on the %s paper", (_name, look) => {
    const c = lookColors(look);
    const paper = c("paper");
    for (const line of LINES) {
      const ratio = ratioOf(c(line), paper);
      expect(ratio, `${line} ${ratio.toFixed(2)}:1`).toBeGreaterThanOrEqual(LINE_NEED);
    }
  });

  it("gives the night look a lighter set than the day look", () => {
    expect(PRESETS.night["line-0"]).toBe(NIGHT_LINES["line-0"]);
    expect(PRESETS.night["line-5"]).toBe(NIGHT_LINES["line-5"]);
  });

  it("keeps the lines apart from each other", () => {
    const c = lookColors({});
    const hex = LINES.map((l) => c(l).slice(0, 3).join(","));
    expect(new Set(hex).size).toBe(LINES.length);
  });
});

// The chart series fill bars and ring slices: graphics, so 3:1, by day and by night.
describe("chart tokens", () => {
  const CHARTS = ["chart-1", "chart-2", "chart-3", "chart-4", "chart-5"] as const;

  it.each([
    ["day", {}],
    ["night", PRESETS.night],
  ] as const)("reads at 3:1 on the %s paper", (_name, look) => {
    const c = lookColors(look);
    for (const chart of CHARTS) {
      const ratio = ratioOf(c(chart), c("paper"));
      expect(ratio, `${chart} ${ratio.toFixed(2)}:1`).toBeGreaterThanOrEqual(3);
    }
  });

  it("gives the night look its own set, the series apart from each other", () => {
    expect(PRESETS.night["chart-3"]).toBe(NIGHT_CHARTS["chart-3"]);
    const c = lookColors({});
    expect(new Set(CHARTS.map((k) => c(k).join(","))).size).toBe(CHARTS.length);
  });
});
