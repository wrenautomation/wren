/**
 * Granule, slice 1 (vireo/designs/2026-12-06-studio.md): a part's story in a frame, its knobs on
 * the right. A drag posts the value into the frame (live, no reload); letting go writes
 * `tune.json` through the relay, and Storybook's hot reload carries it. No locks: a value the
 * agent changed over yours shows its why and one click puts yours back.
 */
import {
  Button,
  Callout,
  Empty,
  Range,
  type TuneFile,
  type TuneKnob,
  type TuneMessage,
} from "@wren/ui";
import { useCallback, useEffect, useMemo, useRef, useState, useSyncExternalStore } from "react";
import type { PageProps } from "../../module.js";
import { relaySetups, relayTune, relayTuneSet } from "../agent/connect.js";
import { pageToken } from "../agent/use-agent.js";

/** The viewer's own Storybook (`pnpm storybook`); CSP frame-src allows it (public/_headers). */
const STORYBOOK = "http://127.0.0.1:61000";

interface Part {
  id: string;
  label: string;
  /** Storybook story id */
  story: string;
  /** from the workspace root, on the relay's Mac */
  tune: string;
}

const PARTS: readonly Part[] = [
  { id: "motion", label: "Motion", story: "motion--tune", tune: "wren/packages/ui/tune.json" },
];

const POLL_MS = 4000;

/** the page's look scheme (`data-scheme` on <html>), so the frame's story matches it */
const watchScheme = (fire: () => void) => {
  const o = new MutationObserver(fire);
  o.observe(document.documentElement, { attributeFilter: ["data-scheme"] });
  return () => o.disconnect();
};
const readScheme = () => (document.documentElement.dataset.scheme === "dark" ? "dark" : "light");

const fmt = (v: number, unit = "") => `${Number(v.toFixed(3))}${unit ? ` ${unit}` : ""}`;

function useTuneFile(part: Part) {
  const [setup, setSetup] = useState<string | null>(null);
  const [file, setFile] = useState<TuneFile | null>(null);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    try {
      const name = setup ?? (await relaySetups())[0]?.name;
      if (!name) throw new Error("The relay has no setup.");
      if (!setup) setSetup(name);
      setFile(await relayTune<TuneFile>(name, await pageToken(), part.tune));
      setError(null);
    } catch (e) {
      const m = e instanceof Error ? e.message : String(e);
      setError(/ 403/.test(m) ? "Only the owner tunes." : /WebSocket|fetch/i.test(m) ? "relay" : m);
    }
  }, [setup, part.tune]);

  // read-ok: the relay on this Mac, not the portal's API; nothing to keep a device copy of
  useEffect(() => {
    void load();
    // the agent writes with `wren tune set`; pick its changes up while the page is open
    const t = setInterval(() => document.visibilityState === "visible" && void load(), POLL_MS);
    return () => clearInterval(t);
  }, [load]);

  const save = useCallback(
    async (key: string, value: number) => {
      if (!setup) return;
      try {
        const { knob } = await relayTuneSet<{ knob: TuneKnob }>(
          setup,
          await pageToken(),
          part.tune,
          key,
          value,
        );
        setFile((f) => (f ? { ...f, knobs: { ...f.knobs, [key]: knob } } : f));
        setError(null);
      } catch (e) {
        setError(e instanceof Error ? e.message : String(e));
      }
    },
    [setup, part.tune],
  );

  return { file, error, save };
}

export function TunePage(_: PageProps) {
  const part = PARTS[0] as Part;
  const { file, error, save } = useTuneFile(part);
  const frame = useRef<HTMLIFrameElement>(null);
  // values under a drag, before the file has them
  const [live, setLive] = useState<Record<string, number>>({});

  const send = (key: string, value: number) => {
    setLive((l) => ({ ...l, [key]: value }));
    const msg: TuneMessage = { granule: "set", key, value };
    frame.current?.contentWindow?.postMessage(msg, STORYBOOK);
  };
  const keep = async (key: string, value: number) => {
    send(key, value);
    await save(key, value);
    setLive(({ [key]: _, ...rest }) => rest);
  };

  const groups = useMemo(() => {
    const out = new Map<string, [string, TuneKnob][]>();
    for (const [key, k] of Object.entries(file?.knobs ?? {})) {
      const g = k.group ?? "Other";
      out.set(g, [...(out.get(g) ?? []), [key, k]]);
    }
    return [...out];
  }, [file]);

  const scheme = useSyncExternalStore(watchScheme, readScheme);
  const src = `${STORYBOOK}/iframe.html?id=${encodeURIComponent(part.story)}&viewMode=story&globals=theme:${scheme}`;

  return (
    <div className="grid h-full min-h-0 grid-cols-1 gap-4 lg:grid-cols-[minmax(0,1fr)_340px]">
      <section className="sticky top-0 z-4 grid h-[42vh] grid-rows-[auto_minmax(0,1fr)] gap-2 bg-(--ui-paper) pb-2 lg:static lg:h-auto lg:min-h-[60vh] lg:bg-transparent lg:pb-0">
        <header className="flex items-baseline justify-between gap-3 text-[13px]">
          <h1 className="m-0 font-semibold text-(--ui-ink) text-[15px]">{part.label}</h1>
          <span className="text-(--ui-ink-3)">
            Storybook on this Mac: <code>pnpm storybook</code> ·{" "}
            <a className="whitespace-nowrap underline" href={src} target="_blank" rel="noreferrer">
              open alone
            </a>
          </span>
        </header>
        <iframe
          ref={frame}
          title={`${part.label} story`}
          src={src}
          className="h-full w-full rounded-(--ui-radius-panel) border-0 bg-(--ui-paper) shadow-(--ui-raise)"
        />
      </section>

      <aside className="grid min-h-0 content-start gap-8 overflow-y-auto pb-20" aria-label="Knobs">
        {error === "relay" ? (
          <Empty title="The relay isn't running">
            Granule saves knobs on this Mac through the agent relay. Start it with{" "}
            <code>wren agent serve</code>.
          </Empty>
        ) : error ? (
          <Callout tone="warn">{error}</Callout>
        ) : null}
        {!file && !error ? (
          <p className="text-(--ui-ink-3) text-[13px]">Reading the knobs…</p>
        ) : null}
        {groups.map(([group, knobs]) => (
          <section key={group} className="grid gap-4">
            <h2 className="m-0 font-semibold text-(--ui-ink) text-[13px]">{group}</h2>
            {knobs.map(([key, k]) => (
              <Knob
                key={key}
                name={key}
                knob={k}
                value={live[key] ?? k.value}
                onDrag={(v) => send(key, v)}
                onKeep={(v) => void keep(key, v)}
              />
            ))}
          </section>
        ))}
      </aside>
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
  const moved = value !== knob.start;
  return (
    <div className="grid gap-1" title={name}>
      <div className="flex items-baseline justify-between gap-2 text-[13px]">
        <span className="text-(--ui-ink-2)">{knob.label ?? name}</span>
        <span className="flex items-baseline gap-2">
          {moved ? (
            <Button tone="quiet" size="dense" onClick={() => onKeep(knob.start)}>
              Reset to {fmt(knob.start, knob.unit)}
            </Button>
          ) : null}
          <span className="text-(--ui-ink) tabular-nums">{fmt(value, knob.unit)}</span>
        </span>
      </div>
      <Range
        label={knob.label ?? name}
        value={value}
        min={minimum}
        max={maximum}
        step={multipleOf}
        onChange={onDrag}
        onCommit={onKeep}
      />
      {knob.prev ? (
        <div className="flex flex-wrap items-baseline gap-x-2 rounded-md bg-(--ui-tile) px-2 py-1.5 text-[12.5px] text-(--ui-ink-2)">
          <span className="min-w-0 flex-1">
            Agent set {fmt(knob.value, knob.unit)}; yours was {fmt(knob.prev.value, knob.unit)}.
            {knob.why ? ` ${knob.why}` : ""}
          </span>
          <Button tone="quiet" size="dense" onClick={() => onKeep(knob.prev?.value ?? knob.value)}>
            Put mine back
          </Button>
        </div>
      ) : knob.by === "agent" && knob.why ? (
        <p className="m-0 text-(--ui-ink-3) text-[12.5px]">Agent: {knob.why}</p>
      ) : null}
    </div>
  );
}
