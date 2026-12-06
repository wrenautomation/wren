/// <reference types="node" />
import { readdirSync, readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import {
  applyTheme,
  BASE,
  dropPreloadedLook,
  GLASS,
  lookInScheme,
  NIGHT_LINES,
  PRESETS,
  type PresetName,
  RETIRED,
  readTheme,
  TOKENS,
  themeVars,
  withGlass,
} from "./theme.js";

const PRESET_NAMES = Object.keys(PRESETS) as PresetName[];

describe("readTheme", () => {
  describe("preset names", () => {
    it("returns a copy of the named preset", () => {
      expect(readTheme("night")).toEqual(PRESETS.night);
      expect(readTheme("night")).not.toBe(PRESETS.night);
    });

    it("returns an empty theme for wren", () => {
      expect(readTheme("wren")).toEqual({});
    });

    it("does not change PRESETS when a result is mutated", () => {
      const t = readTheme("night");
      t.accent = "red";
      t.font = "serif";
      expect(PRESETS.night.accent).toBe("#f2f2f2");
      expect("font" in PRESETS.night).toBe(false);
    });

    it("returns {} for an unknown, wrong-case or non-string preset", () => {
      expect(readTheme("nope")).toEqual({});
      expect(readTheme("")).toEqual({});
      expect(readTheme("Night")).toEqual({});
      expect(readTheme({ preset: ["night"] })).toEqual({});
      expect(readTheme({ preset: { night: true } })).toEqual({});
      expect(readTheme({ preset: 1 })).toEqual({});
    });

    it("returns {} for names inherited from Object.prototype", () => {
      for (const name of ["__proto__", "constructor", "toString", "hasOwnProperty", "valueOf"]) {
        expect(readTheme(name)).toEqual({});
        expect(readTheme({ preset: name })).toEqual({});
      }
    });
  });

  describe("input that isn't a plain object", () => {
    it.each([
      ["null", null],
      ["undefined", undefined],
      ["a number", 42],
      ["a boolean", true],
      ["a function", () => ({ accent: "red" })],
      ["an array", ["night"]],
      ["an array of pairs", [["accent", "red"]]],
    ])("returns {} for %s", (_label, raw) => {
      expect(readTheme(raw)).toEqual({});
    });
  });

  describe("objects", () => {
    it("starts from the preset and lets overrides win", () => {
      expect(readTheme({ preset: "night", accent: "red", font: "serif" })).toEqual({
        ...PRESETS.night,
        accent: "red",
        font: "serif",
      });
    });

    it("keeps the preset value when the override is dropped", () => {
      expect(readTheme({ preset: "night", accent: "" }).accent).toBe(PRESETS.night.accent);
      expect(readTheme({ preset: "night", accent: "a;b" }).accent).toBe(PRESETS.night.accent);
    });

    it("reads tokens with no preset", () => {
      expect(readTheme({ accent: "red", "ink-2": "#333" })).toEqual({
        accent: "red",
        "ink-2": "#333",
      });
    });

    it("does not keep the preset key itself", () => {
      expect(readTheme({ preset: "wren" })).toEqual({});
      expect(readTheme({ preset: "nope", accent: "red" })).toEqual({ accent: "red" });
    });

    it("drops unknown keys", () => {
      expect(readTheme({ accent: "red", colour: "blue", "--ui-ink": "#000", Accent: "x" })).toEqual(
        {
          accent: "red",
        },
      );
    });

    it("ignores inherited keys", () => {
      expect(readTheme(Object.create({ accent: "red" }))).toEqual({});
    });

    it("turns finite numbers into strings (-0 as 0); drops NaN and Infinity", () => {
      expect(readTheme({ "display-weight": 600, radius: 0, "display-squeeze": 0.5 })).toEqual({
        "display-weight": "600",
        radius: "0",
        "display-squeeze": "0.5",
      });
      expect(readTheme({ frame: -0 })).toEqual({ frame: "0" });
      expect(
        readTheme({
          frame: Number.NaN,
          "main-width": Number.POSITIVE_INFINITY,
          radius: -Infinity,
        }),
      ).toEqual({});
    });

    it("drops values that aren't strings or numbers", () => {
      expect(
        readTheme({
          accent: true,
          ink: null,
          paper: undefined,
          canvas: ["red"],
          font: { family: "serif" },
          frame: 1n,
          "main-width": Symbol("x"),
        }),
      ).toEqual({});
    });

    it("trims, drops blanks, and caps a trimmed value at 300 characters", () => {
      expect(readTheme({ accent: "  red\n", font: "\tserif " })).toEqual({
        accent: "red",
        font: "serif",
      });
      expect(readTheme({ accent: "", ink: "   ", paper: "\n\t" })).toEqual({});
      const v = "a".repeat(300);
      expect(readTheme({ font: `  ${v}  ` })).toEqual({ font: v });
      expect(readTheme({ font: "a".repeat(301) })).toEqual({});
    });

    it.each([
      ["a semicolon", "red; background: blue"],
      ["an open brace", "red {"],
      ["a close brace", "red }"],
      ["a less-than", "red <"],
      ["a greater-than", "</style>"],
      ["an exclamation mark", "red !important"],
      ["a backslash", "u\\72l(x)"],
      ["url(", "url(https://evil.example/x.png)"],
      ["URL( in caps", "URL(https://evil.example/x.png)"],
      ["mixed-case url(", "Url(x)"],
      ["url( mid-value", "red url(x)"],
      ["@import", "@import 'x.css'"],
      ["@IMPORT in caps", "@IMPORT 'x.css'"],
      ["image-set(", 'image-set("https://evil.example/p.png" 1x)'],
      ["-webkit-image-set(", '-webkit-image-set("https://evil.example/p.png" 1x)'],
      ["cross-fade(", "cross-fade(red, blue)"],
      ["a spaced url (", "url (x)"],
      ["a call hidden by a comment", "ur/**/l(x)"],
      ["a bare paren", "(x)"],
      ["a call inside an allowed one", "color-mix(in srgb, image(x) 50%, red)"],
    ])("drops a value containing %s", (_label, value) => {
      expect(readTheme({ accent: value })).toEqual({});
    });

    it("keeps safe values that use quotes, commas, parens and slashes", () => {
      const theme = {
        font: '"Iowan Old Style", Georgia, serif',
        scrim: "rgb(0 0 0 / 0.5)",
        shadow: "0 8px 24px var(--ui-scrim)",
        ease: "cubic-bezier(0.2, 0, 0, 1)",
      };
      expect(readTheme(theme)).toEqual(theme);
    });

    it("drops only the bad token, not the rest", () => {
      expect(readTheme({ accent: "red;", ink: "#111", paper: "url(x)", canvas: "#fff" })).toEqual({
        ink: "#111",
        canvas: "#fff",
      });
    });
  });

  describe("prototype pollution", () => {
    it("does not pollute or leak through a JSON __proto__ key", () => {
      const raw: unknown = JSON.parse('{"__proto__":{"accent":"red","polluted":"yes"}}');
      const theme = readTheme(raw);
      expect(theme).toEqual({});
      expect(Object.getPrototypeOf(theme)).toBe(Object.prototype);
      expect(theme.accent).toBeUndefined();
      expect(({} as Record<string, unknown>).polluted).toBeUndefined();
      expect(({} as Record<string, unknown>).accent).toBeUndefined();
    });

    it("does not pollute through a nested __proto__ alongside real tokens", () => {
      const raw: unknown = JSON.parse(
        '{"preset":"night","__proto__":{"ink":"red"},"accent":"blue"}',
      );
      const theme = readTheme(raw);
      expect(theme).toEqual({ ...PRESETS.night, accent: "blue" });
      expect(Object.getPrototypeOf(theme)).toBe(Object.prototype);
      expect(({} as Record<string, unknown>).ink).toBeUndefined();
    });

    it("drops constructor and prototype keys", () => {
      const raw: unknown = JSON.parse(
        '{"constructor":{"prototype":{"accent":"red"}},"prototype":"x"}',
      );
      const theme = readTheme(raw);
      expect(theme).toEqual({});
      expect(Object.hasOwn(theme, "constructor")).toBe(false);
      expect(({} as Record<string, unknown>).accent).toBeUndefined();
    });

    it("drops a string constructor value", () => {
      expect(Object.hasOwn(readTheme({ constructor: "red", accent: "blue" }), "constructor")).toBe(
        false,
      );
    });
  });
});

describe("themeVars", () => {
  it("maps each token to --ui-<token>", () => {
    expect(themeVars({ ink: "#3552d4", "ink-2": "#4b5563" })).toEqual({
      "--ui-ink": "#3552d4",
      "--ui-ink-2": "#4b5563",
    });
  });

  it("drops unknown keys, empty and non-string values", () => {
    expect(themeVars({})).toEqual({});
    expect(
      themeVars({ canvas: "red", colour: "blue", "--ui-ink": "#000" } as Record<string, string>),
    ).toEqual({ "--ui-canvas": "red" });
    const theme = {
      accent: "",
      ink: 0,
      paper: null,
      canvas: undefined,
      "font-display": "serif",
    } as unknown as Record<string, string>;
    expect(themeVars(theme)).toEqual({ "--ui-font-display": "serif" });
  });

  it("drops a __proto__ key from parsed JSON", () => {
    const theme = JSON.parse('{"__proto__":{"accent":"red"},"ink":"#111"}') as Record<
      string,
      string
    >;
    const vars = themeVars(theme);
    expect(vars).toEqual({ "--ui-ink": "#111" });
    expect(Object.getPrototypeOf(vars)).toBe(Object.prototype);
  });

  it("a bare zero length becomes 0px; a unit, a non-zero or a non-length token stays", () => {
    for (const key of ["radius", "frame", "main-width"] as const)
      expect(themeVars({ [key]: "0" })[`--ui-${key}`], key).toBe("0px");
    for (const zero of ["0.0", "00", ".0", "-0", "+0.00"])
      expect(themeVars({ radius: zero })["--ui-radius"], zero).toBe("0px");
    expect(themeVars({ frame: "0em", "main-width": "0.5", radius: "18px" })).toMatchObject({
      "--ui-frame": "0em",
      "--ui-main-width": "0.5",
      "--ui-radius": "18px",
    });
    for (const key of ["display-squeeze", "display-weight", "canvas"] as const)
      expect(themeVars({ [key]: "0" }), key).toEqual({ [`--ui-${key}`]: "0" });
  });
});

// D4b: the base marks links and live things blue and sets Schibsted's figures; a look with its
// own accent or font takes them back.
describe("tokens that follow a look", () => {
  it("gives the blue marks back to a look that sets its own accent", () => {
    const v = themeVars({ accent: "#3552d4" });
    for (const k of ["link", "focus", "live", "chart-1"])
      expect(v[`--ui-${k}`], k).toBe("var(--ui-accent)");
    expect(themeVars({})).toEqual({});
  });

  it("keeps a mark the look sets itself, and night's own blues", () => {
    expect(themeVars({ accent: "#3552d4", link: "#123456" })["--ui-link"]).toBe("#123456");
    expect(themeVars(readTheme("night"))["--ui-link"]).toBe(PRESETS.night.link);
  });

  it("gives a look with its own font tabular figures back", () => {
    expect(themeVars({ font: "Georgia, serif" })["--ui-numeric"]).toBe("tabular-nums");
    expect(themeVars({ font: "Georgia, serif", numeric: "normal" })["--ui-numeric"]).toBe("normal");
    expect(themeVars({ accent: "#3552d4" })["--ui-numeric"]).toBeUndefined();
  });

  it("marks a brand look in its own accent", () => {
    const v = themeVars(readTheme({ preset: "night", brand: { color: "#1d5a45" } }));
    expect(v["--ui-link"]).toBe("var(--ui-accent)");
    expect(v["--ui-chart-1"]).toBe("var(--ui-accent)");
  });

  it("gives a dark client brand the night lines and a light one the day lines", () => {
    const dark = readTheme({
      preset: "wren",
      brand: { color: "#7969a3", variant: "tint", scheme: "dark" },
    });
    const light = readTheme({
      preset: "wren",
      brand: { color: "#7969a3", variant: "tint", scheme: "light" },
    });
    expect(dark["line-5"]).toBe(NIGHT_LINES["line-5"]);
    expect(light["line-5"]).toBeUndefined();
  });
});

describe("applyTheme", () => {
  function fakeElement(initial: Record<string, string> = {}) {
    const props = new Map(Object.entries(initial));
    const style = {
      getPropertyValue: (k: string) => props.get(k) ?? "",
      setProperty: (k: string, v: string) => {
        props.set(k, v);
      },
      removeProperty: (k: string) => {
        const was = props.get(k) ?? "";
        props.delete(k);
        return was;
      },
    };
    return { el: { style, dataset: {} } as unknown as HTMLElement, props };
  }

  it("sets each token as a custom property", () => {
    const { el, props } = fakeElement();
    applyTheme({ canvas: "red", frame: "0" }, el);
    expect(Object.fromEntries(props)).toEqual({ "--ui-canvas": "red", "--ui-frame": "0px" });
  });

  it("leaves unrelated properties alone", () => {
    const { el, props } = fakeElement({ color: "blue", "--ui-ink": "#000" });
    applyTheme({ accent: "red" }, el);
    expect(props.get("color")).toBe("blue");
    expect(props.get("--ui-ink")).toBe("#000");
  });

  it("undo removes properties that weren't set before", () => {
    const { el, props } = fakeElement();
    const undo = applyTheme({ accent: "red", ink: "#111" }, el);
    undo();
    expect(props.size).toBe(0);
  });

  it("undo restores prior values", () => {
    const { el, props } = fakeElement({ "--ui-accent": "blue", color: "green" });
    const undo = applyTheme({ accent: "red", ink: "#111" }, el);
    expect(props.get("--ui-accent")).toBe("red");
    undo();
    expect(Object.fromEntries(props)).toEqual({ "--ui-accent": "blue", color: "green" });
  });

  it("a preloaded look comes off whole, so the real look's undo doesn't bring it back", () => {
    const { el, props } = fakeElement({
      "--ui-canvas": "#101014",
      "--ui-ink": "#eee",
      color: "green",
    });
    (el as unknown as { dataset: Record<string, string> }).dataset = {
      lookPreload: "--ui-canvas --ui-ink",
    };
    dropPreloadedLook(el);
    const undo = applyTheme({ accent: "red" }, el);
    undo();
    expect(Object.fromEntries(props)).toEqual({ color: "green" });
    expect(el.dataset.lookPreload).toBeUndefined();
  });

  it("undo leaves properties the theme did not set", () => {
    const { el, props } = fakeElement();
    const undo = applyTheme({ accent: "red" }, el);
    props.set("--ui-ink", "#222");
    undo();
    expect(Object.fromEntries(props)).toEqual({ "--ui-ink": "#222" });
  });

  it("nested applies undo back to the original in reverse order", () => {
    const { el, props } = fakeElement({ "--ui-canvas": "blue" });
    const undoA = applyTheme({ canvas: "red" }, el);
    const undoB = applyTheme({ canvas: "green", ink: "#111" }, el);
    undoB();
    expect(Object.fromEntries(props)).toEqual({ "--ui-canvas": "red" });
    undoA();
    expect(Object.fromEntries(props)).toEqual({ "--ui-canvas": "blue" });
  });

  it("does nothing for an empty theme", () => {
    const { el, props } = fakeElement({ "--ui-accent": "blue" });
    const undo = applyTheme({}, el);
    undo();
    expect(Object.fromEntries(props)).toEqual({ "--ui-accent": "blue" });
  });
});

describe("PRESETS", () => {
  it("each passes readTheme unchanged (so uses only TOKENS)", () => {
    for (const name of PRESET_NAMES) {
      expect(readTheme({ preset: name }), name).toEqual(PRESETS[name]);
      expect(readTheme({ ...PRESETS[name] }), name).toEqual(PRESETS[name]);
    }
  });
});

describe("TOKENS match tailwind.css", () => {
  const css = readFileSync(new URL("./tailwind.css", import.meta.url), "utf8");
  /** The parts read tokens in Tailwind classes: `bg-(--ui-accent)`. */
  // the portal reads tokens too (the batch hover card): a scan of this package alone called them unused (WA-1545)
  const source = (dir: string) =>
    readdirSync(new URL(dir, import.meta.url), { recursive: true })
      .map(String)
      .filter((f) => /\.tsx?$/.test(f) && !f.includes("node_modules"))
      .map((f) => readFileSync(new URL(`${dir}${f}`, import.meta.url), "utf8"));
  const classes = [...source("./"), ...source("../../../apps/portal/web/src/")].join("\n");

  it("tailwind.css or a class reads every token", () => {
    const read = (token: string) =>
      new RegExp(`(var\\(\\s*|\\()--ui-${token}(?![a-z0-9-])`).test(`${css}\n${classes}`);
    expect(TOKENS.filter((t) => !read(t))).toEqual([]);
  });

  it("BASE is the first :root as declared", () => {
    const root = css.slice(css.indexOf(":root {"), css.indexOf("}", css.indexOf(":root {")));
    for (const [token, value] of Object.entries(BASE)) {
      const m = new RegExp(`--ui-${token}:\\s*([^;]+);`).exec(root);
      expect([token, m?.[1]?.trim()]).toEqual([token, value]);
    }
  });

  it("every --ui-* property tailwind.css declares is in TOKENS", () => {
    const declared = new Set([...css.matchAll(/--ui-([a-z0-9-]+):/g)].map((m) => m[1]));
    expect(declared.size).toBeGreaterThan(0);
    const known = new Set<string>(TOKENS);
    expect([...declared].filter((d) => d === undefined || !known.has(d))).toEqual([]);
  });

  it("every token a part reads is declared", () => {
    const text = `${css}\n${classes}`;
    // set in place: `[--ui-gap:8px]`, `"--ui-x": …`
    const set = [...text.matchAll(/["'[]--ui-([a-z0-9-]+)["':]/g)].map((m) => m[1]);
    // Granule's knobs (--ui-motion-*): made from tune.json, not theme tokens
    const tune = readFileSync(new URL("./tune.css", import.meta.url), "utf8");
    const knobs = [...tune.matchAll(/--ui-([a-z0-9-]+):/g)].map((m) => m[1]);
    const known = new Set<string | undefined>([...TOKENS, ...set, ...knobs]);
    // a whole name only: `var(--ui-line-${n})` is built at run time
    const read = [...text.matchAll(/(?:var\(\s*|\()--ui-([a-z0-9-]*[a-z0-9])(?=[),])/g)].map(
      (m) => m[1],
    );
    expect([...new Set(read)].filter((r) => !known.has(r))).toEqual([]);
  });
});

describe("retired looks and the glass", () => {
  it("reads the old raycast names as their heirs and the rest as the base", () => {
    expect(readTheme("raycast")).toEqual({});
    expect(readTheme("raycast-night")).toEqual(PRESETS.night);
    expect(readTheme({ preset: "raycast-night", accent: "#123456" }).canvas).toBe(
      PRESETS.night.canvas,
    );
    for (const gone of ["soft", "editorial", "aurora", "brutal"])
      expect(readTheme(gone)).toEqual({});
    expect(RETIRED.raycast).toBe("wren");
  });

  it("puts the glass for the look's scheme on top", () => {
    expect(withGlass({})).toEqual({ ...GLASS.light });
    expect(withGlass(PRESETS.night)).toEqual({ ...PRESETS.night, ...GLASS.dark });
    expect(withGlass({ scheme: "dark", accent: "#123456" }).window).toBe(GLASS.dark.window);
    expect(GLASS.light.backdrop).toContain("radial-gradient(");
  });

  it("never takes a fetch in a backdrop", () => {
    expect(readTheme({ backdrop: "url(https://x.test/a.png)" }).backdrop).toBeUndefined();
    expect(readTheme({ backdrop: "image-set('a.png' 1x)" }).backdrop).toBeUndefined();
  });
});

describe("lookInScheme", () => {
  it("swaps a preset, or none, for Light or Night", () => {
    expect(readTheme(lookInScheme(undefined, "dark"))).toEqual(readTheme("night"));
    expect(readTheme(lookInScheme("night", "light"))).toEqual({ scheme: "light" });
    expect(readTheme(lookInScheme({ preset: "wren", radius: "4px" }, "dark"))).toMatchObject({
      scheme: "dark",
      radius: "4px",
    });
  });

  it("keeps a brand's colour in the other scheme", () => {
    const brand = { color: "#2f6fd6", scheme: "light" };
    const night = readTheme(lookInScheme({ brand }, "dark"));
    expect(night.scheme).toBe("dark");
    expect(night.paper).not.toBe(readTheme({ brand }).paper);
    expect(readTheme(lookInScheme({ brand: { ...brand, scheme: "dark" } }, "light"))).toEqual(
      readTheme({ brand, preset: "wren" }),
    );
  });

  it("beats a typed scheme", () => {
    expect(readTheme(lookInScheme({ scheme: "light" }, "dark")).scheme).toBe("dark");
  });
});
