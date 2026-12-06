import type { Meta, StoryObj } from "@storybook/react-vite";
import { type ReactNode, useEffect, useRef, useState } from "react";
import { expect, userEvent, waitFor, within } from "storybook/test";
import {
  PEEK_VIEWS,
  type PeekBlankData,
  PeekDock,
  PeekProvider,
  type PeekValue,
} from "./agent-peeks.js";
import {
  type AgentMessage,
  AgentThread,
  type ChoicesData,
  choicesOf,
  LiveTurn,
} from "./agent-thread.js";
import { Button } from "./controls.js";
import {
  EMPTY_FRAME,
  FILMS,
  FLOWS,
  type Flow,
  type FlowFrame,
  PEEK_CHOICE,
  TURN_ALL,
  TURN_LAYOUTS,
  TURN_WORST,
} from "./fixtures/index.js";
import { cx } from "./format.js";

export default {
  title: "Components/Agent chat/Turn peeks",
  id: "agent-peeks",
} satisfies Meta;

type Story = StoryObj;

/** A view part's data, or a plan item's, changed by id. */
function patchPeek(ms: readonly AgentMessage[], id: string, patch: object): AgentMessage[] {
  return ms.map((m) => ({
    ...m,
    parts: m.parts.map((p) => {
      if (p.type !== "view") return p;
      if (p.id === id) return { ...p, data: { ...(p.data as object), ...patch } };
      const plan = p.data as { items?: { id: string }[] };
      if (!plan.items?.some((it) => it.id === id)) return p;
      return {
        ...p,
        data: { ...plan, items: plan.items.map((it) => (it.id === id ? { ...it, ...patch } : it)) },
      };
    }),
  }));
}

/** A switch lands at the agent's next step: about this long in a film. */
const LANDS_MS = 2_200;

/** One side of a flow: the frame, and what the page does on a switch, a fill or an answer. */
function useSide(redo: Flow["redo"]) {
  const [f, setF] = useState<FlowFrame>(EMPTY_FRAME);
  const timers = useRef<number[]>([]);
  useEffect(() => () => timers.current.forEach(clearTimeout), []);
  const later = (ms: number, fn: () => void) => timers.current.push(window.setTimeout(fn, ms));
  return {
    f,
    setF,
    later,
    onSwitch: (id: string, value: PeekValue) => {
      setF((x) => ({
        ...x,
        messages: patchPeek(x.messages, id, { value, state: "pending" }),
      }));
      later(LANDS_MS, () =>
        setF((x) => ({
          ...x,
          messages: patchPeek(x.messages, id, { state: "applied", redo: redo[id] }),
        })),
      );
    },
    onFill: (id: string, text: string) =>
      setF((x) => ({
        ...x,
        messages: patchPeek(x.messages, id, { value: text, redo: redo[id] }),
      })),
    onAnswer: (id: string, allow: boolean, answers?: Record<string, string>) =>
      setF((x) => ({
        ...x,
        messages: x.messages.map((m) => ({
          ...m,
          parts: m.parts.map((p) =>
            p.type === "tool" && p.id === id
              ? { ...p, ask: { ...p.ask, allowed: allow }, ...(answers ? { answers } : {}) }
              : p,
          ),
        })),
      })),
  };
}

/** A drawn pointer: the flows click real buttons, and a film should show where. */
function Cursor({ at, down }: { at: { x: number; y: number } | null; down: boolean }) {
  return (
    <svg
      aria-hidden="true"
      width="22"
      height="22"
      viewBox="0 0 22 22"
      className="pointer-events-none absolute top-0 left-0 z-60 drop-shadow-[0_2px_4px_rgb(0_0_0/.3)] transition-[transform,opacity] duration-[650ms] ease-[cubic-bezier(.2,.8,.2,1)]"
      style={{
        transform: at
          ? `translate(${at.x - 3}px, ${at.y - 2}px) scale(${down ? 0.86 : 1})`
          : "translate(50vw, 110vh)",
        opacity: at ? 1 : 0,
      }}
    >
      <path
        d="M3 2 L3 18 L7.5 13.8 L10.6 20 L13.4 18.7 L10.4 12.6 L16.5 12.4 Z"
        fill="var(--ui-ink)"
        stroke="var(--ui-paper)"
        strokeWidth="1.5"
        strokeLinejoin="round"
      />
    </svg>
  );
}

function Side({
  label,
  tally,
  className,
  children,
}: {
  label: string;
  tally: Flow["today"]["tally"] | null;
  className?: string;
  children: ReactNode;
}) {
  return (
    <section
      aria-label={label}
      className={cx("grid min-h-0 min-w-0 grid-rows-[auto_1fr] gap-2", className)}
    >
      <div className="flex min-h-7 flex-wrap items-center justify-between gap-2 px-1">
        <span className="text-[13px] font-semibold text-(--ui-ink)">{label}</span>
        <span className="flex flex-wrap gap-1.5">
          {tally?.map((t) => (
            <span
              key={t.text}
              className={cx(
                "rounded-full px-2 py-0.5 text-[12px] font-medium [animation:ui-fade_.3s_both]",
                t.tone === "bad"
                  ? "bg-(--ui-bad-tint) text-(--ui-bad)"
                  : t.tone === "good"
                    ? "bg-(--ui-good-tint) text-(--ui-good-ink)"
                    : "bg-(--ui-fill) text-(--ui-ink-2)",
              )}
            >
              {t.text}
            </span>
          ))}
        </span>
      </div>
      <div className="min-h-0 overflow-hidden rounded-[14px] bg-(--ui-paper) shadow-[inset_0_0_0_1px_var(--ui-hair)]">
        {children}
      </div>
    </section>
  );
}

const noop = () => {};

/** The input's own setter, so React sees typed words as typed. */
function typeInto(el: HTMLInputElement, text: string) {
  const set = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")?.set;
  set?.call(el, text);
  el.dispatchEvent(new Event("input", { bubbles: true }));
}

/** `solo`: the peeks pane alone on paper, no header, for the films (WA-1590). */
function FlowRun({ flow, solo }: { flow: Flow; solo?: boolean }) {
  const root = useRef<HTMLDivElement>(null);
  const today = useSide(flow.redo);
  const peeks = useSide(flow.redo);
  const [caption, setCaption] = useState(flow.captions[0]?.text ?? "");
  const [ended, setEnded] = useState(false);
  const [cursor, setCursor] = useState<{ x: number; y: number } | null>(null);
  const [down, setDown] = useState(false);
  const draftN = useRef(0);

  // biome-ignore lint/correctness/useExhaustiveDependencies: one run per mount; Replay remounts
  useEffect(() => {
    const ids: number[] = [];
    const at = (ms: number, fn: () => void) => ids.push(window.setTimeout(fn, ms));
    const pointAt = (el: Element) => {
      const host = root.current;
      if (!host) return;
      const box = host.getBoundingClientRect();
      const k = box.width / host.offsetWidth || 1; // a zoomed film page scales rects, not layout
      const r = el.getBoundingClientRect();
      setCursor({
        x: (r.left - box.left + Math.min(28 * k, r.width / 2)) / k,
        y: (r.top - box.top + r.height / 2) / k,
      });
    };
    for (const c of flow.captions) at(c.at, () => setCaption(c.text));
    for (const [side, beats] of [
      [today, flow.today.beats],
      [peeks, flow.peeks.beats],
    ] as const) {
      const pane = () =>
        root.current?.querySelector<HTMLElement>(
          `[data-side="${side === today ? "today" : "peeks"}"]`,
        ) ?? null;
      for (const b of beats) {
        if (b.do) {
          const op = b.do;
          at(b.at, () => side.setF(op));
        }
        if (b.type !== undefined) {
          const text = b.type;
          const ms = b.ms ?? 1_500;
          const step = Math.max(18, ms / Math.max(1, text.length));
          for (let i = 1; i <= text.length; i++)
            at(b.at + i * step, () => side.setF((x) => ({ ...x, typed: text.slice(0, i) })));
        }
        if (b.click) {
          const find = b.click;
          at(b.at - 700, () => {
            const p = pane();
            const el = p && find(p);
            if (el) pointAt(el);
          });
          at(b.at, () => {
            const p = pane();
            const el = p && find(p);
            setDown(true);
            if (el instanceof HTMLElement) el.click();
          });
          at(b.at + 160, () => setDown(false));
        }
        if (b.fill) {
          const { field, text } = b.fill;
          at(b.at - 700, () => {
            const p = pane();
            const el = p && field(p);
            if (el) pointAt(el);
          });
          at(b.at, () => {
            const p = pane();
            p && field(p)?.focus();
          });
          for (let i = 1; i <= text.length; i++)
            at(b.at + 200 + i * 70, () => {
              const p = pane();
              const el = p && field(p);
              if (el) typeInto(el, text.slice(0, i));
            });
          at(b.at + 400 + text.length * 70, () => {
            const p = pane();
            p &&
              field(p)?.dispatchEvent(
                new KeyboardEvent("keydown", { key: "Enter", bubbles: true }),
              );
          });
        }
      }
    }
    at(flow.length - 6_000, () => setEnded(true));
    at(flow.length - 4_000, () => setCursor(null));
    return () => ids.forEach(clearTimeout);
  }, []);

  const draft = (text: string) => {
    draftN.current += 1;
    return { id: draftN.current, text };
  };

  const pane = (
    <div data-side="peeks" className="h-full">
      <PeekProvider onSwitch={peeks.onSwitch} onFill={peeks.onFill}>
        <AgentThread
          messages={peeks.f.messages}
          running={peeks.f.running}
          draft={draft(peeks.f.typed)}
          onSend={noop}
          onStop={noop}
          onAnswer={peeks.onAnswer}
          views={PEEK_VIEWS}
          above={
            <PeekDock
              messages={peeks.f.messages}
              reading={peeks.f.reading}
              draft={peeks.f.draft}
              pending={peeks.f.pending}
              onDraft={(id, value) =>
                peeks.setF((x) => ({
                  ...x,
                  draft: x.draft && {
                    ...x.draft,
                    items: x.draft.items.map((it) =>
                      it.id === id && it.kind === "choice" ? { ...it, value, state: "set" } : it,
                    ),
                  },
                }))
              }
              name={peeks.f.missing}
              onPickName={(typed, name) =>
                peeks.setF((x) => ({
                  ...x,
                  typed: x.typed.replace(typed, name),
                  missing: x.missing && { ...x.missing, picked: name },
                }))
              }
            />
          }
          placeholder="Ask the agent"
          className="h-full"
        />
      </PeekProvider>
    </div>
  );

  if (solo)
    return (
      <div ref={root} className="relative h-dvh overflow-hidden bg-(--ui-paper)">
        <div className="mx-auto h-full max-w-[720px] px-4 pt-6">{pane}</div>
        <Cursor at={cursor} down={down} />
      </div>
    );

  return (
    <div
      ref={root}
      className="@container/flow relative grid h-dvh min-h-[640px] grid-rows-[auto_1fr] gap-3 overflow-hidden bg-(--ui-canvas) p-4"
    >
      <header className="flex min-w-0 flex-wrap items-center gap-x-4 gap-y-1 ps-1 pe-30">
        <span className="text-[15px] font-semibold text-(--ui-ink)">{flow.title}</span>
        <span
          key={caption}
          role="status"
          className="min-w-0 flex-1 basis-64 text-[13.5px] wrap-anywhere text-(--ui-ink-2) [animation:ui-fade_.3s_both]"
        >
          {caption}
        </span>
      </header>
      <div className="grid min-h-0 gap-4 @3xl/flow:grid-cols-2">
        <Side
          label="Today"
          tally={ended ? flow.today.tally : null}
          className="@max-3xl/flow:hidden"
        >
          <div data-side="today" className="h-full">
            <AgentThread
              messages={today.f.messages}
              running={today.f.running}
              draft={draft(today.f.typed)}
              onSend={noop}
              onStop={noop}
              onAnswer={today.onAnswer}
              placeholder="Ask the agent"
              className="h-full"
            />
          </div>
        </Side>
        <Side label="With turn peeks" tally={ended ? flow.peeks.tally : null}>
          {pane}
        </Side>
      </div>
      <Cursor at={cursor} down={down} />
    </div>
  );
}

function FlowPlayer({ flow }: { flow: Flow }) {
  const [run, setRun] = useState(0);
  return (
    <div className="relative">
      <FlowRun key={run} flow={flow} />
      <Button
        tone="quiet"
        size="dense"
        icon="repeat"
        className="absolute top-3 right-4 w-max"
        onClick={() => setRun((r) => r + 1)}
      >
        Play again
      </Button>
    </div>
  );
}

const flow = (f: Flow): Story => ({
  parameters: { layout: "fullscreen" },
  render: () => <FlowPlayer flow={f} />,
});

const film = (f: Flow): Story => ({
  parameters: { layout: "fullscreen" },
  render: () => <FlowRun flow={f} solo />,
});

/** Films (WA-1590, WA-1609): one whole turn, one pane, no captions; the picks show before Enter. */
export const FilmSite = film(FILMS.SITE);
export const FilmWinback = film(FILMS.WINBACK);
export const FilmExport = film(FILMS.EXPORT);
export const FilmTrip = film(FILMS.TRIP);

/** Dev: who opens the file is the person's to say; the agent waits on that alone. */
export const FlowExport = flow(FLOWS.EXPORT);
/** Dev: a name not in the code, settled before Enter. */
export const FlowNameCheck = flow(FLOWS.NAME);
/** Wren: keep or drop per link, switched while the agent reads on. */
export const FlowReview = flow(FLOWS.REVIEW);
/** Wren: a client's email batch; the send stays your yes. */
export const FlowEmails = flow(FLOWS.EMAILS);

/** A live turn holding these parts, as the dock reads it. */
const turn = (...parts: AgentMessage["parts"]): AgentMessage[] => [
  { id: "a1", role: "assistant", state: "live", parts },
];

const view = <T extends { id: string }>(name: string, data: T) =>
  ({ type: "view", id: data.id, name, data }) as const;

/** The log's copies of one live turn's calls. */
function LogOf({ m }: { m: AgentMessage | undefined }) {
  const parts = m?.parts ?? [];
  return (
    <LiveTurn.Provider value={m?.state === "live"}>
      {parts.map((p) => {
        if (p.type === "tool" && p.name === "AskUserQuestion")
          return <PEEK_VIEWS.choices key={p.id} data={choicesOf(p)} />;
        if (p.type !== "view") return null;
        const View = PEEK_VIEWS[p.name as keyof typeof PEEK_VIEWS];
        return View ? <View key={p.id} data={p.data} /> : null;
      })}
    </LiveTurn.Provider>
  );
}

/**
 * One live turn, small: the log copies over the dock, with the page's switch and fill wired. A
 * switch lands after a beat.
 */
function MiniTurn({ start }: { start: AgentMessage[] }) {
  const [ms, setMs] = useState(start);
  return (
    // a thread's paper: the log's opaque flight ground matches it, as in the app
    <div className="grid max-w-[560px] gap-3 rounded-[14px] bg-(--ui-paper) p-4 shadow-[inset_0_0_0_1px_var(--ui-hair)]">
      <PeekProvider
        onSwitch={(id, value) => {
          setMs((x) => patchPeek(x, id, { value, state: "pending" }));
          setTimeout(
            () =>
              setMs((x) =>
                patchPeek(x, id, { state: "applied", redo: "Edited 1 query and 1 test." }),
              ),
            900,
          );
        }}
        onFill={(id, text) =>
          setMs((x) => patchPeek(x, id, { value: text, redo: "Put the offer in all 34 drafts." }))
        }
      >
        <LogOf m={ms.at(-1)} />
        <PeekDock messages={ms} />
      </PeekProvider>
    </div>
  );
}

const OFFER: PeekBlankData = {
  id: "offer",
  question: "The offer",
  say: "Each draft is built around {}.",
  slot: "which offer",
  hint: "For example, a cleaning at a set price",
  note: "I draft around it and put it in when you say.",
};

/** Picked for you: the agent's pick is a dotted word in its sentence; while the turn runs, the word's popover switches it, it lands, it says what it redid. */
export const Choice: Story = {
  render: () => <MiniTurn start={turn(view("peek.choice", PEEK_CHOICE))} />,
  play: async ({ canvasElement }) => {
    const c = within(canvasElement);
    const page = within(canvasElement.ownerDocument.body); // the popover is in a portal
    await userEvent.click(c.getByRole("button", { name: /^Sort: Newest\. Picked for you/ }));
    await expect(await page.findByText("Picked for you")).toBeTruthy();
    await userEvent.click(page.getByRole("button", { name: "Name" }));
    await waitFor(() =>
      expect(c.getByRole("button", { name: /^Sort: Name\. Lands at its next step/ })).toBeTruthy(),
    );
    await waitFor(() => expect(c.getByText("Edited 1 query and 1 test.")).toBeTruthy(), {
      timeout: 2_000,
    });
  },
};

/** A blank the agent works around is grey words in its sentence; the dock points at it. Its popover's field fills it into the live turn on Enter. */
export const Blank: Story = {
  render: () => <MiniTurn start={turn(view("peek.blank", OFFER))} />,
  play: async ({ canvasElement }) => {
    const c = within(canvasElement);
    const page = within(canvasElement.ownerDocument.body);
    await expect(c.getByRole("region", { name: "Needs you" })).toBeTruthy();
    await userEvent.click(c.getByRole("button", { name: /^The offer: open/ }));
    await userEvent.type(
      await page.findByRole("textbox", { name: "The offer" }),
      "$99 cleaning{Enter}",
    );
    await waitFor(() => expect(c.getByText("Put the offer in all 34 drafts.")).toBeTruthy());
    await waitFor(() => expect(c.queryByRole("region", { name: "Needs you" })).toBeNull());
  },
};

const WAIT: AgentMessage["parts"][number] = {
  type: "tool",
  id: "w1",
  name: "AskUserQuestion",
  input: {
    questions: [
      {
        header: "Needed first",
        question: "Who opens the file?",
        multiSelect: false,
        options: [
          { label: "Clients, in a spreadsheet", description: "Plain headers, no ids." },
          { label: "Our import job", description: "Ids and raw values." },
        ],
      },
    ],
  },
  ask: {},
};

/** What waits on you: the wait first, then a blank. The agent's calls sit in the log above: one landing, one applied. */
export const Dock: Story = {
  render: () => (
    <MiniTurn
      start={turn(
        WAIT,
        view("peek.choice", {
          ...PEEK_CHOICE,
          question: "File type",
          options: [{ label: "CSV" }, { label: "Excel (.xlsx)" }],
          value: "Excel (.xlsx)",
          state: "pending",
          id: "fmt",
        }),
        view("peek.choice", {
          ...PEEK_CHOICE,
          id: "rows",
          question: "Rows shown",
          options: [{ label: "Last 20" }, { label: "Last 50" }, { label: "All, paged" }],
          value: "Last 50",
          state: "applied",
          redo: "Raised the page size and its test.",
        }),
        view("peek.blank", {
          ...OFFER,
          id: "drop",
          question: "Columns to leave out",
          say: "The export leaves out {}.",
          slot: "which columns",
          hint: "Say if any column is internal",
          note: "I export every column until you say.",
        }),
      )}
    />
  ),
};

/** Before Enter: how the agent reads the words, and a name the code doesn't have. */
export const DockBeforeSend: Story = {
  render: () => (
    <div className="max-w-[560px]">
      <PeekDock
        messages={[]}
        reading="Shows the audit trail on each account page."
        name={{
          typed: "AuditTrail",
          near: [
            { name: "ActivityLog", where: "packages/ui/src/activity.tsx" },
            { name: "activity_events", where: "a table in the worker" },
          ],
        }}
        onPickName={noop}
      />
    </div>
  ),
};

/** The plan in the log: one sentence with the agent's call and a filled blank in place, then an open blank that sentence does not name. */
export const Plan: Story = {
  render: () => {
    const Plan = PEEK_VIEWS["peek.plan"];
    return (
      <div className="max-w-[560px]">
        <Plan
          data={{
            goal: "A button on the people list that downloads the rows you see.",
            say: "I'll add a button to the people list that downloads the rows you see as {fmt}, leaving out {drop}.",
            items: [
              {
                kind: "choice",
                ...PEEK_CHOICE,
                id: "fmt",
                question: "File type",
                options: [{ label: "CSV" }, { label: "Excel (.xlsx)" }],
                value: "CSV",
                why: "Opens anywhere.",
              },
              {
                kind: "blank",
                id: "drop",
                question: "Columns to leave out",
                value: "internal notes",
              },
              // open, and not in the goal's sentence: its own sentence after it
              {
                kind: "blank",
                id: "file",
                question: "File name",
                say: "It saves the file as {}.",
                slot: "what name",
              },
            ],
          }}
        />
      </div>
    );
  },
};

const ANSWERED: ChoicesData = {
  id: "w1",
  questions: [
    {
      header: "Needed first",
      question: "Who opens the file?",
      multiSelect: false,
      options: [{ label: "Clients, in a spreadsheet" }, { label: "Our import job" }],
    },
  ],
  answers: { "Who opens the file?": "Clients, in a spreadsheet" },
  open: false,
  skipped: false,
};

/** The log's read-only copies, one per state: the same cards as the dock, switching nothing. */
export const LogCopies: Story = {
  render: () => {
    const Wait = PEEK_VIEWS.choices;
    const Pick = PEEK_VIEWS["peek.choice"];
    const Filled = PEEK_VIEWS["peek.blank"];
    const Named = PEEK_VIEWS["peek.name"];
    return (
      <div className="grid max-w-[560px] gap-3">
        <Wait data={ANSWERED} />
        {/* a typed answer: stock Choices */}
        <Wait
          data={{ ...ANSWERED, id: "w3", answers: { "Who opens the file?": "Both, for now" } }}
        />
        <Pick data={PEEK_CHOICE} />
        <Pick
          data={{
            ...PEEK_CHOICE,
            value: "Name",
            state: "applied",
            redo: "Edited 1 query and 1 test.",
          }}
        />
        <Pick data={{ ...PEEK_CHOICE, value: "Name", state: "late" }} />
        <Pick data={{ ...PEEK_CHOICE, value: "Last reply", state: "missed" }} />
        <Filled
          data={{ ...OFFER, value: "$99 cleaning", redo: "Put the offer in all 34 drafts." }}
        />
        <Named
          data={{
            typed: "AuditTrail",
            picked: "ActivityLog",
            near: [
              { name: "ActivityLog", where: "packages/ui/src/activity.tsx" },
              { name: "activity_events", where: "a table in the worker" },
            ],
          }}
        />
      </div>
    );
  },
  play: async ({ canvasElement }) => {
    const c = within(canvasElement);
    const page = within(canvasElement.ownerDocument.body);
    // read-only: the popover's chips switch nothing
    await userEvent.click(c.getByRole("button", { name: /^Sort: Last reply\. Never landed/ }));
    await expect(await page.findByText("Never landed")).toBeTruthy();
    for (const b of page.getAllByRole("button", { name: "Name" })) await expect(b).toBeDisabled();
  },
};

/**
 * One whole live turn in a thread (designs/2026-12-06-agent-chat-tune.md, Decision 3): picks are
 * words, the call that waits sits in the box. A switch lands after a beat.
 */
function WholeTurn({ start }: { start: AgentMessage[] }) {
  const [ms, setMs] = useState(start);
  return (
    // the side chat sits on paper
    <div className="h-dvh bg-(--ui-paper)">
      <div className="mx-auto h-full max-w-[720px]">
        <PeekProvider
          onSwitch={(id, value) => {
            setMs((x) => patchPeek(x, id, { value, state: "pending" }));
            setTimeout(() => setMs((x) => patchPeek(x, id, { state: "applied" })), 1_200);
          }}
          onFill={(id, text) => setMs((x) => patchPeek(x, id, { value: text }))}
        >
          <AgentThread
            messages={ms}
            running
            onSend={noop}
            onStop={noop}
            onAnswer={noop}
            views={PEEK_VIEWS}
            above={<PeekDock />}
            placeholder="Ask the agent"
            className="h-full"
          />
        </PeekProvider>
      </div>
    </div>
  );
}

/** Every part in one live turn: a range, a stepper, chips, a list, pick-any, a switch, days, a blank. The call that waits sits in the box. */
export const Turn: Story = {
  parameters: { layout: "fullscreen" },
  render: () => <WholeTurn start={TURN_ALL} />,
};

/** A pick in the box answers the call that waits: the row leaves, the word lands in the log. */
export const TurnAnswered: Story = {
  ...Turn,
  play: async ({ canvasElement }) => {
    const c = within(canvasElement);
    const box = within(await c.findByRole("region", { name: "Needs you" }));
    await expect(box.getByText("The agent waits on this")).toBeTruthy();
    await userEvent.click(box.getByRole("button", { name: /^frontdesk@/ }));
    await waitFor(() => expect(box.queryByText("The agent waits on this")).toBeNull());
    await waitFor(() =>
      expect(c.getByRole("button", { name: /^Which inbox sends\?: frontdesk@\./ })).toBeTruthy(),
    );
  },
};

/** A layout call in each state: picked with its reason, yours pending, applied, open. */
export const LayoutStates: Story = {
  parameters: { layout: "fullscreen" },
  render: () => <WholeTurn start={TURN_LAYOUTS} />,
};

/** The turn at the limits: long words, 12 options, the top of a range, all picked, a pending and a missed switch; one call the agent shows as a card. */
export const TurnWorst: Story = {
  parameters: { layout: "fullscreen" },
  render: () => <WholeTurn start={TURN_WORST} />,
};
