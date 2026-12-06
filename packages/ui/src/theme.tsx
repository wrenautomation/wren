/**
 * A look for the kit, as data. Each key is a kit token without its `--ui-` prefix, the same name
 * a stylesheet uses; leave one out and it keeps Wren's. A client's brand is one of these, stored
 * with the client, not a fork of the kit.
 */
import { useLayoutEffect } from "react";
import { brandTheme, readBrand } from "./palette-brand.js";

/** Every token tailwind.css declares. The first group is what a theme usually sets; the rest follow it. */
export const TOKENS = [
  "scheme",
  "canvas",
  "paper",
  "ink",
  "ink-2",
  "ink-3",
  "accent",
  "on-accent",
  "good",
  "good-ink",
  "bad",
  "needs",
  "warn",
  "warn-ink",
  "shade",
  "font",
  "font-display",
  "numeric",
  "display-weight",
  "display-squeeze",
  "label-case",
  "label-tracking",
  "button-case",
  "button-tracking",
  "button-weight",
  "radius",
  "frame",
  "main-width",
  "ease",
  "spring",
  "leave",
  "expo",
  "back",
  // The map's line colours, one per offer (the metro reads them by name).
  "line-0",
  "line-1",
  "line-2",
  "line-3",
  "line-4",
  "line-5",
  "line-6",
  "line-7",
  "line-out",
  // Glass only (Wren's workspace, `withGlass`): image layers behind the window (gradients, never a fetch) and film grain.
  "backdrop",
  "grain",
  "lift",
  // Terminal block: dark in both looks.
  "term",
  "term-ink",
  "term-dim",
  "term-prompt",
  "term-bad",
  "scroll-thumb",
  // Made from the ones above by default.
  "tile",
  "window",
  "window-blur",
  "wash",
  "band",
  "on-ink",
  "hair",
  "edge",
  "fill",
  "hover",
  "glass",
  "primary",
  "active",
  "link",
  "focus",
  "live",
  "best",
  "press-edge",
  "accent-wash",
  "accent-tint",
  "good-tint",
  "bad-tint",
  "warn-tint",
  "needs-tint",
  "scrim",
  "graph",
  "radius-panel",
  "radius-sheet",
  "rim",
  "raise",
  "float",
  "float-paper",
  "drop",
  "shadow",
  "ground",
  "chart-1",
  "chart-2",
  "chart-3",
  "chart-4",
  "chart-5",
  "cue-1",
  "cue-2",
  "cue-3",
  "cue-4",
  "cue-5",
  "cue-6",
  "cue-7",
  "cue-8",
] as const;

export type Token = (typeof TOKENS)[number];
export type Theme = Partial<Record<Token, string>>;

const KNOWN: ReadonlySet<string> = new Set(TOKENS);
/** The tokens CSS makes from the others: a brand drops a preset's, so they follow its colors. */
const DERIVED = TOKENS.slice(TOKENS.indexOf("tile"));

/** Lengths the kit does math on: a bare 0 there breaks calc(), so it becomes 0px. */
const LENGTHS: ReadonlySet<string> = new Set([
  "radius",
  "radius-panel",
  "radius-sheet",
  "frame",
  "main-width",
]);

/**
 * The set tokens as tailwind.css ships them (its first `:root`), so a preview can start clean
 * instead of from whatever look the page wears. A test keeps the two the same.
 */
export const BASE: Theme = {
  scheme: "light",
  canvas: "#eef0f3",
  paper: "#fff",
  ink: "#16161a",
  "ink-2": "#3a3a42",
  "ink-3": "color-mix(in srgb, #55555e 68%, #16161a)", // v116's deepInk3
  accent: "#1d1d22", // v116's ink button; blue marks links and live things (tailwind.css)
  "on-accent": "#fff",
  good: "#17803d",
  "good-ink": "#0f5f2c",
  bad: "#a8150f",
  needs: "#ad1457",
  warn: "#b7791f",
  "warn-ink": "#74490a",
  shade: "#14182a",
  font: '"Schibsted Grotesk Variable", ui-sans-serif, system-ui, sans-serif',
  "font-display": "var(--ui-font)",
  numeric: "normal", // Schibsted's tnum sets , . : at figure width; readTheme brings tnum back for another font
  "display-weight": "600",
  "display-squeeze": "0.6",
  "label-case": "none",
  "label-tracking": "0",
  "button-case": "none",
  "button-tracking": "0",
  "button-weight": "600",
  radius: "8px",
  frame: "12px",
  "main-width": "1240px",
  ease: "cubic-bezier(0.16, 1, 0.3, 1)",
  spring: "cubic-bezier(0.2, 0.9, 0.25, 1.12)",
  "line-0": "#6a5a93",
  "line-1": "#4f62c8",
  "line-2": "#c0567f",
  "line-3": "#2e8545",
  "line-4": "#1f8a8a",
  "line-5": "#2d6fc0",
  "line-6": "#6f8a2a",
  "line-7": "#87508a",
  "line-out": "#3d4785",
  backdrop: "none",
  grain: "0",
  lift: "0 0 0 1px color-mix(in srgb, var(--ui-paper) 60%, transparent), 0 10px 30px rgb(40 50 90 / 0.08)",
};

/** The line colours at night: lighter, each 3:1 or more on the night paper. */
export const NIGHT_LINES = {
  "line-0": "#a596d6",
  "line-1": "#9aa6f2",
  "line-2": "#e588ac",
  "line-3": "#5fc27c",
  "line-4": "#4fc4c4",
  "line-5": "#79aef0",
  "line-6": "#a9c25f",
  "line-7": "#d39ad6",
  "line-out": "#7f89bd",
} satisfies Theme;

/** The chart series at night (chart-1 is the accent): the same hues, each 3:1 or more on the night paper. */
export const NIGHT_CHARTS = {
  "chart-2": "#d95926",
  "chart-3": "#199e70",
  "chart-4": "#c98500",
  "chart-5": "#d55181",
} satisfies Theme;

/** Ready-made looks. `wren` is the kit as it ships: Raycast light (v116, without its glass). */
export const PRESETS = {
  wren: {},
  // Raycast dark (William 11-30: "darker black", not grey), with an opaque paper: a see-through card would leave menus see-through.
  night: {
    scheme: "dark",
    canvas: "#08080a",
    paper: "#161619",
    tile: "#101013",
    ink: "#f2f2f2",
    "ink-2": "#bdbdc2",
    "ink-3": "color-mix(in srgb, #9a9aa2 68%, #f2f2f2)",
    accent: "#f2f2f2",
    "on-accent": "#111",
    link: "#8aa8ff",
    focus: "#fff",
    "chart-1": "#7f9dff",
    live: "#7f9dff",
    good: "#5fb37c",
    "good-ink": "#7cc796",
    bad: "#ff8a80",
    needs: "#ff80ab",
    warn: "#e09a4f",
    "warn-ink": "#ebb377",
    shade: "#000",
    scrim: "rgb(0 0 0 / 0.55)",
    raise: "0 0 0 1px var(--ui-hair), 0 6px 18px -8px rgb(0 0 0 / 0.6)",
    // a step up from paper: a card over cards still reads as on top
    "float-paper": "#1f1f23",
    drop: "rgb(0 0 0 / 0.6)",
    lift: "0 0 0 1px rgb(255 255 255 / 0.1), 0 30px 80px -24px rgb(0 0 0 / 0.7)",
    ...NIGHT_LINES,
    ...NIGHT_CHARTS,
  },
} satisfies Record<string, Theme>;

/** Names a look had before 11-28 that still read as one: the rest fall to the base. */
export const RETIRED: Readonly<Record<string, PresetName>> = {
  raycast: "wren",
  "raycast-night": "night",
};

/**
 * The glass Wren's own workspace wears over any look (never a client's): v116's pastel wall and
 * glass sidebar by day, v119's graphite at night. `setLook` refuses these tokens for a client.
 */
export const GLASS = {
  light: {
    canvas: "#e2e6ef",
    tile: "#f5f6f8", // the wall's canvas would darken the derived tile
    // the style set's veil (deepInk3 in its variants.mjs) over WALL.light: the wall at about half
    backdrop:
      "linear-gradient(rgb(244 246 250 / 0.55), rgb(244 246 250 / 0.55)), radial-gradient(70% 90% at 8% 8%, #adc6f4 0, transparent 62%), radial-gradient(60% 80% at 92% 18%, #f4c4d8 0, transparent 60%), radial-gradient(70% 70% at 58% 104%, #bfe3c6 0, transparent 62%)",
    window: "rgb(255 255 255 / 0.62)",
    "window-blur": "blur(36px) saturate(1.6)",
    ground: "transparent", // the sidebar is the bare glass, as v116's side panel
  },
  // the day wall's three glows, deep and dim on near black; the glass lets a faint tint through
  dark: {
    canvas: "#08080a",
    tile: "#101013",
    backdrop:
      "linear-gradient(rgb(6 6 8 / 0.3), rgb(6 6 8 / 0.3)), radial-gradient(70% 90% at 8% 8%, #283f86 0, transparent 62%), radial-gradient(60% 80% at 92% 18%, #5c2a55 0, transparent 60%), radial-gradient(70% 70% at 58% 104%, #17503a 0, transparent 62%)",
    window: "rgb(20 20 23 / 0.78)",
    "window-blur": "blur(36px) saturate(1.6)",
    ground: "transparent", // the sidebar is the bare glass, as by day
  },
} satisfies Record<"light" | "dark", Theme>;

/** `theme` under the glass for its scheme: Wren's workspace only. */
export const withGlass = (theme: Theme): Theme => ({
  ...theme,
  ...GLASS[theme.scheme === "dark" ? "dark" : "light"],
});

/** Each look's name in the gallery. */
export const LOOK_NAMES: Readonly<Record<PresetName, string>> = { wren: "Light", night: "Night" };

/** One line each, for the gallery. */
export const LOOK_NOTES: Readonly<Record<PresetName, string>> = {
  wren: "White pages, soft greys, ink buttons.",
  night: "Graphite, white ink.",
};

export type PresetName = keyof typeof PRESETS;

/** Characters a token never needs, so stored data can't reach past its own value. */
const UNSAFE = /[;{}<>!\\]|@import/i;
/** The only CSS calls a token may make. None fetches anything: no url(), image-set(), src(). */
const CALLS: ReadonlySet<string> = new Set([
  "linear-gradient",
  "radial-gradient",
  "conic-gradient",
  "repeating-linear-gradient",
  "repeating-radial-gradient",
  "rgb",
  "rgba",
  "hsl",
  "hsla",
  "hwb",
  "lab",
  "lch",
  "oklab",
  "oklch",
  "color",
  "color-mix",
  "var",
  "calc",
  "min",
  "max",
  "clamp",
  "cubic-bezier",
  "steps",
]);
const safe = (v: string) =>
  !UNSAFE.test(v) &&
  [...v.matchAll(/([\w-]*)\s*\(/g)].every((m) => CALLS.has((m[1] ?? "").toLowerCase()));
/** "0", "0.0", ".0": a zero a stylesheet would take, but calc() won't. */
const ZERO = /^[+-]?(0+\.?0*|\.0+)$/;

/**
 * A theme from stored or typed-in data: a preset's name, or an object of tokens with an optional
 * `preset` to start from and an optional `brand` (palette-brand.ts) to color it. Typed tokens
 * beat the brand's, the brand's beat the preset's. What it can't use is dropped, never thrown on,
 * so a bad value costs one token, not the page.
 */
export function readTheme(raw: unknown): Theme {
  if (typeof raw === "string") return preset(raw);
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return {};
  const input = raw as Record<string, unknown>;
  const theme: Theme = { ...preset(input.preset) };
  const brand = readBrand(input.brand);
  if (brand) {
    for (const t of DERIVED) delete theme[t];
    // The map's lines follow the brand's scheme: the night set on a dark brand, else Wren's.
    for (const k of Object.keys(NIGHT_LINES)) delete theme[k as Token];
    Object.assign(theme, brandTheme(brand).theme, brand.scheme === "dark" ? NIGHT_LINES : {});
  }
  for (const [key, value] of Object.entries(input)) {
    if (!KNOWN.has(key)) continue;
    const v = typeof value === "number" && Number.isFinite(value) ? String(value) : value;
    if (typeof v !== "string") continue;
    const clean = v.trim();
    if (clean && clean.length <= (key === "backdrop" ? 800 : 300) && safe(clean))
      theme[key as Token] = clean;
  }
  return theme;
}

/**
 * A stored look (anything `readTheme` reads) forced to day or night: a preset becomes Light or
 * Night, a brand keeps its colour in the other scheme. Typed tokens still win (WA-1602).
 */
export function lookInScheme(raw: unknown, scheme: "light" | "dark"): unknown {
  const preset: PresetName = scheme === "dark" ? "night" : "wren";
  const o =
    raw && typeof raw === "object" && !Array.isArray(raw) ? (raw as Record<string, unknown>) : {};
  const brand = o.brand && typeof o.brand === "object" ? { brand: { ...o.brand, scheme } } : {};
  // `scheme` typed too: Light has none, and a page that was dark must hear it
  return { ...o, preset, scheme, ...brand };
}

function preset(name: unknown): Theme {
  if (typeof name !== "string") return {};
  const n = Object.hasOwn(RETIRED, name) ? RETIRED[name] : name;
  return n && Object.hasOwn(PRESETS, n) ? { ...PRESETS[n as PresetName] } : {};
}

function varsOf(theme: Theme): Record<string, string> {
  const vars: Record<string, string> = {};
  for (const [key, value] of Object.entries(theme))
    if (KNOWN.has(key) && typeof value === "string" && value)
      vars[`--ui-${key}`] = LENGTHS.has(key) && ZERO.test(value.trim()) ? "0px" : value;
  return vars;
}

/** What the base colours blue, since its accent is ink: a look with its own accent takes them back. */
const ACCENT_MARKS = ["link", "focus", "live", "chart-1"] as const;

/**
 * The theme as CSS custom properties: {"--ui-accent": "#3552d4"}. The base's blue marks and
 * Schibsted figures suit only its own accent and font (D4b): a look that sets its own takes them back.
 */
export function themeVars(theme: Theme): Record<string, string> {
  const follows: Theme = {};
  if (theme.accent) for (const t of ACCENT_MARKS) follows[t] = "var(--ui-accent)";
  if (theme.font) follows.numeric = "tabular-nums";
  return varsOf({ ...follows, ...theme });
}

/** A look whole, for a preview or a scan: `BASE` under the look. */
export function wholeVars(look: Theme): Record<string, string> {
  return { ...varsOf(BASE), ...themeVars(look) };
}

/** Put `theme` on `el` (the page's root by default). Returns the undo. */
export function applyTheme(theme: Theme, el: HTMLElement = document.documentElement): () => void {
  const vars = Object.entries(themeVars(theme));
  const before = vars.map(([k]) => [k, el.style.getPropertyValue(k)] as const);
  for (const [k, v] of vars) el.style.setProperty(k, v);
  // `data-scheme`: for what CSS vars can't switch (an <img> src, e.g. the brand mark's dark file)
  const scheme = el.dataset.scheme;
  if (theme.scheme) el.dataset.scheme = String(theme.scheme);
  return () => {
    for (const [k, v] of before) {
      if (v) el.style.setProperty(k, v);
      else el.style.removeProperty(k);
    }
    if (scheme === undefined) delete el.dataset.scheme;
    else el.dataset.scheme = scheme;
  };
}

/**
 * Takes off the look a page put on before its app loaded (the portal's public/look.js), once the
 * real one is known, so none of its tokens outlive it.
 */
export function dropPreloadedLook(root: HTMLElement = document.documentElement) {
  const keys = root.dataset.lookPreload;
  if (keys === undefined) return;
  for (const k of keys.split(" ")) root.style.removeProperty(k);
  delete root.dataset.lookPreload;
  delete root.dataset.scheme;
}

/**
 * Keeps `theme` on the page's root while the caller is on screen, so the body, the scrim and
 * the phone's browser bar all match it.
 */
export function usePageTheme(theme: Theme | undefined) {
  // A string, so a new but equal theme object each render doesn't re-apply it.
  const key = JSON.stringify(theme ?? {});
  useLayoutEffect(() => {
    const t = JSON.parse(key) as Theme;
    if (!Object.keys(t).length) return;
    const root = document.documentElement;
    dropPreloadedLook(root);
    const undo = applyTheme(t, root);
    // Grain is a fixed layer over the page: drawn only when a look asks for it.
    const grain = Number(t.grain) > 0;
    if (grain) root.dataset.grain = "";
    const bar = document.querySelector<HTMLMetaElement>('meta[name="theme-color"]');
    const was = bar?.content;
    const canvas = getComputedStyle(root).getPropertyValue("--ui-canvas").trim();
    if (bar && canvas) bar.content = canvas;
    return () => {
      undo();
      if (grain) delete root.dataset.grain;
      if (bar && was !== undefined) bar.content = was;
    };
  }, [key]);
}
