/**
 * Turn peeks (virtuoso/designs/2026-12-03-turn-peeks.md): the agent's calls inside a turn. What
 * still needs you sits over the box (`PeekDock`): the one question it waits on, a blank it leaves
 * for you, and, before Enter, the reading of your words and a name the code lacks. A decided call
 * lives in the log where it was made (`PEEK_VIEWS`): the agent's pick at once, yours on the pick,
 * flown there from the dock. While the turn runs, a log card still switches. A send, spend,
 * delete or publish stays `ConfirmCard`.
 */
import type { DataMessagePartProps } from "@assistant-ui/react";
import { AnimatePresence, LayoutGroup, motion, useReducedMotion } from "motion/react";
import {
  createContext,
  type ReactNode,
  useCallback,
  useContext,
  useEffect,
  useId,
  useRef,
  useState,
} from "react";
import { Answer, Choices, Say } from "./agent-cards.js";
import {
  type AgentMessage,
  type ChoicesData,
  choicesOf,
  InThread,
  LiveTurn,
  useLastMessage,
} from "./agent-thread.js";
import { Ring } from "./busy.js";
import { Button } from "./controls.js";
import { cx } from "./format.js";
import { tipProps } from "./hint.js";
import { Icon, type IconName } from "./icons.js";
import { EASE, MOVE } from "./motion.js";

/**
 * picked: the agent chose and went on. set: you chose. pending: your switch waits for the agent's
 * next step. late: the work it touched went out first. missed: the turn ended with no ack.
 */
export type PeekState = "picked" | "set" | "pending" | "applied" | "late" | "missed";

export interface PeekOption {
  label: string;
  hint?: string | undefined;
}

export interface PeekChoiceData {
  id: string;
  question: string;
  options: readonly PeekOption[];
  value: string;
  state: PeekState;
  /** The agent's reason for its pick. */
  why?: string | undefined;
  /** What the agent redid once your switch landed. */
  redo?: string | undefined;
}

export interface PeekBlankData {
  id: string;
  question: string;
  /** Your words, once filled. */
  value?: string | undefined;
  /** Shown in the empty field. */
  hint?: string | undefined;
  /** What the agent does while it waits for this. */
  note?: string | undefined;
  /** What your words filled, once the agent used them. */
  redo?: string | undefined;
}

export type PeekPlanItem =
  | ({ kind: "choice" } & PeekChoiceData)
  | ({ kind: "blank" } & PeekBlankData);

export interface PeekPlanData {
  goal: string;
  items: readonly PeekPlanItem[];
}

/** A name in your words the code lacks; `picked` once you chose one. */
export interface PeekName {
  /** The word as typed. */
  typed: string;
  /** Real names close to it, with where each lives. */
  near: readonly { name: string; where: string }[];
  picked?: string | undefined;
}

/** The page's side: a switch and a fill go to the agent as mid-turn messages. */
export interface PeekHandlers {
  onSwitch?: ((id: string, value: string) => void) | undefined;
  onFill?: ((id: string, text: string) => void) | undefined;
}

const Handlers = createContext<PeekHandlers>({});

export function PeekProvider({ children, ...h }: PeekHandlers & { children: ReactNode }) {
  return <Handlers.Provider value={h}>{children}</Handlers.Provider>;
}

/** "open": a blank or a wait still unanswered (DESIGN.md "A choice"); a choice is never open. */
type Who = PeekState | "open";

const STATE: Record<Who, { word: string; icon: IconName | null; tone: string }> = {
  picked: { word: "Picked for you", icon: "bot", tone: "text-(--ui-ink-3)" },
  set: { word: "You set", icon: "user", tone: "text-(--ui-ink-2)" },
  pending: { word: "Lands at its next step", icon: null, tone: "text-(--ui-ink-3)" }, // the ring keeps --ui-live
  open: { word: "Open", icon: "unchecked", tone: "text-(--ui-ink-3)" },
  applied: { word: "Applied", icon: "check", tone: "text-(--ui-good-ink)" },
  late: { word: "Too late for this turn", icon: "clock", tone: "text-(--ui-ink-3)" },
  missed: { word: "Never landed", icon: "clock", tone: "text-(--ui-ink-3)" },
};

function StateWord({ state }: { state: Who }) {
  const s = STATE[state];
  return (
    <span
      key={state}
      className={cx(
        "inline-flex flex-none items-center gap-1.5 text-[12.5px] font-medium [animation:ui-fade_.18s_both]",
        s.tone,
      )}
    >
      {s.icon ? <Icon name={s.icon} size={12} /> : <Ring />}
      {s.word}
    </span>
  );
}

/** A call in the log: a row on the thread, no card (ST-6); space groups it. */
const ROW = "grid gap-1.5 py-1";

/** DESIGN.md "A choice": control corners; off is paper on a hair ring, the pick ink on fill. */
const CHIP =
  "relative inline-flex min-h-7 max-w-full pointer-coarse:min-h-11 items-center rounded-(--ui-radius) px-2.5 py-0.5 text-left text-[12.5px] transition-[background-color,color,box-shadow] duration-150";
const CHIP_OFF =
  "bg-(--ui-paper) text-(--ui-ink-2) shadow-[inset_0_0_0_1px_var(--ui-hair)] enabled:hover:text-(--ui-ink) enabled:hover:shadow-[inset_0_0_0_1px_var(--ui-edge)]";
const CHIP_ON = "font-medium text-(--ui-ink)";

/** The pick's fill: one per chip row, it slides to the new option (MO-3). */
function PickFill() {
  const still = useReducedMotion() ?? false;
  return (
    <motion.span
      layoutId="pick"
      aria-hidden
      transition={still ? { duration: 0 } : MOVE}
      className="absolute inset-0 rounded-(--ui-radius) bg-(--ui-fill) shadow-[inset_0_0_0_1px_var(--ui-edge)]"
    />
  );
}

/**
 * One line: the call, its options or field, its state at the end. Narrow: the call and its state
 * on the first line, the options under them.
 */
function Line({ text, end, children }: { text: string; end: ReactNode; children: ReactNode }) {
  return (
    <div className="@container/line min-w-0">
      <div className="flex min-w-0 flex-wrap items-center gap-x-2.5 gap-y-1.5">
        <span className="min-w-0 text-[13.5px] font-semibold wrap-anywhere text-(--ui-ink)">
          {text}
        </span>
        <span className="order-3 flex min-w-0 basis-full @md/line:order-2 @md/line:flex-1 @md/line:basis-auto">
          {children}
        </span>
        <span className="order-2 ms-auto flex @md/line:order-3">{end}</span>
      </div>
    </div>
  );
}

const SUB = "text-[12.5px]/[1.4] text-(--ui-ink-3)";

/**
 * A call's card in the dock and its copy in the log share one `layoutId`: an answered call flies
 * from the dock to its place in the log. Off (a story, an ended turn): a plain card.
 */
function Fly({
  id,
  on,
  className,
  children,
}: {
  id: string;
  on: boolean;
  className?: string | undefined;
  children: ReactNode;
}) {
  const still = useReducedMotion() ?? false;
  const landed = useContext(Landed);
  // one element type on and off: the turn's end must not remount (and replay) the card
  return (
    <motion.div
      // dock row and log card differ in size: move, never scale the text
      {...(on ? { layoutId: `peek:${id}`, layout: "position" as const } : {})}
      onLayoutAnimationComplete={landed}
      layoutCrossfade={false} // one solid copy in flight; a crossfade doubles the text
      transition={still ? { duration: 0 } : { duration: 0.32, ease: EASE }}
      // opaque and on top in flight: no text over the rows it passes
      className={cx(
        // a call landing inside lifts this card's whole context over the rows below (MO-29)
        on && "relative z-10 bg-(--peek-ground,var(--ui-paper)) has-[[data-landing]]:z-30",
        className,
      )}
    >
      {children}
    </motion.div>
  );
}

/** The live flag, and whether the card mounted live: a card born live flew in, so it never rises. */
function useLive() {
  const live = useContext(LiveTurn);
  const [born] = useState(live);
  return { live, born };
}

/** Told by a card when its flight ends: its slot drops the lift. */
const Landed = createContext<() => void>(() => {});

/**
 * A log slot that opens on its height while a call flies into it, so the rows below slide down.
 * `gap`: the parent grid's gap in px, cancelled at height 0. No clip: the card shows in flight.
 */
function Room({ on, gap, children }: { on: boolean; gap: number; children: ReactNode }) {
  const still = useReducedMotion() ?? false;
  const [landing, setLanding] = useState(on);
  useEffect(() => {
    if (!landing) return;
    const t = setTimeout(() => setLanding(false), 1000); // backstop: a card that never flew
    return () => clearTimeout(t);
  }, [landing]);
  const done = useCallback(() => setLanding(false), []);
  return (
    <Landed.Provider value={done}>
      <motion.div
        // while its card lands: over the rows it passes, whose opaque ground would cut it
        data-landing={landing || undefined}
        className={landing ? "relative z-30" : undefined}
        initial={on ? { height: 0, marginTop: -gap } : false}
        animate={{ height: "auto", marginTop: 0 }}
        // open before the card lands (0.32 s): it arrives in its room, the rows below already moved
        transition={still ? { duration: 0 } : { duration: 0.24, ease: EASE }}
      >
        {children}
      </motion.div>
    </Landed.Provider>
  );
}

/** The options as chips; the one in force is filled. Read-only: the same chips, disabled. */
function Chips({
  label,
  options,
  value,
  onPick,
}: {
  label: string;
  options: readonly PeekOption[];
  value: string | undefined;
  onPick: ((label: string) => void) | null;
}) {
  const group = useId();
  return (
    <LayoutGroup id={group}>
      <fieldset
        disabled={!onPick}
        className="m-0 flex min-w-0 flex-wrap gap-1 border-0 p-0"
        aria-label={label}
      >
        {options.map((o) => {
          const on = o.label === value;
          return (
            <button
              key={o.label}
              type="button"
              aria-pressed={on}
              onClick={() => (on ? undefined : onPick?.(o.label))}
              {...tipProps(o.hint)}
              className={cx(CHIP, on ? CHIP_ON : CHIP_OFF)}
            >
              {on ? <PickFill /> : null}
              <span className="relative min-w-0 wrap-anywhere">{o.label}</span>
            </button>
          );
        })}
      </fieldset>
    </LayoutGroup>
  );
}

/**
 * Feedback where your call lands: the shared just-changed flash (`ui-changed`), once per state. Live turns only,
 * so an old thread never flashes on load.
 */
function Wash({ on, k }: { on: boolean; k: string }) {
  const live = useContext(LiveTurn);
  if (!live || !on) return null;
  return (
    <span
      key={k}
      aria-hidden
      className="pointer-events-none absolute inset-0 animate-ui-changed rounded-(--ui-radius)"
    />
  );
}

/**
 * A line under a call that comes and goes with its state: it opens and closes on its height, so
 * the rows below slide (MO-1). Closed, it cancels the parent grid's 6 px gap.
 */
function Grow({ show, id, children }: { show: boolean; id: string; children: ReactNode }) {
  const still = useReducedMotion() ?? false;
  const room = still ? { duration: 0 } : { duration: 0.24, ease: EASE };
  const ink = (delay: number) => (still ? { duration: 0 } : { duration: 0.16, ease: EASE, delay });
  return (
    <AnimatePresence initial={false}>
      {show ? (
        <motion.div
          key={id}
          initial={{ height: 0, opacity: 0, filter: "blur(2px)", marginTop: -6 }}
          // text after its room opens, and leaves before it shuts: never cut mid-line (MO-29)
          animate={{
            height: "auto",
            marginTop: 0,
            opacity: 1,
            filter: "blur(0px)",
            transition: { height: room, marginTop: room, opacity: ink(0.12), filter: ink(0.12) },
          }}
          exit={{
            height: 0,
            marginTop: -6,
            opacity: 0,
            filter: "blur(2px)",
            transition: {
              height: { ...room, delay: still ? 0 : 0.1 },
              marginTop: { ...room, delay: still ? 0 : 0.1 },
              opacity: ink(0),
              filter: ink(0),
            },
          }}
          className="grid overflow-hidden"
        >
          {children}
        </motion.div>
      ) : null}
    </AnimatePresence>
  );
}

const Redo = ({ text }: { text: string }) => (
  <span className="flex items-start gap-1.5 text-[12.5px]/[1.4] text-(--ui-good-ink) [animation:ui-fade_.2s_both]">
    <Icon name="check" size={12} className="mt-0.5 flex-none" />
    {text}
  </span>
);

/** A call the agent made and went on with. Live (its turn runs): another option switches it. */
function ChoiceBody({ d, live }: { d: PeekChoiceData; live: boolean }) {
  const { onSwitch } = useContext(Handlers);
  const say = useContext(Say);
  const over = d.state === "late" || d.state === "missed";
  return (
    <div data-peek={live ? d.id : undefined} className="relative grid min-w-0 gap-1.5">
      <Wash on={d.state === "pending" || d.state === "applied"} k={d.state} />
      <Line text={d.question} end={<StateWord state={d.state} />}>
        <Chips
          label={d.question}
          options={d.options}
          value={d.value}
          onPick={live && !over && onSwitch ? (v) => onSwitch(d.id, v) : null}
        />
      </Line>
      <Grow show={!!d.why && d.state === "picked"} id="why">
        <span className={SUB}>{d.why}</span>
      </Grow>
      <Grow show={!!d.redo && d.state === "applied"} id="redo">
        <Redo text={d.redo ?? ""} />
      </Grow>
      {over ? (
        <span className={cx(SUB, "flex flex-wrap items-center gap-2")}>
          {d.state === "late"
            ? "The work it touched already went out."
            : "The turn ended before the agent took it."}
          <Button
            size="dense"
            onClick={() => say(`${d.question}: use ${d.value}, and redo what it touched.`)}
          >
            Send as a follow-up
          </Button>
        </span>
      ) : null}
    </div>
  );
}

/** A field the agent leaves empty and works around. Live (the dock): your words fill it mid-turn. */
function BlankBody({ d, live }: { d: PeekBlankData; live: boolean }) {
  const { onFill } = useContext(Handlers);
  const [text, setText] = useState("");
  const card = useRef<HTMLDivElement>(null);
  const filled = d.value !== undefined;
  return (
    <div
      ref={card}
      tabIndex={-1}
      data-peek={live ? d.id : undefined}
      className="relative grid min-w-0 gap-1.5 outline-none"
    >
      <Wash on={filled} k="filled" />
      <Line text={d.question} end={<StateWord state={filled ? "set" : "open"} />}>
        {filled ? (
          <span
            key="v"
            className="min-w-0 text-[13.5px] wrap-anywhere text-(--ui-ink) [animation:ui-fade_.18s_both]"
          >
            {d.value}
          </span>
        ) : (
          <input
            // edit-ok: one blank, sent to the live turn on Enter
            aria-label={d.question}
            placeholder={d.hint ?? "Type when you know"}
            value={text}
            disabled={!live || !onFill}
            onChange={(e) => setText(e.target.value)}
            onKeyDown={(e) => {
              if (e.key !== "Enter" || !text.trim()) return;
              card.current?.focus({ preventScroll: true }); // input unmounts; no scroll jump
              onFill?.(d.id, text.trim());
            }}
            className="h-8 min-w-[min(12rem,100%)] pointer-coarse:h-11 pointer-coarse:text-base flex-1 rounded-(--ui-radius) border-0 bg-(--ui-paper) px-2.5 text-[13.5px] text-(--ui-ink) shadow-[inset_0_0_0_1px_var(--ui-edge)] outline-none placeholder:text-(--ui-ink-3) focus:shadow-[inset_0_0_0_1.5px_var(--ui-focus)]"
          />
        )}
      </Line>
      <Grow show={!!d.note && !filled} id="note">
        <span className={SUB}>{d.note}</span>
      </Grow>
      <Grow show={!!d.redo && filled} id="redo">
        <Redo text={d.redo ?? ""} />
      </Grow>
    </div>
  );
}

/** One question, one pick, from the options: the dock draws it; anything more is stock `Choices`. */
function simpleWait(c: ChoicesData) {
  const q = c.questions[0];
  if (c.questions.length !== 1 || !q || q.multiSelect || c.skipped) return false;
  const a = c.answers?.[q.question];
  return a === undefined || q.options.some((o) => o.label === a);
}

/** AskUserQuestion, one question: the agent stops on it. Live (the dock): a pick answers it. */
function WaitBody({ c, live }: { c: ChoicesData; live: boolean }) {
  const answer = useContext(Answer);
  const q = c.questions[0];
  if (!q) return null;
  const value = c.answers?.[q.question];
  return (
    <div data-peek={live ? c.id : undefined} className="relative grid min-w-0">
      <Wash on={value !== undefined} k="answered" />
      <Line text={q.question} end={<StateWord state={value === undefined ? "open" : "set"} />}>
        <Chips
          label={q.question}
          options={q.options.map((o) => ({ label: o.label, hint: o.description }))}
          value={value}
          onPick={live && c.open ? (v) => answer(c.id, true, { [q.question]: v }) : null}
        />
      </Line>
    </div>
  );
}

/** A name the code lacks and the close real names. Live (the dock): a pick swaps it in your words. */
function NameCard({ n, onPick }: { n: PeekName; onPick?: ((name: string) => void) | undefined }) {
  const live = !!onPick && n.picked === undefined;
  return (
    <div className="grid gap-1.5 rounded-[14px] bg-(--ui-warn-tint) px-2.5 py-2 text-[12.5px]">
      <span className="flex items-start gap-1.5 text-(--ui-warn-ink)">
        <Icon name="search" size={13} className="mt-0.5 flex-none" />
        <span key={String(live)} className="min-w-0 wrap-anywhere [animation:ui-fade_.18s_both]">
          No “{n.typed}” in the code. {live ? "Did you mean:" : "You meant:"}
        </span>
      </span>
      <fieldset disabled={!live} className="m-0 flex min-w-0 flex-wrap gap-1.5 border-0 p-0">
        {n.near.map((x) => {
          const on = x.name === n.picked;
          return (
            <button
              key={x.name}
              type="button"
              aria-pressed={on}
              // the word swap in the box is instant, as in any editor's autocomplete (MO-4)
              onClick={() => onPick?.(x.name)}
              className={cx(
                CHIP,
                "gap-1.5",
                on
                  ? "bg-(--ui-fill) text-(--ui-ink) shadow-[inset_0_0_0_1px_var(--ui-edge)]"
                  : CHIP_OFF,
              )}
            >
              <span className="font-medium">{x.name}</span>
              <span className="min-w-0 wrap-anywhere text-(--ui-ink-3)">{x.where}</span>
            </button>
          );
        })}
      </fieldset>
    </div>
  );
}

/** How the agent reads the words in the box: a fast model, one call per pause (D2, open). */
function ReadingLine({ text }: { text: string }) {
  return (
    <span className="inline-flex max-w-full items-start gap-1.5 rounded-[14px] bg-(--ui-accent-tint) px-2.5 py-1 text-[12.5px]/[1.45] text-(--ui-ink)">
      <Icon name="eye" size={13} className="mt-0.5 flex-none text-(--ui-live)" />
      <span key={text} className="min-w-0 wrap-anywhere [animation:ui-fade_.15s_both]">
        <span className="font-medium text-(--ui-live)">Reads as </span>
        {text}
      </span>
    </span>
  );
}

// Log copies, at the point each call was made, once it has a value. While the turn runs, a choice
// still switches here; it never sits in the dock.

function PeekChoice({ data }: { data: unknown }) {
  const live = useContext(LiveTurn);
  const d = data as PeekChoiceData;
  return (
    <Fly id={d.id} on={live} className={cx("ui-rise", ROW)}>
      <ChoiceBody d={d} live={live} />
    </Fly>
  );
}

function PeekBlank({ data }: { data: unknown }) {
  const { live, born } = useLive();
  const d = data as PeekBlankData;
  if (d.value === undefined) return null;
  return (
    <Room on={live} gap={8}>
      <Fly id={d.id} on={live} className={cx(!born && "ui-rise", ROW)}>
        <BlankBody d={d} live={false} />
      </Fly>
    </Room>
  );
}

/** The agent's first step on work past a few steps: the goal, then each call once it has a value. */
function PeekPlan({ data }: { data: unknown }) {
  const { live, born } = useLive();
  const d = data as PeekPlanData;
  return (
    <section
      aria-label="Before I start"
      // ui-rise isolates it: a blank landing inside lifts the whole plan over later rows (z-10 ties)
      className={cx("ui-rise grid gap-1.5 py-1", live && "relative z-10 has-[[data-landing]]:z-30")}
    >
      <div className="grid gap-0.5">
        <span className="text-[12.5px] font-semibold text-(--ui-ink-3)">Before I start</span>
        <span className="text-[14px]/[1.45] text-(--ui-ink)">{d.goal}</span>
      </div>
      {d.items.map((it) =>
        it.kind === "blank" && it.value === undefined ? null : (
          <Room key={it.id} on={live && it.kind === "blank"} gap={10}>
            <Fly
              id={it.id}
              on={live && it.kind === "blank"}
              className={cx(
                "pt-1",
                !(born && it.kind === "blank") && "[animation:ui-fade_.2s_both]",
              )}
            >
              {it.kind === "choice" ? (
                <ChoiceBody d={it} live={live} />
              ) : (
                <BlankBody d={it} live={false} />
              )}
            </Fly>
          </Room>
        ),
      )}
    </section>
  );
}

/** AskUserQuestion in the log: a simple one once answered (open, it is in the dock); else stock. */
function PeekWait(props: { data: unknown }) {
  const { live, born } = useLive();
  const c = props.data as ChoicesData;
  if (!c.questions.length) return null;
  if (!simpleWait(c)) return <Choices {...(props as DataMessagePartProps<ChoicesData>)} />;
  if (!c.answers) return null;
  return (
    <Room on={live} gap={8}>
      <Fly id={c.id} on={live} className={cx(!born && "ui-rise", ROW)}>
        <WaitBody c={c} live={false} />
      </Fly>
    </Room>
  );
}

/** Under your message: the name you picked before Enter. */
function PeekNamePick({ data }: { data: unknown }) {
  return <NameCard n={data as PeekName} />;
}

/**
 * The `views` a thread needs to draw peeks: `{ type: "view", name: "peek.choice", data }`.
 * `choices` takes over AskUserQuestion's card: pair these with `PeekDock`, or a simple open
 * question shows nowhere.
 */
export const PEEK_VIEWS = {
  "peek.choice": PeekChoice,
  "peek.blank": PeekBlank,
  "peek.plan": PeekPlan,
  "peek.name": PeekNamePick,
  choices: PeekWait,
} as const;

type DockCall = { kind: "blank"; d: PeekBlankData } | { kind: "wait"; c: ChoicesData };

/**
 * What the live turn still needs from you: a simple open wait first (the agent is stopped on it),
 * then each empty blank. A choice is decided once made: it goes to the log, never here.
 */
function callsOf(m: AgentMessage | undefined): DockCall[] {
  if (m?.role !== "assistant" || m.state !== "live") return [];
  const waits: DockCall[] = [];
  const blanks: DockCall[] = [];
  const blank = (d: PeekBlankData) => {
    if (d.value === undefined) blanks.push({ kind: "blank", d });
  };
  for (const p of m.parts) {
    if (p.type === "tool" && p.name === "AskUserQuestion") {
      const c = choicesOf(p);
      if (c.open && simpleWait(c)) waits.push({ kind: "wait", c });
    } else if (p.type === "view" && p.name === "peek.blank") {
      blank(p.data as PeekBlankData);
    } else if (p.type === "view" && p.name === "peek.plan") {
      for (const it of (p.data as PeekPlanData).items) if (it.kind === "blank") blank(it);
    }
  }
  return [...waits, ...blanks];
}

/**
 * Over the box: what still needs you. Before Enter, the reading and a missing name; while a turn
 * runs, its wait and its empty blanks. A pick or a fill sends the call to the log at once. It
 * closes when nothing is left or the turn ends.
 */
type DockProps = {
  /** Out of a thread only (a story); in `AgentThread`'s `above`, the dock reads the thread. */
  messages?: readonly AgentMessage[] | undefined;
  reading?: string | undefined;
  name?: PeekName | undefined;
  onPickName?: ((typed: string, picked: string) => void) | undefined;
};

export function PeekDock(p: DockProps) {
  return useContext(InThread) ? (
    <ThreadDock {...p} />
  ) : (
    <DockRows {...p} last={p.messages?.at(-1)} />
  );
}

// the thread's store, not the host's prop: an answered call leaves the dock in the commit its log copy mounts in
function ThreadDock(p: DockProps) {
  return <DockRows {...p} last={useLastMessage()} stacked />;
}

function DockRows({
  last,
  reading,
  name,
  onPickName,
  stacked,
}: DockProps & {
  last: AgentMessage | undefined;
  /** In a thread: the top of the composer's box (AG-10), its fill and corners, a hair under it. */
  stacked?: boolean;
}) {
  const still = useReducedMotion() ?? false;
  const calls = callsOf(last);
  const rows: { key: string; node: ReactNode }[] = [];
  if (reading) rows.push({ key: "reading", node: <ReadingLine text={reading} /> });
  if (name)
    rows.push({
      key: `name-${name.typed}`,
      node: (
        <NameCard n={name} onPick={onPickName ? (x) => onPickName(name.typed, x) : undefined} />
      ),
    });
  for (const c of calls) {
    const id = c.kind === "wait" ? c.c.id : c.d.id;
    rows.push({
      key: id,
      node: (
        <Fly id={id} on>
          {c.kind === "wait" ? <WaitBody c={c.c} live /> : <BlankBody d={c.d} live />}
        </Fly>
      ),
    });
  }
  const title = calls.length ? "Waits on you" : "Before you send";
  return (
    <AnimatePresence initial={false}>
      {rows.length ? (
        <motion.section
          key="dock"
          aria-label={title}
          data-dock
          initial={{ height: 0, opacity: 0, marginBottom: 0 }}
          animate={{ height: "auto", opacity: 1, marginBottom: stacked ? 0 : 8 }}
          exit={{ height: 0, opacity: 0, marginBottom: 0 }}
          transition={still ? { duration: 0 } : { duration: 0.24, ease: EASE }}
          className="overflow-hidden"
        >
          <div
            className={cx(
              "grid",
              stacked
                ? // the box's fill made opaque: a row's ground in flight matches it
                  "rounded-t-[12px] bg-(--peek-ground) shadow-[inset_0_-1px_0_var(--ui-hair)] [--peek-ground:color-mix(in_srgb,var(--ui-ink)_5%,var(--ui-paper))]"
                : "rounded-[12px] bg-(--ui-paper) shadow-[inset_0_0_0_1px_var(--ui-hair),var(--ui-raise)]",
            )}
          >
            {/* no title row: each row's state word says what it waits on */}
            <div className="ui-scroll-fade-y max-h-[min(40dvh,320px)] overflow-y-auto overscroll-contain">
              <AnimatePresence initial={false}>
                {rows.map((r) => (
                  <Slide key={r.key} still={still}>
                    {r.node}
                  </Slide>
                ))}
              </AnimatePresence>
            </div>
          </div>
        </motion.section>
      ) : null}
    </AnimatePresence>
  );
}

/** A dock row, in and out on its height; a hairline between rows. */
function Slide({ children, still }: { children: ReactNode; still: boolean }) {
  return (
    <motion.div
      initial={{ height: 0, opacity: 0 }}
      animate={{ height: "auto", opacity: 1 }}
      exit={{ height: 0, opacity: 0 }}
      transition={still ? { duration: 0 } : { duration: 0.24, ease: EASE }}
      className="overflow-hidden [&+&]:border-t [&+&]:border-(--ui-hair)"
    >
      <div className="px-3 py-2">{children}</div>
    </motion.div>
  );
}
