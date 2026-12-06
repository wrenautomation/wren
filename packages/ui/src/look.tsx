/**
 * A workspace's look as settings rows: Wren's colors, one brand color (palette-brand.ts) or typed
 * colors, with a live preview on the kit's own parts and, for a brand, its contrast report. It
 * edits what `readTheme` reads and hands it to `onSave`; who may save is the caller's business.
 */
import { useEffect, useMemo, useRef, useState } from "react";
import { Input } from "./components/ui/input.js";
import { Select } from "./components/ui/select.js";
import { Button, Seg, Tag } from "./controls.js";
import { Icon } from "./icons.js";
import {
  type BrandInput,
  brandColorsOf,
  brandTheme,
  CONTRASTS,
  type ContrastLine,
  type Ground,
  HARMONIES,
  readBrand,
  VARIANTS,
} from "./palette-brand.js";
import { SettingsGroup, SettingsRow } from "./preferences.js";
import {
  lookInScheme,
  PRESETS,
  type PresetName,
  RETIRED,
  readTheme,
  type Token,
  wholeVars,
} from "./theme.js";

/** What `readTheme` reads: a preset's name, an object of tokens, or null for Wren's. */
export type Look = string | Record<string, unknown> | null;
type Mode = "preset" | "manual" | "brand";

/** Wren's colors as tailwind.css ships them, so a typed look starts from real values. */
export const WREN_COLORS: Partial<Record<Token, string>> = {
  canvas: "#eef0f3",
  paper: "#ffffff",
  ink: "#16161a",
  "ink-2": "#3a3a42",
  accent: "#1d1d22",
  "on-accent": "#ffffff",
  good: "#17803d",
  bad: "#a8150f",
};
const TYPED = Object.keys(WREN_COLORS) as Token[];

const NAMES: Partial<Record<Token | Ground, string>> = {
  canvas: "Ground",
  paper: "Cards",
  tile: "Tiles",
  ink: "Text",
  "ink-2": "Second text",
  "ink-3": "Faint text",
  accent: "Accent",
  "on-accent": "Text on accent",
  good: "Good",
  "good-ink": "Good text",
  bad: "Bad",
  "warn-ink": "Wait text",
  needs: "Needs-you text",
  wash: "row hover",
  band: "bands",
  fill: "counts",
  "fill/canvas": "counts on ground",
  "fill/tile": "counts on tiles",
  hover: "hover",
  "accent-wash": "accent wash",
  "accent-tint": "accent tint",
  "accent-tint/canvas": "accent tint on ground",
  "good-tint": "good tint",
  "bad-tint": "bad tint",
  "warn-tint": "wait tint",
  "warn-tint/canvas": "wait tint on ground",
};
const nameOf = (t: Token | Ground) => NAMES[t] ?? t;

const MODES: [Mode, string][] = [
  ["preset", "Wren"],
  ["brand", "Brand"],
  ["manual", "Custom"],
];
const CONTRAST_NAMES = ["Standard", "Medium", "High"];
/** What each MCU scheme does to the page, in a few words. */
const STYLE_HINTS: Record<BrandInput["variant"], string> = {
  tonal_spot: "Calm surfaces, a touch of the color",
  vibrant: "Bright, saturated surfaces",
  expressive: "Hues turned away from the color",
  fidelity: "Close to the color as given",
  content: "Close to the color, softer",
  neutral: "Near grey, the color in accents",
  monochrome: "Grey only",
};
const words = (id: string) => (id.charAt(0).toUpperCase() + id.slice(1)).replace("_", " ");

const ROW = "flex flex-wrap items-center gap-2";

/** A stored look as the editor holds it; anything `readTheme` can't read is Wren's. */
export function lookOf(raw: unknown): Look {
  if (typeof raw === "string") return raw;
  return raw && typeof raw === "object" && !Array.isArray(raw)
    ? (raw as Record<string, unknown>)
    : null;
}

const modeOf = (l: Look): Mode =>
  l === null || typeof l === "string" ? "preset" : l.brand ? "brand" : "manual";
type Named = PresetName;
/** A stored look's preset, retired names read as their heirs (readTheme's `RETIRED`). */
const baseOf = (l: Look): Named | undefined => {
  const raw = typeof l === "string" ? l : l?.preset;
  const p = typeof raw === "string" && Object.hasOwn(RETIRED, raw) ? RETIRED[raw] : raw;
  return typeof p === "string" && Object.hasOwn(PRESETS, p) ? (p as PresetName) : undefined;
};
const home: Named = "wren";
/** `#abc` and `#aabbcc` as the color box takes them; anything else isn't one. */
function hex6(v: unknown): string | null {
  if (typeof v !== "string") return null;
  const h = v.trim().toLowerCase();
  if (/^#[0-9a-f]{6}$/.test(h)) return h;
  const m = /^#([0-9a-f])([0-9a-f])([0-9a-f])$/.exec(h);
  return m ? `#${m[1]}${m[1]}${m[2]}${m[2]}${m[3]}${m[3]}` : null;
}

/** Up to four colors that stand out in an image, read in the browser. Nothing is uploaded. */
async function colorsOfImage(file: File): Promise<string[]> {
  const url = await new Promise<string>((ok, no) => {
    const r = new FileReader();
    r.onload = () => ok(String(r.result));
    r.onerror = () => no(r.error);
    r.readAsDataURL(file);
  });
  const img = new Image();
  img.src = url;
  await img.decode();
  const [w0, h0] = [img.naturalWidth || 128, img.naturalHeight || 128];
  const scale = Math.min(1, 128 / Math.max(w0, h0));
  const [w, h] = [Math.max(1, Math.round(w0 * scale)), Math.max(1, Math.round(h0 * scale))];
  const canvas = document.createElement("canvas");
  canvas.width = w;
  canvas.height = h;
  const g = canvas.getContext("2d");
  if (!g) return [];
  g.drawImage(img, 0, 0, w, h);
  return brandColorsOf(g.getImageData(0, 0, w, h).data);
}
/** A color as the editor saves it: a hex, or any CSS color for a typed token. */
const isColor = (v: string, hexOnly: boolean) =>
  hexOnly
    ? hex6(v) !== null
    : hex6(v) !== null || (typeof CSS !== "undefined" && CSS.supports("color", v));

/** Wren's accent is near black: a brand made from it is grey, so Wren's link blue starts it. */
const brandStart = (accent: unknown) => {
  const h = hex6(accent);
  return h && h !== WREN_COLORS.accent ? h : "#3552d4";
};

/** Typing and dragging settle this long before a save: one write per pause, not per tick. */
const LOOK_SAVE_PAUSE_MS = 600;

/**
 * A look's settings rows, saved as they change (one write per pause): Wren's colors, one brand
 * color, or typed colors, with a live preview. Day and night are the Theme row's (`own`) or the
 * workspace default's (`Default theme`, a client's look). Sits inside a `SettingsGroup`.
 */
export function LookEditor({
  look,
  onSave,
  own,
}: {
  look: unknown;
  /** Stores it; a throw shows its message. Null is Wren's look. */
  onSave: (look: Look) => Promise<unknown>;
  /** The viewer's own look: the Theme row owns day and night; `dark` is what shows now. */
  own?: { dark: boolean } | undefined;
}) {
  const [draft, setDraft] = useState(() => lookOf(look));
  const [error, setError] = useState<string | null>(null);
  const [picks, setPicks] = useState<string[] | null>(null);
  const theme = useMemo(() => readTheme(draft ?? home), [draft]);
  const mode = modeOf(draft);
  // null is home; an object with no preset starts from BASE, which is wren
  const base: Named = draft === null ? home : (baseOf(draft) ?? "wren");
  const brand =
    mode === "brand" && draft && typeof draft === "object" ? readBrand(draft.brand) : null;
  const report = useMemo(() => {
    const b = draft && typeof draft === "object" && draft.brand ? readBrand(draft.brand) : null;
    return b ? brandTheme(b).report : null;
  }, [draft]);

  // saves run one after another; the last one sent is what stays
  const saved = useRef(JSON.stringify(lookOf(look)));
  const chain = useRef<Promise<unknown>>(Promise.resolve());
  const waiting = useRef<{ timer: ReturnType<typeof setTimeout>; next: Look } | null>(null);
  const send = (next: Look) => {
    waiting.current = null;
    chain.current = chain.current.then(async () => {
      const json = JSON.stringify(next);
      if (json === saved.current) return;
      try {
        await onSave(next);
        saved.current = json;
        setError(null);
      } catch (err) {
        setError(err instanceof Error ? err.message : String(err));
      }
    });
  };
  const sendRef = useRef(send);
  sendRef.current = send;
  /** A pick saves now; typing and dragging wait for a pause. */
  const change = (next: Look, pause = false) => {
    setDraft(next);
    if (waiting.current) clearTimeout(waiting.current.timer);
    if (!pause) return send(next);
    waiting.current = { next, timer: setTimeout(() => sendRef.current(next), LOOK_SAVE_PAUSE_MS) };
  };
  // leaving the page mid-pause still saves
  useEffect(
    () => () => {
      const w = waiting.current;
      if (!w) return;
      clearTimeout(w.timer);
      sendRef.current(w.next);
    },
    [],
  );

  const obj = () => (draft && typeof draft === "object" ? draft : {});
  const withBase = (p: Named | undefined) => (p && p !== "wren" ? { preset: p } : {});
  const dark = own ? own.dark : base === "night";
  // his own look wears the Theme row's scheme, as the shell does (`lookInScheme`)
  const shown = useMemo(
    () => (own ? readTheme(lookInScheme(draft, dark ? "dark" : "light")) : theme),
    [own, draft, dark, theme],
  );
  const toMode = (m: Mode) => {
    if (m === mode) return;
    if (m === "preset") return change(base === home ? null : base);
    // typed colors start from what shows now
    const color = (t: Token) => shown[t] ?? WREN_COLORS[t];
    if (m === "manual")
      return change({
        ...withBase(base),
        ...Object.fromEntries(TYPED.map((t) => [t, color(t)])),
      });
    change({
      ...withBase(base),
      brand: { color: brandStart(color("accent")), scheme: dark ? "dark" : "light" },
    });
  };
  /** A client's default: the preset under the look and a brand's own scheme. */
  const setDefault = (night: boolean) => {
    const p: Named = night ? "night" : "wren";
    if (draft === null || typeof draft === "string") return change(p === home ? null : p);
    const { preset: _, ...rest } = draft;
    const b = readBrand(rest.brand);
    change({
      ...withBase(p),
      ...rest,
      ...(b ? { brand: { ...b, scheme: night ? "dark" : "light" } } : {}),
    });
  };
  const setBrand = (patch: Partial<BrandInput>, pause = false) =>
    change({ ...obj(), brand: { ...(brand ?? {}), ...patch } }, pause);
  const setToken = (t: Token, v: string) => change({ ...obj(), [t]: v }, true);

  /** Counts images dropped: an older one's colors that decode late don't land. */
  const dropped = useRef(0);
  const fromImage = async (file: File | undefined) => {
    if (!file) return;
    const mine = ++dropped.current;
    setPicks(null);
    let got: string[] = [];
    try {
      got = await colorsOfImage(file);
    } catch {}
    if (mine === dropped.current) setPicks(got);
  };

  const rows = (
    <>
      {own ? null : (
        <SettingsRow label="Default theme" note="What people see until they pick their own.">
          {() => (
            <Seg
              label="Default theme"
              value={dark ? "dark" : "light"}
              items={[
                { value: "light", label: "Light" },
                { value: "dark", label: "Dark" },
              ]}
              onChange={(v) => setDefault(v === "dark")}
            />
          )}
        </SettingsRow>
      )}
      <SettingsRow
        label="Colors"
        note={
          own
            ? "Wren's own, from one brand color, or each color typed. A client's workspace keeps its look."
            : "Wren's own, from one brand color, or each color typed."
        }
      >
        {() => (
          <Seg<Mode>
            label="Colors"
            value={mode}
            items={MODES.map(([value, label]) => ({ value, label }))}
            onChange={toMode}
          />
        )}
      </SettingsRow>

      {brand ? (
        <>
          <SettingsRow label="Brand color" note="Every surface and chart is made from it.">
            {(id) => (
              <div className="flex flex-wrap items-center gap-2 @md:justify-end">
                <ColorBox
                  name={id}
                  label="Brand color"
                  hexOnly
                  value={brand.color}
                  onChange={(color) => setBrand({ color }, true)}
                />
                {/* The browser's own file box says "No file chosen"; a button says what it does. */}
                <label className="inline-flex h-8 cursor-pointer items-center rounded-(--ui-radius) px-3 text-[13px] font-medium whitespace-nowrap text-(--ui-ink) shadow-[inset_0_0_0_1px_var(--ui-hair)] hover:bg-(--ui-hover) has-focus-visible:outline-2 has-focus-visible:outline-offset-2 has-focus-visible:outline-(--ui-focus)">
                  From a logo
                  <input
                    type="file"
                    accept="image/*"
                    className="sr-only"
                    onChange={(e) => void fromImage(e.target.files?.[0])}
                  />
                </label>
              </div>
            )}
          </SettingsRow>
          {picks === null ? null : (
            <SettingsRow label="From the logo" note="Read in your browser. Nothing is uploaded.">
              {(id) =>
                picks.length ? (
                  <fieldset
                    aria-labelledby={id}
                    className="flex flex-wrap gap-2 border-0 @md:justify-end"
                  >
                    {picks.map((c) => (
                      <button
                        key={c}
                        type="button"
                        onClick={() => setBrand({ color: c })}
                        aria-pressed={brand.color === c}
                        className="flex items-center gap-2 rounded-(--ui-radius) px-2 py-1 font-mono text-[12.5px] shadow-[inset_0_0_0_1px_var(--ui-hair)] hover:bg-(--ui-hover) aria-pressed:shadow-[inset_0_0_0_2px_var(--ui-ink)]"
                      >
                        <Swatch color={c} />
                        {c}
                      </button>
                    ))}
                  </fieldset>
                ) : (
                  <p className="text-[13px] text-(--ui-ink-2)">No color stands out. Pick one.</p>
                )
              }
            </SettingsRow>
          )}
          <SettingsRow label="Contrast" note="High steps text and lines further from their ground.">
            {() => (
              <Seg
                label="Contrast"
                value={String(brand.contrast)}
                items={CONTRASTS.map((c, i) => ({
                  value: String(c),
                  label: CONTRAST_NAMES[i] ?? String(c),
                }))}
                onChange={(c) => setBrand({ contrast: Number(c) })}
              />
            )}
          </SettingsRow>
          <SettingsRow label="Style" note="How much of the brand color the surfaces carry.">
            {(id) => (
              <Select
                labelledBy={id}
                className="@md:w-44"
                value={brand.variant}
                items={VARIANTS.map((v) => ({ value: v, label: words(v), hint: STYLE_HINTS[v] }))}
                onChange={(variant) => setBrand({ variant })}
              />
            )}
          </SettingsRow>
          <SettingsRow label="Chart colors" note="The hues after the brand's, turned from it.">
            {(id) => (
              <Select
                labelledBy={id}
                className="@md:w-44"
                value={brand.harmony}
                items={HARMONIES.map((h) => ({ value: h, label: words(h) }))}
                onChange={(harmony) => setBrand({ harmony })}
              />
            )}
          </SettingsRow>
        </>
      ) : null}

      {mode === "manual"
        ? TYPED.map((t) => (
            <SettingsRow key={t} inline label={nameOf(t)}>
              {(id) => (
                <ColorBox
                  name={id}
                  label={nameOf(t)}
                  value={String(obj()[t] ?? theme[t] ?? WREN_COLORS[t] ?? "")}
                  onChange={(v) => setToken(t, v)}
                />
              )}
            </SettingsRow>
          ))
        : null}

      {own && report ? (
        <div className="py-4">
          <Report lines={report} />
        </div>
      ) : null}
      {error ? (
        <p role="alert" className="py-3 text-[13.5px] text-(--ui-bad)">
          Not saved: {error}
        </p>
      ) : null}
    </>
  );
  // his own look: the whole app wears it as it saves, so the page is the preview
  if (own) return rows;
  return (
    <div className="@container">
      <div className="grid items-start gap-8 @min-[1000px]:grid-cols-[minmax(0,640px)_minmax(0,1fr)]">
        <SettingsGroup title="Appearance">{rows}</SettingsGroup>
        <div className="grid gap-4 @min-[1000px]:sticky @min-[1000px]:top-4">
          <div className="overflow-hidden rounded-(--ui-radius-panel) shadow-(--ui-raise)">
            <Preview vars={wholeVars(shown)} />
          </div>
          {report ? <Report lines={report} /> : null}
        </div>
      </div>
    </div>
  );
}

/**
 * The native color box beside its hex, either one sets it. Text that is no color yet stays
 * here, unsent.
 */
function ColorBox({
  name,
  label,
  value,
  hexOnly = false,
  onChange,
}: {
  /** The row label's id. */
  name: string;
  label: string;
  value: string;
  hexOnly?: boolean;
  onChange: (v: string) => void;
}) {
  const [text, setText] = useState(value);
  // a value from outside (a logo pick, the picker) replaces the text
  useEffect(() => {
    setText((t) => (t === value || (hex6(t) && hex6(t) === hex6(value)) ? t : value));
  }, [value]);
  const type = (v: string) => {
    setText(v);
    if (isColor(v.trim(), hexOnly)) onChange(hexOnly ? (hex6(v) ?? v) : v.trim());
  };
  const bad = !isColor(text.trim(), hexOnly);
  return (
    <span className="flex items-center gap-2">
      <input
        type="color"
        aria-label={`${label}, picker`}
        value={hex6(value) ?? "#000000"}
        onChange={(e) => type(e.target.value)}
        className="h-8 w-10 shrink-0 cursor-pointer rounded-(--ui-radius) border border-(--ui-hair) bg-transparent p-0.5"
      />
      <Input
        // edit-ok: each valid colour goes up at once; a half-typed one is never a value
        aria-labelledby={name}
        aria-invalid={bad || undefined}
        value={text}
        spellCheck={false}
        onChange={(e) => type(e.target.value)}
        className="h-8 min-h-0 w-[6.5rem] py-0 font-mono"
      />
    </span>
  );
}

function Swatch({ color }: { color: string }) {
  return (
    <span
      aria-hidden="true"
      className="size-4 shrink-0 shadow-[inset_0_0_0_1px_var(--ui-hair)]"
      style={{ background: color }}
    />
  );
}

const SERIES = [
  ["bg-(--ui-chart-1)", 34],
  ["bg-(--ui-chart-2)", 24],
  ["bg-(--ui-chart-3)", 18],
  ["bg-(--ui-chart-4)", 14],
  ["bg-(--ui-chart-5)", 10],
] as const;
const SPARK = [6, 9, 7, 12, 10, 15, 13, 18, 16, 22, 20, 25];

/** The kit's own parts under the look: tokens set on the box, the rest made again inside it. */
function Preview({ vars }: { vars: Record<string, string> }) {
  const max = Math.max(...SPARK);
  const points = SPARK.map((v, i) => `${(i / (SPARK.length - 1)) * 100},${28 - (v / max) * 26}`);
  return (
    <div
      data-ui-theme=""
      style={vars}
      className="relative isolate bg-(--ui-canvas) p-3 font-(family-name:--ui-font) text-[14px] text-(--ui-ink) [background-image:var(--ui-backdrop)] [color-scheme:var(--ui-scheme)]"
    >
      <span
        aria-hidden="true"
        className="pointer-events-none absolute inset-0 z-10 opacity-(--ui-grain) mix-blend-overlay [background-image:var(--grain-noise)]"
      />
      <div className="grid gap-4 rounded-(--ui-radius-panel) bg-(--ui-paper) p-4 shadow-[var(--ui-raise),var(--ui-lift)]">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <span className="font-heading text-[18px] font-(--ui-display-weight)">
            Your workspace
          </span>
          <div className={ROW}>
            <Button size="dense" tone="secondary">
              Later
            </Button>
            <Button tone="primary" size="dense">
              Approve
            </Button>
          </div>
        </div>
        <div className="grid grid-cols-2 gap-3 max-[420px]:grid-cols-1">
          <div className="rounded-(--ui-radius) bg-(--ui-tile) p-3">
            <div className="text-[12px] text-(--ui-ink-2)">Replies, 30 days</div>
            <div className="font-heading text-[28px] leading-tight font-(--ui-display-weight)">
              42
            </div>
            <svg
              viewBox="0 0 100 28"
              preserveAspectRatio="none"
              className="mt-1 h-7 w-full"
              aria-hidden="true"
            >
              <polyline
                points={points.join(" ")}
                fill="none"
                stroke="var(--ui-chart-1)"
                strokeWidth="2"
                vectorEffect="non-scaling-stroke"
              />
            </svg>
          </div>
          <div className="rounded-(--ui-radius) bg-(--ui-tile) p-3">
            <div className="text-[12px] text-(--ui-ink-2)">Where replies came from</div>
            <div className="mt-3 flex h-3 w-full overflow-hidden" aria-hidden="true">
              {SERIES.map(([bg, w]) => (
                <span key={bg} className={bg} style={{ width: `${w}%` }} />
              ))}
            </div>
          </div>
        </div>
        <div className="grid gap-0 text-[13.5px]">
          {(
            [
              ["Dana Ruiz", "Booked", "green", "2h ago"],
              ["Sam Patel", "Needs you", "accent", "4h ago"],
              ["Lee Chen", "Bounced", "bad", "1d ago"],
            ] as const
          ).map(([name, state, tone, when]) => (
            <div
              key={name}
              className="grid grid-cols-[1fr_auto_auto] items-center gap-3 border-b border-(--ui-hair) py-2 hover:bg-(--ui-wash)"
            >
              <span>{name}</span>
              {tone === "bad" ? (
                <Tag className="bg-(--ui-bad-tint) text-(--ui-bad)">{state}</Tag>
              ) : (
                <Tag tone={tone}>{state}</Tag>
              )}
              <span className="text-(--ui-ink-2)">{when}</span>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}
/** The brand's contrast pairs: one line that says how they did, the pairs on open. */
function Report({ lines }: { lines: ContrastLine[] }) {
  const stepped = lines.filter((l) => l.was).length;
  return (
    <details className="group">
      <summary className="flex cursor-pointer list-none items-center gap-2 text-[13px] text-(--ui-ink-2) hover:text-(--ui-ink) [&::-webkit-details-marker]:hidden">
        <Icon
          name="right"
          className="size-3.5 transition-transform duration-150 ease-(--ui-ease) group-open:rotate-90"
        />
        <span className="font-medium text-(--ui-ink)">Contrast check</span>
        {stepped
          ? `All ${lines.length} pass; ${stepped} stepped to pass`
          : `All ${lines.length} pass`}
      </summary>
      {/* table-ok: a fixed three-column report, not a list. */}
      <table className="mt-2 w-full text-[13px]">
        <tbody>
          {lines.map((l) => (
            <tr key={`${l.text}/${l.on}`}>
              <td className="w-full py-1 pr-3">
                {/* "Text on accent" already names its ground. */}
                {l.text === "on-accent" && l.on === "accent"
                  ? nameOf(l.text)
                  : `${nameOf(l.text)} on ${nameOf(l.on).toLowerCase()}`}
              </td>
              <td className="py-1 pr-3 text-right whitespace-nowrap tabular-nums">
                {l.ratio.toFixed(1)}:1
              </td>
              <td className="py-1 whitespace-nowrap text-(--ui-ink-2)">
                {l.was ? (
                  <span className="inline-flex items-center gap-1.5">
                    Stepped from <Swatch color={l.was} /> {l.was}
                  </span>
                ) : (
                  `Needs ${l.need}:1`
                )}
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </details>
  );
}
