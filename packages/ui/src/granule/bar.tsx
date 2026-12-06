/**
 * Granule's bar (WA-1615): every knob in `tune.json`, floating over the page on a dev server only
 * (Storybook's frame, the portal's `pnpm dev`). A drag applies live; a release saves through the dev
 * route (vite.ts), and the file comes back as a hot event, so nothing reloads. The agent's
 * `wren tune set` shows the same way, with its why and the person's value to put back.
 */
import { useEffect, useRef, useState, useSyncExternalStore } from "react";
import { Button, IconButton, Range } from "../controls.js";
import { Icon } from "../icons.js";
import { applyTune, followTuneFile, onTuneFile, TUNE, type TuneKnob } from "../tune.js";
import { TUNE_ROUTE } from "./route.js";

const SPOT = "granule-bar";
const OPEN = "granule-bar-open";
const GAP = 12;

type Spot = { left: number; bottom: number };

function stored<T>(key: string, fallback: T): T {
  try {
    const raw = localStorage.getItem(key);
    return raw ? (JSON.parse(raw) as T) : fallback;
  } catch {
    return fallback;
  }
}
function store(key: string, value: unknown) {
  try {
    localStorage.setItem(key, JSON.stringify(value));
  } catch {}
}

const fmt = (v: number, unit = "") => `${Number(v.toFixed(3))}${unit ? ` ${unit}` : ""}`;

// a fresh snapshot on each file event; the knobs object itself is changed in place
let version = 0;
const watch = (fire: () => void) =>
  onTuneFile(() => {
    version++;
    fire();
  });
const snap = () => version;

async function save(key: string, value: number): Promise<void> {
  const r = await fetch(TUNE_ROUTE, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ key, value }),
  });
  if (!r.ok) throw new Error(((await r.json()) as { error?: string }).error ?? `${r.status}`);
}

/** Mount once per page, dev only. `at`: where it starts until you drag it. */
export function GranuleBar({ at = { left: GAP, bottom: GAP } }: { at?: Spot }) {
  useEffect(followTuneFile, []);
  useSyncExternalStore(watch, snap);
  const [open, setOpen] = useState(() => stored(OPEN, false));
  const [spot, setSpot] = useState<Spot>(() => stored(SPOT, at));
  const [find, setFind] = useState("");
  const [error, setError] = useState<string | null>(null);
  // values under a drag, before the file has them
  const [live, setLive] = useState<Record<string, number>>({});

  const toggle = (v: boolean) => {
    setOpen(v);
    store(OPEN, v);
  };

  const drag = (v: number, key: string) => {
    setLive((l) => ({ ...l, [key]: v }));
    applyTune(key, v);
  };
  const keep = (key: string, v: number) => {
    drag(v, key);
    save(key, v)
      .then(() => setError(null))
      .catch((e: Error) => setError(`${key}: ${e.message}`))
      .finally(() => setLive(({ [key]: _, ...rest }) => rest));
  };

  // a few dozen knobs: no memo; the knobs change in place
  const q = find.trim().toLowerCase();
  const byGroup = new Map<string, [string, TuneKnob][]>();
  for (const [key, k] of Object.entries(TUNE.knobs)) {
    if (q && !`${key} ${k.label ?? ""} ${k.group ?? ""}`.toLowerCase().includes(q)) continue;
    const g = k.group ?? "Other";
    byGroup.set(g, [...(byGroup.get(g) ?? []), [key, k]]);
  }
  const groups = [...byGroup];

  const moved = Object.values(TUNE.knobs).filter((k) => k.value !== k.start).length;

  return (
    <div
      data-granule
      data-look-over
      className="fixed z-[1001] grid justify-items-start gap-2 font-(--ui-font) text-(--ui-ink)"
      style={{ left: spot.left, bottom: spot.bottom }}
    >
      <Panel open={open}>
        <Handle spot={spot} onMove={setSpot} onDrop={(s) => store(SPOT, s)}>
          <span className="font-semibold text-[13px]">Granule</span>
          <span className="text-(--ui-ink-3) text-[12px] tabular-nums">
            {moved ? `${moved} moved` : "all at start"}
          </span>
          <IconButton
            icon="close"
            label="Close Granule"
            className="ml-auto"
            onClick={() => toggle(false)}
          />
        </Handle>
        <div className="px-3 pb-2">
          {/* edit-ok: filter box */}
          <input
            type="search"
            value={find}
            onChange={(e) => setFind(e.target.value)}
            placeholder="Find a knob"
            aria-label="Find a knob"
            className="h-8 w-full appearance-none rounded-md border-0 bg-(--ui-fill) px-2.5 text-[13px] outline-none placeholder:text-(--ui-ink-3) focus-visible:shadow-[0_0_0_2px_var(--ui-focus)]"
          />
        </div>
        {error ? (
          <p role="alert" className="m-0 px-3 pb-2 text-(--ui-bad) text-[12.5px]">
            {error}
          </p>
        ) : null}
        <div className="grid min-h-0 content-start gap-7 overflow-y-auto overscroll-contain px-3 pt-1 pb-6 [mask-image:linear-gradient(to_bottom,black_calc(100%-24px),transparent)]">
          {groups.map(([group, knobs]) => (
            <section key={group} className="grid gap-5">
              <h2 className="m-0 font-semibold text-(--ui-ink) text-[13px]">{group}</h2>
              {knobs.map(([key, k]) => (
                <Knob
                  key={key}
                  name={key}
                  knob={k}
                  value={live[key] ?? k.value}
                  onDrag={(v) => drag(v, key)}
                  onKeep={(v) => keep(key, v)}
                />
              ))}
            </section>
          ))}
          {groups.length ? null : (
            <div className="grid justify-items-start gap-2 text-(--ui-ink-3) text-[13px]">
              <p className="m-0">No knob matches.</p>
              <Button tone="secondary" size="dense" onClick={() => setFind("")}>
                Clear search
              </Button>
            </div>
          )}
        </div>
      </Panel>
      <button
        type="button"
        aria-expanded={open}
        aria-label={open ? "Close Granule" : "Open Granule"}
        onClick={() => toggle(!open)}
        className="ui-press grid size-9 place-items-center rounded-full bg-(--ui-glass) text-(--ui-ink-2) shadow-(--ui-shadow) backdrop-blur-md transition-colors duration-(--ui-motion-state) hover:text-(--ui-ink) aria-expanded:text-(--ui-active)"
      >
        <Icon name="sliders" size={16} />
      </button>
    </div>
  );
}

/** Opens up from the button with the popup motion (`.ui-pop`); stays mounted until it has left. */
function Panel({ open, children }: { open: boolean; children: React.ReactNode }) {
  const [shown, setShown] = useState(open);
  const [phase, setPhase] = useState<"start" | "on" | "end">(open ? "on" : "start");
  useEffect(() => {
    if (open) {
      setShown(true);
      setPhase("start");
      const f = requestAnimationFrame(() => requestAnimationFrame(() => setPhase("on")));
      return () => cancelAnimationFrame(f);
    }
    setPhase("end");
  }, [open]);
  if (!shown) return null;
  return (
    <div
      role="dialog"
      aria-label="Granule knobs"
      data-side="top"
      data-starting-style={phase === "start" ? "" : undefined}
      data-ending-style={phase === "end" ? "" : undefined}
      onTransitionEnd={(e) => {
        if (e.target === e.currentTarget && phase === "end") setShown(false);
      }}
      className="ui-pop grid max-h-[min(55vh,560px)] w-[min(320px,calc(100vw-24px))] origin-bottom-left grid-rows-[auto_auto_auto_minmax(0,1fr)] rounded-(--ui-radius-panel) bg-(--ui-glass) shadow-(--ui-shadow) backdrop-blur-xl"
    >
      {children}
    </div>
  );
}

/** The panel's head: drag it to move the whole bar; where it lands is kept. */
function Handle({
  spot,
  onMove,
  onDrop,
  children,
}: {
  spot: Spot;
  onMove: (s: Spot) => void;
  onDrop: (s: Spot) => void;
  children: React.ReactNode;
}) {
  const from = useRef<{ x: number; y: number; spot: Spot } | null>(null);
  const last = useRef(spot);
  const place = (e: React.PointerEvent) => {
    const f = from.current;
    if (!f) return;
    const s = {
      left: Math.min(Math.max(GAP, f.spot.left + e.clientX - f.x), window.innerWidth - 60),
      bottom: Math.min(Math.max(GAP, f.spot.bottom - (e.clientY - f.y)), window.innerHeight - 60),
    };
    last.current = s;
    onMove(s);
  };
  return (
    <div
      className="flex cursor-grab touch-none select-none items-center gap-2 py-2 pr-1.5 pl-3 active:cursor-grabbing"
      onPointerDown={(e) => {
        if ((e.target as HTMLElement).closest("button")) return;
        e.currentTarget.setPointerCapture(e.pointerId);
        from.current = { x: e.clientX, y: e.clientY, spot };
      }}
      onPointerMove={place}
      onPointerUp={() => {
        if (from.current) onDrop(last.current);
        from.current = null;
      }}
    >
      {children}
    </div>
  );
}

function Knob({
  name,
  knob,
  value,
  onDrag,
  onKeep,
}: {
  name: string;
  knob: TuneKnob;
  value: number;
  onDrag: (v: number) => void;
  onKeep: (v: number) => void;
}) {
  const { minimum, maximum, multipleOf } = knob.schema;
  return (
    <div className="grid gap-1" title={name}>
      <div className="flex min-h-7 items-center justify-between gap-2">
        <span className="min-w-0 truncate text-(--ui-ink-2) text-[12.5px]">
          {knob.label ?? name}
        </span>
        <span className="flex shrink-0 items-center gap-1">
          {value !== knob.start ? (
            <IconButton
              icon="cycle"
              size={14}
              label={`Reset to ${fmt(knob.start, knob.unit)}`}
              title={`Reset to ${fmt(knob.start, knob.unit)}`}
              onClick={() => onKeep(knob.start)}
            />
          ) : null}
          <span className="font-semibold text-(--ui-ink) text-[13.5px] tabular-nums">
            {fmt(value, knob.unit)}
          </span>
        </span>
      </div>
      <Range
        // labels repeat across groups ("Time"): the group makes each one unique
        label={`${knob.group ? `${knob.group}: ` : ""}${knob.label ?? name}`}
        value={value}
        min={minimum}
        max={maximum}
        step={multipleOf}
        onChange={onDrag}
        onCommit={onKeep}
      />
      {knob.prev ? (
        <div className="grid justify-items-start gap-1.5 rounded-md bg-(--ui-tile) px-2.5 py-2 text-(--ui-ink-2) text-[12px]">
          <span>The agent changed yours ({fmt(knob.prev.value, knob.unit)}).</span>
          {knob.why ? <span className="text-(--ui-ink-3)">Why: {knob.why}</span> : null}
          <Button
            tone="secondary"
            size="dense"
            onClick={() => onKeep(knob.prev?.value ?? knob.value)}
          >
            Put {fmt(knob.prev.value, knob.unit)} back
          </Button>
        </div>
      ) : knob.by === "agent" && knob.why ? (
        <p className="m-0 text-(--ui-ink-3) text-[12px]">Agent’s why: {knob.why}</p>
      ) : null}
    </div>
  );
}
