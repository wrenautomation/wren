import type { Meta, StoryObj } from "@storybook/react-vite";
import { type ReactNode, useEffect, useState } from "react";
import { Input } from "./components/ui/input.js";
import { Button, Seg, Tag } from "./controls.js";

/**
 * Wren's palette (designs/2026-12-05-design-palette.md): every value read live from the tokens, so
 * the sheet is the code. The toolbar picks the look (light, night) and the workspace (Wren's
 * glass, a client's plain). Motion: Foundations/Motion.
 */
export default {
  title: "Foundations/Palette",
  id: "palette",
  parameters: { layout: "fullscreen" },
} satisfies Meta;

type Story = StoryObj;

/** A token as the page resolves it now (a probe paints it, so a mix reads as its colour); read again when the look changes. */
function useToken(name: string, as: "color" | "raw" = "color"): string {
  const read = () => {
    const root = document.documentElement;
    if (as === "raw") return getComputedStyle(root).getPropertyValue(`--ui-${name}`).trim();
    const probe = document.createElement("i");
    probe.style.color = `var(--ui-${name})`;
    root.append(probe);
    const c = getComputedStyle(probe).color;
    probe.remove();
    return c;
  };
  const [value, setValue] = useState("");
  useEffect(() => {
    setValue(read());
    const watch = new MutationObserver(() => setValue(read()));
    watch.observe(document.documentElement, { attributes: true });
    return () => watch.disconnect();
  });
  return value;
}

/** rgb() or color(srgb …) as #rrggbb, with the alpha as a percent when it is not solid. */
function hex(c: string): string {
  const n = c.match(/[\d.]+/g)?.map(Number) ?? [];
  if (n.length < 3) return c;
  const srgb = c.startsWith("color(");
  const [r, g, b] = n.slice(0, 3).map((v) => Math.round(srgb ? v * 255 : v));
  const a = n[3];
  if (a === 0) return "clear";
  const h = `#${[r, g, b].map((v) => (v ?? 0).toString(16).padStart(2, "0")).join("")}`;
  return a !== undefined && a < 1 ? `${h} at ${Math.round(a * 100)}%` : h;
}

const short = (v: string) => (v.length > 40 ? `${v.slice(0, 38)}…` : v);

function Sheet({ title, note, children }: { title: string; note: string; children: ReactNode }) {
  return (
    <section className="grid gap-4">
      <header className="grid gap-1">
        <h2 className="m-0 font-semibold text-(--ui-ink) text-[15px]">{title}</h2>
        <p className="m-0 max-w-[62ch] text-(--ui-ink-2) text-[13px]">{note}</p>
      </header>
      {children}
    </section>
  );
}

function Swatch({ name, use }: { name: string; use: string }) {
  const value = useToken(name);
  return (
    <div className="grid min-w-0 grid-cols-[36px_1fr] items-center gap-3">
      <span
        className="size-9 rounded-(--ui-radius) shadow-[inset_0_0_0_1px_var(--ui-hair)]"
        style={{ background: `var(--ui-${name})` }}
      />
      <span className="grid min-w-0">
        <code className="truncate text-(--ui-ink) text-[12.5px]">--ui-{name}</code>
        <span className="truncate text-(--ui-ink-3) text-[12px] tabular-nums">
          {short(hex(value))} · {use}
        </span>
      </span>
    </div>
  );
}

const Grid = ({ children }: { children: ReactNode }) => (
  <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">{children}</div>
);

function Page({ children }: { children: ReactNode }) {
  return (
    <div className="grid min-h-screen content-start gap-10 bg-(--ui-paper) p-6 sm:p-10">
      {children}
    </div>
  );
}

/**
 * The grounds from back to front: the canvas (Wren's glass wall shows through it), the window,
 * a resting card (raise), a menu (float) and a sheet over a scrim (shadow).
 */
export const Grounds: Story = {
  render: () => (
    <div
      className="min-h-screen p-(--ui-frame)"
      style={{ background: "var(--ui-canvas)", backgroundImage: "var(--ui-backdrop)" }}
    >
      <div className="relative grid min-h-[calc(100vh-2*var(--ui-frame))] grid-cols-1 overflow-hidden rounded-(--ui-radius-sheet) shadow-(--ui-lift) sm:grid-cols-[190px_1fr]">
        <aside
          className="hidden gap-1 p-3 sm:grid sm:content-start"
          style={{ background: "var(--ui-ground)", backdropFilter: "var(--ui-window-blur)" }}
        >
          <span className="px-2 pb-2 text-(--ui-ink-3) text-[12px]">ground · the sidebar</span>
          {["Today", "People", "Campaigns", "Studio"].map((n, i) => (
            <span
              key={n}
              className="rounded-(--ui-radius) px-2 py-1.5 text-[13px]"
              style={
                i === 0
                  ? { background: "var(--ui-fill)", color: "var(--ui-ink)" }
                  : { color: "var(--ui-ink-2)" }
              }
            >
              {n}
            </span>
          ))}
        </aside>
        <main className="relative grid content-start gap-5 bg-(--ui-paper) p-6">
          <span className="text-(--ui-ink-3) text-[12px]">paper · the window</span>
          <div className="grid gap-4 sm:grid-cols-2">
            <div className="grid gap-1 rounded-(--ui-radius-panel) bg-(--ui-paper) p-4 shadow-(--ui-raise)">
              <b className="font-semibold text-[14px]">A resting card</b>
              <span className="text-(--ui-ink-2) text-[13px]">raise: what rests</span>
            </div>
            <div className="grid gap-1 rounded-(--ui-radius-panel) bg-(--ui-tile) p-4">
              <b className="font-semibold text-[14px]">A tile</b>
              <span className="text-(--ui-ink-2) text-[13px]">
                tile: a group inside the window, no shadow
              </span>
            </div>
          </div>
          <div className="grid gap-4 sm:grid-cols-2">
            <div className="grid w-56 content-start gap-0.5 self-start rounded-(--ui-radius-sheet) bg-(--ui-paper) p-1.5 shadow-(--ui-float)">
              {["Open", "Rename", "Move to…"].map((n) => (
                <span
                  key={n}
                  className="rounded-(--ui-radius) px-2 py-1.5 text-[13px] hover:bg-(--ui-hover)"
                >
                  {n}
                </span>
              ))}
              <span className="px-2 pt-1 text-(--ui-ink-3) text-[12px]">float: what opens</span>
            </div>
            <div className="relative grid h-56 content-start gap-2 overflow-hidden rounded-(--ui-radius-panel) p-4 shadow-[inset_0_0_0_1px_var(--ui-hair)]">
              {["Maya Chen", "Owen Park", "Ada Testperson", "Lee Ortiz"].map((n) => (
                <span
                  key={n}
                  className="border-(--ui-hair) border-b pb-2 text-(--ui-ink-2) text-[13px]"
                >
                  {n}
                </span>
              ))}
              <div className="absolute inset-0 grid place-items-end bg-(--ui-scrim) p-3 backdrop-blur-[2px]">
                <div className="grid w-full gap-1 rounded-(--ui-radius-sheet) bg-(--ui-paper) p-4 shadow-(--ui-shadow)">
                  <b className="font-semibold text-[14px]">A sheet</b>
                  <span className="text-(--ui-ink-2) text-[13px]">
                    shadow: what covers, on the scrim
                  </span>
                </div>
              </div>
            </div>
          </div>
        </main>
      </div>
    </div>
  ),
};

/** Colour by role. Gray carries almost everything; colour marks what happened or what waits. */
export const Colour: Story = {
  render: () => (
    <Page>
      <Sheet
        title="Grounds"
        note="Back to front. The canvas frames the window; Wren's own workspace shows the glass wall through it."
      >
        <Grid>
          <Swatch name="canvas" use="behind the window" />
          <Swatch name="ground" use="the sidebar" />
          <Swatch name="paper" use="the window, cards" />
          <Swatch name="tile" use="a group in the window" />
          <Swatch name="band" use="head rows" />
          <Swatch name="wash" use="a quiet fill" />
        </Grid>
      </Sheet>
      <Sheet
        title="Ink"
        note="Three steps of text. Lines are hair (dividers) and edge (inputs, hover)."
      >
        <Grid>
          <Swatch name="ink" use="titles, values" />
          <Swatch name="ink-2" use="body, cells" />
          <Swatch name="ink-3" use="labels, dates" />
          <Swatch name="hair" use="dividers" />
          <Swatch name="edge" use="inputs, hover borders" />
          <Swatch name="fill" use="selected row" />
        </Grid>
      </Sheet>
      <Sheet title="Roles" note="Each colour has one meaning. Never use one for another job.">
        <Grid>
          <Swatch name="accent" use="the brand, used rarely" />
          <Swatch name="accent-tint" use="an active chip" />
          <Swatch name="live" use="something running" />
          <Swatch name="needs" use="waits on you" />
          <Swatch name="needs-tint" use="its ground" />
          <Swatch name="good" use="done, applied" />
          <Swatch name="good-tint" use="its ground" />
          <Swatch name="warn" use="late or held" />
          <Swatch name="warn-tint" use="its ground" />
          <Swatch name="bad" use="failed" />
          <Swatch name="bad-tint" use="its ground" />
          <Swatch name="focus" use="the focus ring" />
        </Grid>
      </Sheet>
    </Page>
  ),
};

/** The type scale as the app uses it: one family, 12 to 15 px for the app, bigger only for figures. */
export const Type: Story = {
  render: () => {
    const rows: [string, string, string][] = [
      [
        "Display figure",
        "font-(family-name:--ui-font-display) text-[32px] font-semibold tracking-tight tabular-nums",
        "1,284",
      ],
      ["Page title", "text-[20px] font-semibold", "Win-back emails"],
      ["Section head", "text-[15px] font-semibold", "Who opens the file?"],
      [
        "Body",
        "text-[14px] text-(--ui-ink-2)",
        "A button on the people list that downloads the rows you see.",
      ],
      ["Row and cell", "text-[13px] text-(--ui-ink-2)", "Clients, in a spreadsheet · 34 drafts"],
      ["Label", "text-[12px] text-(--ui-ink-3)", "You set · 2 min ago"],
      ["Code", "font-mono text-[12.5px]", "ActivityLog"],
    ];
    return (
      <Page>
        <Sheet
          title="Type"
          note="Schibsted Grotesk for everything; figures are tabular. Weight and ink, not size, carry most of the hierarchy."
        >
          <div className="grid gap-4">
            {rows.map(([name, cls, sample]) => (
              <div
                key={name}
                className="grid gap-1 border-(--ui-hair) border-b pb-3 sm:grid-cols-[160px_1fr] sm:items-baseline"
              >
                <span className="text-(--ui-ink-3) text-[12px]">{name}</span>
                <span className={`min-w-0 text-(--ui-ink) ${cls}`}>{sample}</span>
              </div>
            ))}
          </div>
        </Sheet>
      </Page>
    );
  },
};

/** Corners and depth: three radii, three shadows. Nothing else. */
export const CornersAndDepth: Story = {
  name: "Corners and depth",
  render: () => (
    <Page>
      <Sheet
        title="Corners"
        note="Control for inputs and rows, panel for cards and bars, sheet for the window, dialogs and popovers."
      >
        <div className="flex flex-wrap gap-4">
          {[
            ["radius", "control"],
            ["radius-panel", "panel"],
            ["radius-sheet", "sheet"],
          ].map(([t, n]) => (
            <div key={t} className="grid gap-2">
              <span
                className="size-24 bg-(--ui-tile) shadow-[inset_0_0_0_1px_var(--ui-edge)]"
                style={{ borderRadius: `var(--ui-${t})` }}
              />
              <span className="text-(--ui-ink-3) text-[12px]">{n}</span>
            </div>
          ))}
        </div>
      </Sheet>
      <Sheet
        title="Depth"
        note="Raise for what rests, float for what opens, shadow for what covers."
      >
        <div className="flex flex-wrap gap-6 bg-(--ui-canvas) p-6">
          {["raise", "float", "shadow"].map((d) => (
            <div
              key={d}
              className="grid size-32 place-items-center rounded-(--ui-radius-panel) bg-(--ui-paper) text-(--ui-ink-2) text-[13px]"
              style={{ boxShadow: `var(--ui-${d})` }}
            >
              {d}
            </div>
          ))}
        </div>
      </Sheet>
    </Page>
  ),
};

/** The parts every page builds from, in their tones. */
export const Parts: Story = {
  render: () => {
    const [view, setView] = useState<"list" | "board">("list");
    return (
      <Page>
        <Sheet title="Buttons" note="One primary per view. Everything else is secondary or quiet.">
          <div className="flex flex-wrap items-center gap-3">
            <Button tone="primary">Approve</Button>
            <Button tone="secondary">Edit</Button>
            <Button tone="quiet">Skip</Button>
            <Button tone="primary" busy>
              Sending
            </Button>
            <Button tone="secondary" disabled>
              Turned off
            </Button>
          </div>
        </Sheet>
        <Sheet title="Tags" note="State in a word. Colour only for its meaning.">
          <div className="flex flex-wrap items-center gap-2">
            <Tag>Draft</Tag>
            <Tag tone="accent">Picked</Tag>
            <Tag tone="needs">Needs you</Tag>
            <Tag tone="warn">Late</Tag>
            <Tag tone="green">Applied</Tag>
            <Tag tone="bad">Failed</Tag>
            <Tag tone="accent" busy>
              Drafting
            </Tag>
          </div>
        </Sheet>
        <Sheet title="Inputs and switches" note="Inputs on edge lines; a switch picks one of few.">
          <div className="grid max-w-md gap-3">
            <Input placeholder="Search people" />
            <Seg
              label="View"
              items={[
                { value: "list", label: "List" },
                { value: "board", label: "Board" },
              ]}
              value={view}
              onChange={setView}
            />
          </div>
        </Sheet>
      </Page>
    );
  },
};
