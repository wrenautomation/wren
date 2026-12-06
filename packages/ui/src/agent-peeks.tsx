/**
 * Turn peeks (virtuoso/designs/2026-12-03-turn-peeks.md, "Picks inside the sentence"): the
 * agent's calls inside a turn, as words in its own sentence. A guess has a dotted line, a value
 * you set a solid one, an open blank is grey words. A click opens the call: its question, its
 * options, its reason, who set it. Over the box (`PeekDock`) sits only what needs you now: the
 * one question the agent waits on, a pointer to an open blank, and, before Enter, the reading of
 * your words and a name the code lacks. A send, spend, delete or publish stays `ConfirmCard`.
 */
import { type DataMessagePartProps, useAuiState } from "@assistant-ui/react";
import { AnimatePresence, motion } from "motion/react";
import { createContext, Fragment, type ReactNode, useContext, useState } from "react";
import { Answer, Choices, Say } from "./agent-cards.js";
import { Chips, Part, same, wordOf } from "./agent-parts.js";
import {
  type AgentMessage,
  type ChoicesData,
  choicesOf,
  InThread,
  LiveTurn,
  useLastMessage,
} from "./agent-thread.js";
import { Ring } from "./busy.js";
import { Popover, PopoverContent, PopoverTrigger } from "./components/ui/popover.js";
import { Button, type ButtonTone } from "./controls.js";
import { cx } from "./format.js";
import { tipProps } from "./hint.js";
import { Icon, type IconName } from "./icons.js";
import { EASE, FitHeight, MOTION, SETTLE, Swap, useStill } from "./motion.js";

export { wordOf };

/**
 * picked: the agent chose and went on. set: you chose. pending: your switch waits for the agent's
 * next step. late: the work it touched went out first. missed: the turn ended with no ack.
 * open: a call that `waits`, not yet answered; `value` is the agent's suggestion.
 */
export type PeekState = "picked" | "set" | "pending" | "applied" | "late" | "missed" | "open";

/** A page block in a layout option's wireframe (designs/2026-12-06-agent-chat-tune.md, Decision 4). */
export type WireBlock = "nav" | "hero" | "text" | "image" | "card" | "form" | "footer";

export interface PeekOption {
  label: string;
  hint?: string | undefined;
  /** A page layout, top to bottom: rows of blocks side by side. Every option has one: a layout pick. */
  wire?: readonly (readonly WireBlock[])[] | undefined;
  /** A button style, drawn as the real button: every option has one, a style pick. */
  face?: { tone: ButtonTone; icon?: IconName | undefined; text: string } | undefined;
  /** Before the label in a list (a place's pin). */
  icon?: IconName | undefined;
}

/**
 * What a call's value may be, as a JSON Schema fragment (designs/2026-12-06-agent-chat-tune.md,
 * Decision 1): the agent says the type and limits, `controlFor` picks the part. An enum's items
 * are the call's `options`, with their hints.
 */
export interface PeekSchema {
  type?: "string" | "number" | "integer" | "boolean" | "array" | undefined;
  minimum?: number | undefined;
  maximum?: number | undefined;
  multipleOf?: number | undefined;
  /** A day; `date-range` is two ISO days, first and last. */
  format?: "date" | "date-range" | undefined;
  /** Before a number in the sentence ("$"). */
  "x-prefix"?: string | undefined;
  /** After a number in the sentence ("rows"). */
  "x-unit"?: string | undefined;
  /** The word for the maximum ("all rows"). */
  "x-all"?: string | undefined;
  /** A switch's two words, on then off ("Skip them", "Keep them"). */
  "x-words"?: readonly [string, string] | undefined;
  /** A date's first day, ISO; left out: today. A range: the month it opens on. */
  "x-from"?: string | undefined;
}

export type PeekValue = string | number | boolean | readonly string[];

/**
 * The part a call opens: chips, a list, a slider, a stepper, pick-any, a switch, day chips, a
 * month to pick a range on, tiles (wireframes or button styles).
 */
export type PeekControl =
  | "chips"
  | "list"
  | "range"
  | "stepper"
  | "any"
  | "switch"
  | "days"
  | "dates"
  | "tiles";

export interface PeekChoiceData {
  id: string;
  question: string;
  options: readonly PeekOption[];
  value: PeekValue;
  /** Left out: one of `options`. */
  schema?: PeekSchema | undefined;
  /** The agent stops until you answer: the call's part sits in the box (D3), its word in the log. */
  waits?: boolean | undefined;
  /** The turn's main ask, not a word in a sentence: a card in the turn (D2). Left out: its word (D1). */
  card?: boolean | undefined;
  state: PeekState;
  /** The agent's sentence, `{}` where the value goes ("Sorted by {}."). Left out: "<question>: {}." */
  say?: string | undefined;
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
  /** The sentence, `{}` where the blank sits. Left out: "<question>: {}." */
  say?: string | undefined;
  /** The grey words in the blank ("which columns"). Left out: the question. */
  slot?: string | undefined;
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
  /** The goal as one sentence with each item in place by id ("…as {fmt}, for {who}."). */
  say?: string | undefined;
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
  onSwitch?: ((id: string, value: PeekValue) => void) | undefined;
  onFill?: ((id: string, text: string) => void) | undefined;
}

const Handlers = createContext<PeekHandlers>({});

export function PeekProvider({ children, ...h }: PeekHandlers & { children: ReactNode }) {
  return <Handlers.Provider value={h}>{children}</Handlers.Provider>;
}

/** A call that stops the agent until you answer. */
const blocks = (d: PeekChoiceData) => !!d.waits && d.state === "open";

/** The agent's prose: the reply's body text, so a call reads as part of what it says. */
const SAY = "m-0 min-w-0 text-[14.5px]/[1.55] text-pretty wrap-anywhere text-(--ui-ink)";
/** A quiet line: under the sentence, in the dock, in a popover's head. */
const NOTE = "m-0 text-[13px]/[1.45] text-(--ui-ink-2)";

/** The schema's part (Decision 1 B): a range over 12 steps slides, a shorter one steps. */
export function controlFor(d: {
  schema?: PeekSchema | undefined;
  options: readonly PeekOption[];
}): PeekControl {
  const s = d.schema ?? {};
  if (s.format === "date-range") return "dates";
  if (s.type === "boolean") return "switch";
  if (s.type === "array") return "any";
  if (s.format === "date") return "days";
  if (s.type === "number" || s.type === "integer") {
    const span =
      s.minimum === undefined || s.maximum === undefined
        ? 0
        : (s.maximum - s.minimum) / (s.multipleOf ?? 1);
    return span > 12 ? "range" : "stepper";
  }
  if (d.options.length > 0 && d.options.every((o) => o.wire || o.face)) return "tiles";
  // a hint is the option's consequence: in view, not only on hover (AG-20)
  return d.options.length <= 4 && !d.options.some((o) => o.hint) ? "chips" : "list";
}

/** "Sorted by {}." or the question with the slot after it. */
const sayOf = (question: string, say: string | undefined) =>
  say ?? (/[?:]$/.test(question) ? `${question} {}.` : `${question}: {}.`);

/** The sentence with each `{}` or `{id}` swapped for its node. */
function words(say: string, slot: (key: string) => ReactNode): ReactNode {
  const out: ReactNode[] = [];
  let at = 0;
  for (const m of say.matchAll(/\{(\w*)\}/g)) {
    out.push(say.slice(at, m.index));
    out.push(<Fragment key={m.index}>{slot(m[1] ?? "")}</Fragment>);
    at = m.index + m[0].length;
  }
  out.push(say.slice(at));
  return out;
}

/** open: a blank unanswered, or a choice that waits (shown as `waits`). */
type Who = PeekState | "waits";

const STATE: Record<Who, { word: string; icon: IconName | null; tone: string }> = {
  // Decision 2: the agent's in ink-2, yours in --ui-live, done in --ui-good
  picked: { word: "Picked for you", icon: "agent", tone: "text-(--ui-ink-2)" },
  set: { word: "You set", icon: "user", tone: "text-(--ui-live)" },
  pending: { word: "Lands at its next step", icon: null, tone: "text-(--ui-live)" },
  open: {
    word: "Open: the agent goes on without it",
    icon: "blank",
    tone: "text-(--ui-ink-2)",
  },
  waits: { word: "The agent waits on this", icon: "wait", tone: "text-(--ui-live)" },
  applied: { word: "You set. Applied", icon: "check", tone: "text-(--ui-good-ink)" },
  late: { word: "Too late for this turn", icon: "clock", tone: "text-(--ui-ink-2)" },
  missed: { word: "Never landed", icon: "clock", tone: "text-(--ui-ink-2)" },
};

/** Who set a call: the popover's foot. */
function WhoLine({ state }: { state: Who }) {
  const s = STATE[state];
  return (
    <span
      key={state}
      className={cx("inline-flex items-center gap-1.5 text-[12px] ui-mark-swap", s.tone)}
    >
      {s.icon ? <Icon name={s.icon} size={12} /> : <Ring />}
      {s.word}
    </span>
  );
}

/** Words for a screen reader: the line style is not the only sign of who set it. */
const aria = (q: string, v: string, s: Who) => `${q}: ${v}. ${STATE[s].word}. Open for options.`;

/** Closes the word's popover: a pick or a fill is the last act in it. */
const Close = createContext<() => void>(() => {});

type MarkKind = "guess" | "set" | "blank";

/**
 * A call as a word in the sentence. With a body, a click opens it under the word (a sheet on a
 * phone, where its chips are 44 px; the word itself stays text height). A new value swaps in from
 * a blur; a pending one shimmers until the agent takes it.
 */
function Mark({
  kind,
  text,
  label,
  peek,
  wait,
  pending,
  align = "start",
  children,
}: {
  kind: MarkKind;
  text: string;
  label: string;
  /** The call's id: where the dock's pointer and the films find it. */
  peek?: string | undefined;
  /** An open blank in a live turn: it breathes. */
  wait?: boolean | undefined;
  pending?: boolean | undefined;
  /** "end" for a word at a row's right edge (a draft row): the popover grows left. */
  align?: "start" | "end" | undefined;
  children?: ReactNode;
}) {
  const [open, setOpen] = useState(false);
  const cls = cx("ui-mark", `ui-mark-${kind}`, wait && "ui-mark-wait");
  const word = (
    <span key={text} className={cx("ui-mark-swap", pending && "ui-shimmer")}>
      {text}
    </span>
  );
  // no body: the sentence round it says it all
  if (!children)
    return (
      <span className={cls} data-peek={peek}>
        {word}
      </span>
    );
  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger
        nativeButton={false}
        // biome-ignore lint/a11y/useSemanticElements: a <button> is inline-block and cannot wrap with its sentence
        render={<span role="button" tabIndex={0} />}
        aria-label={label}
        data-peek={peek}
        className={cls}
      >
        {word}
      </PopoverTrigger>
      <PopoverContent
        align={align}
        side="bottom"
        sideOffset={6}
        // on the value in force, so a keyboard lands where it reads; a field takes its own autoFocus
        initialFocus={() =>
          document.querySelector<HTMLElement>(
            `[data-peek-pop="${CSS.escape(peek ?? "")}"] [aria-pressed="true"]:enabled`,
          ) ?? true
        }
        data-peek-pop={peek}
        aria-label={label}
        // tiles need the room: three button faces in 20rem wrap their words
        className="w-auto max-w-[min(28rem,calc(100vw-1.5rem))] min-w-60 gap-0 bg-(--ui-paper) p-3.5 text-(--ui-ink)"
      >
        <Close.Provider value={() => setOpen(false)}>
          <div className="grid gap-2.5 [animation:ui-enter_var(--ui-motion-enter)_var(--ui-ease)_both]">
            {children}
          </div>
        </Close.Provider>
      </PopoverContent>
    </Popover>
  );
}

/** A choice's word: the agent's pick dotted, yours solid; its options in the popover. */
function ChoiceMark({
  d,
  live,
  onSet,
}: {
  d: PeekChoiceData;
  live: boolean;
  /** Before Enter: the draft's own setter, not the turn's switch; its popover grows left. */
  onSet?: ((v: PeekValue) => void) | undefined;
}) {
  const turnSet = useSet(d, live);
  const set = onSet ?? turnSet;
  const wait = blocks(d);
  const kind = wait ? "blank" : d.state === "picked" ? "guess" : "set";
  const label = aria(d.question, wordOf(d), wait ? "waits" : d.state);
  // its card follows the sentence
  if (d.card)
    return (
      <span key={wordOf(d)} className="ui-mark-swap font-medium">
        {wordOf(d)}
      </span>
    );
  return (
    <Mark
      kind={kind}
      text={wordOf(d)}
      label={label}
      peek={d.id}
      pending={d.state === "pending"}
      wait={wait && !!set}
      align={onSet ? "end" : "start"}
    >
      {/* a call that waits answers in the box (D3) */}
      {wait && live ? null : <ValueBody d={d} onSet={set} />}
    </Mark>
  );
}

/** The page's switch for a call, or null when it is read-only (turn over, too late). */
function useSet(d: PeekChoiceData, live: boolean) {
  const { onSwitch } = useContext(Handlers);
  const over = d.state === "late" || d.state === "missed";
  return live && !over && onSwitch ? (v: PeekValue) => onSwitch(d.id, v) : null;
}

/** D2: the call as a card in the turn; the one that waits gets the live ring. */
function ValueCard({ d, live }: { d: PeekChoiceData; live: boolean }) {
  const set = useSet(d, live);
  return (
    // a group, not a landmark: a turn can hold many cards
    // biome-ignore lint/a11y/useSemanticElements: a card of prose and a part, not a form; a fieldset adds form styles
    <div
      role="group"
      aria-label={d.question}
      data-peek={d.id}
      className={cx(
        "ui-arrive mt-2 rounded-(--ui-radius-panel) bg-(--ui-paper) p-3.5 transition-shadow duration-(--ui-motion-state)",
        blocks(d) && set
          ? "shadow-[inset_0_0_0_1px_var(--ui-live)]"
          : "shadow-[inset_0_0_0_1px_var(--ui-hair)]",
      )}
    >
      <ValueBody d={d} onSet={set} />
    </div>
  );
}

/** Parts whose value shows large in the head: a number or a count reads before its control. */
const BIG = new Set<PeekControl>(["range", "stepper", "any", "days", "dates"]);
/** Parts you adjust, then apply (Enter); the rest apply on the click. */
const APPLY = new Set<PeekControl>(["range", "stepper", "any", "dates"]);

/**
 * A call's body, wherever it opens (under the word, a card in the turn, the box): the question,
 * the value large where it is a number, the part that fits the value, the agent's reason, who set
 * it. Read-only (`onSet` null): the same part, disabled.
 */
function ValueBody({
  d,
  onSet,
  ask,
}: {
  d: PeekChoiceData;
  onSet: ((v: PeekValue) => void) | null;
  /** In the box: the question leads, in ink. */
  ask?: boolean;
}) {
  const close = useContext(Close);
  const control = controlFor(d);
  const [draft, setDraft] = useState<PeekValue>(d.value);
  const apply = APPLY.has(control);
  const open = d.state === "open";
  const changed = open || !same(draft, d.value);
  const commit = (v: PeekValue) => {
    close();
    onSet?.(v);
  };
  const change = (v: PeekValue) => {
    setDraft(v);
    if (!apply && (open || !same(v, d.value))) commit(v);
  };
  return (
    // biome-ignore lint/a11y/noStaticElementInteractions: Enter applies from any part inside
    <div
      className={cx(
        "grid gap-2.5",
        control === "range" && "min-w-64",
        control === "dates" && "min-w-80",
        control === "tiles" && "min-w-[min(26rem,calc(100vw-3rem))]",
      )}
      onKeyDown={(e) => {
        if (e.key !== "Enter" || !(apply || open) || !changed || !onSet) return;
        e.preventDefault();
        commit(draft);
      }}
    >
      <div className="flex items-baseline justify-between gap-4">
        <p className={ask ? "m-0 text-[14px]/[1.45] font-medium text-(--ui-ink)" : NOTE}>
          {d.question}
        </p>
        {BIG.has(control) ? (
          <span className="text-[20px]/none font-semibold tracking-[-0.01em] text-(--ui-ink) tabular-nums whitespace-nowrap">
            {control === "any"
              ? `${(draft as readonly string[]).length} of ${d.options.length}`
              : wordOf({ ...d, value: draft })}
          </span>
        ) : null}
      </div>
      {/* one cell, so the why's room closes with it and no gap jumps */}
      <div className="grid">
        <Part control={control} d={d} value={draft} onChange={change} disabled={!onSet} />
        <Grow show={Boolean(d.why) && (d.state === "picked" || d.state === "open")} id="why">
          <p className="m-0 pt-1.5 text-[12.5px]/[1.45] text-(--ui-ink-2)">{d.why}</p>
        </Grow>
      </div>
      <div className="flex min-h-7 items-center justify-between gap-3">
        <WhoLine state={blocks(d) ? "waits" : d.state} />
        {/* only once there is something to apply: a disabled slab reads as mud */}
        {onSet && (apply || open) && changed ? (
          <Button size="dense" tone="primary" className="ui-enter" onClick={() => commit(draft)}>
            {open ? "Use this" : "Apply"} <kbd className="font-sans text-[11px] opacity-70">↵</kbd>
          </Button>
        ) : null}
      </div>
    </div>
  );
}

/** A blank's word: grey words while open, your words once filled; the field in the popover. */
function BlankMark({ d, live }: { d: PeekBlankData; live: boolean }) {
  const { onFill } = useContext(Handlers);
  const filled = d.value !== undefined;
  const can = live && !!onFill;
  if (filled)
    return (
      <Mark
        kind="set"
        text={d.value ?? ""}
        label={aria(d.question, d.value ?? "", "set")}
        peek={d.id}
      >
        {/* live: the field again, your words in it, to change them */}
        <BlankPop d={d} onFill={can ? (t) => onFill?.(d.id, t) : null} />
      </Mark>
    );
  const slot = d.slot ?? d.question.toLowerCase();
  return (
    <Mark
      kind="blank"
      text={slot}
      label={`${d.question}: open. ${can ? "Fill it in." : "Left blank."}`}
      peek={d.id}
      wait={can}
    >
      <BlankPop d={d} onFill={can ? (t) => onFill?.(d.id, t) : null} />
    </Mark>
  );
}

function BlankPop({ d, onFill }: { d: PeekBlankData; onFill: ((t: string) => void) | null }) {
  const close = useContext(Close);
  const filled = d.value !== undefined;
  const [text, setText] = useState(d.value ?? "");
  return (
    <>
      <p className={NOTE}>{d.question}</p>
      {onFill ? (
        <input
          // edit-ok: one blank, sent to the live turn on Enter
          // biome-ignore lint/a11y/noAutofocus: the popover opened for this field
          autoFocus
          aria-label={d.question}
          placeholder={d.hint ?? "Type when you know"}
          value={text}
          onChange={(e) => setText(e.target.value)}
          onKeyDown={(e) => {
            if (e.key !== "Enter" || !text.trim()) return;
            e.preventDefault();
            close();
            onFill(text.trim());
          }}
          className="h-8 w-full pointer-coarse:h-11 pointer-coarse:text-base rounded-(--ui-radius) border-0 bg-(--ui-paper) px-2.5 text-[13.5px] text-(--ui-ink) shadow-[inset_0_0_0_1px_var(--ui-edge)] outline-none placeholder:text-(--ui-ink-3) focus:shadow-[inset_0_0_0_1.5px_var(--ui-focus)]"
        />
      ) : filled ? (
        <p className="m-0 text-[13.5px] text-(--ui-ink)">{d.value}</p>
      ) : null}
      {d.note && !filled ? (
        <p className="m-0 text-[12.5px]/[1.45] text-(--ui-ink-2)">{d.note}</p>
      ) : null}
      <WhoLine state={filled ? "set" : "open"} />
    </>
  );
}

/**
 * A line under the sentence that comes and goes with its call's state: it opens on its height,
 * then its words clear from a blur, so nothing is cut mid-line (MO-29).
 */
function Grow({ show, id, children }: { show: boolean; id: string; children: ReactNode }) {
  const still = useStill();
  const room = still ? { duration: 0 } : { duration: MOTION.settle.ms / 1000, ease: EASE };
  const ink = (delay: number) =>
    still ? { duration: 0 } : { duration: MOTION.enter.ms / 1000, ease: EASE, delay };
  return (
    <AnimatePresence initial={false}>
      {show ? (
        <motion.div
          key={id}
          initial={{ height: 0, opacity: 0, filter: "blur(4px)" }}
          animate={{
            height: "auto",
            opacity: 1,
            filter: "blur(0px)",
            transition: { height: room, opacity: ink(0.12), filter: ink(0.12) },
          }}
          exit={{
            height: 0,
            opacity: 0,
            filter: "blur(2px)",
            transition: {
              // content first, then the room shuts on SETTLE: an ease-out edge drops half its height in one frame
              height: still
                ? { duration: 0 }
                : { duration: MOTION.settle.ms / 1000, ease: SETTLE, delay: 0.1 },
              opacity: ink(0),
              filter: ink(0),
            },
          }}
          className="grid overflow-hidden"
        >
          <div className="pt-1">{children}</div>
        </motion.div>
      ) : null}
    </AnimatePresence>
  );
}

const Redo = ({ text }: { text: string }) => (
  <p className="m-0 flex items-start gap-1.5 text-[13px]/[1.45] text-(--ui-good-ink)">
    <Icon name="check" size={13} className="mt-0.5 flex-none" />
    {text}
  </p>
);

/** What a call's state adds under the sentence: the redo, or why a switch never landed. */
function After({ it }: { it: PeekPlanItem }) {
  const say = useContext(Say);
  if (it.kind === "blank")
    return (
      <Grow show={!!it.redo && it.value !== undefined} id={`${it.id}:redo`}>
        <Redo text={it.redo ?? ""} />
      </Grow>
    );
  const over = it.state === "late" || it.state === "missed";
  return (
    <>
      <Grow show={!!it.redo && it.state === "applied"} id={`${it.id}:redo`}>
        <Redo text={it.redo ?? ""} />
      </Grow>
      <Grow show={over} id={`${it.id}:over`}>
        <p className={cx(NOTE, "flex flex-wrap items-center gap-x-2 gap-y-1")}>
          {it.state === "late"
            ? "Too late: the work it touched already went out."
            : "The turn ended before the agent took your switch."}
          <Button
            size="dense"
            onClick={() => say(`${it.question}: use ${wordOf(it)}, and redo what it touched.`)}
          >
            Send as a follow-up
          </Button>
        </p>
      </Grow>
    </>
  );
}

const markOf = (it: PeekPlanItem, live: boolean) =>
  it.kind === "choice" ? <ChoiceMark d={it} live={live} /> : <BlankMark d={it} live={live} />;

/** One call on its own, at the step it was made: its sentence, then its state's line. */
function Call({ it }: { it: PeekPlanItem }) {
  const live = useContext(LiveTurn);
  const card = it.kind === "choice" && it.card;
  return (
    <div className="ui-arrive grid">
      {card ? (
        <ValueCard d={it} live={live} />
      ) : (
        <p className={SAY}>{words(sayOf(it.question, it.say), () => markOf(it, live))}</p>
      )}
      <After it={it} />
    </div>
  );
}

function PeekChoice({ data }: { data: unknown }) {
  return <Call it={{ kind: "choice", ...(data as PeekChoiceData) }} />;
}

function PeekBlank({ data }: { data: unknown }) {
  return <Call it={{ kind: "blank", ...(data as PeekBlankData) }} />;
}

/**
 * The agent's first step on work past a few steps: what it will build, as one sentence with
 * each call in place. An item the sentence does not name follows as its own short sentence.
 */
function PeekPlan({ data }: { data: unknown }) {
  const live = useContext(LiveTurn);
  const d = data as PeekPlanData;
  const byId = new Map(d.items.map((it) => [it.id, it]));
  const used = new Set<string>();
  const head = d.say
    ? words(d.say, (k) => {
        const it = byId.get(k);
        if (!it) return `{${k}}`;
        used.add(k);
        return markOf(it, live);
      })
    : d.goal;
  const rest = d.items.filter((it) => !used.has(it.id));
  return (
    // a group, not a landmark: a turn can hold many plans
    // biome-ignore lint/a11y/useSemanticElements: the agent's sentence, not a form
    <div role="group" aria-label="The plan" className="ui-arrive grid">
      <FitHeight>
        <p className={SAY}>
          {head}
          {rest.map((it) => (
            <Fragment key={it.id}>
              {" "}
              {words(sayOf(it.question, it.say), () => markOf(it, live))}
            </Fragment>
          ))}
        </p>
      </FitHeight>
      {d.items.map((it) =>
        it.kind === "choice" && it.card ? <ValueCard key={it.id} d={it} live={live} /> : null,
      )}
      {d.items.map((it) => (
        <After key={it.id} it={it} />
      ))}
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

/** AskUserQuestion in the log once answered: the question and your answer (open, it is in the dock). */
function PeekWait(props: { data: unknown }) {
  const c = props.data as ChoicesData;
  const q = c.questions[0];
  if (!q) return null;
  if (!simpleWait(c)) return <Choices {...(props as DataMessagePartProps<ChoicesData>)} />;
  const value = c.answers?.[q.question];
  if (value === undefined) return null;
  const options = q.options.map((o) => ({ label: o.label, hint: o.description }));
  return (
    <div className="ui-arrive grid">
      <p className={SAY}>
        {words(sayOf(q.question, undefined), () => (
          <Mark kind="set" text={value} label={aria(q.question, value, "set")} peek={c.id}>
            <p className={NOTE}>{q.question}</p>
            <Chips label={q.question} options={options} value={value} onPick={null} />
            <WhoLine state="set" />
          </Mark>
        ))}
      </p>
    </div>
  );
}

/** On your message: the picks it went with, each still a switch while the turn runs (Decision 5). */
function PeekAsked({ data }: { data: unknown }) {
  const live = useAuiState((s) => s.thread.isRunning);
  const d = data as PeekPlanData;
  return (
    // biome-ignore lint/a11y/useSemanticElements: your picks as words, not a form
    <div role="group" aria-label="Your picks" className="ui-arrive grid justify-items-end gap-1">
      {/* no dots: a wrap left one hanging at each line end; the gap parts the pairs */}
      <p className={cx(NOTE, "flex flex-wrap justify-end gap-x-4 gap-y-0.5 text-right")}>
        {d.items.map((it) => (
          <Fragment key={it.id}>
            <span>
              {it.question}{" "}
              <span className="text-(--ui-ink)">
                {/* a card's tiles open from its word here: one line under the bubble */}
                {markOf(it.kind === "choice" ? { ...it, card: false } : it, live)}
              </span>
            </span>
          </Fragment>
        ))}
      </p>
      {d.items.map((it) => (
        <After key={it.id} it={it} />
      ))}
    </div>
  );
}

/** Under your message: the name you picked before Enter. */
function PeekNamePick({ data }: { data: unknown }) {
  const n = data as PeekName;
  if (!n.picked) return null;
  return (
    <p className={cx(NOTE, "ui-arrive")}>
      You meant <Mark kind="set" text={n.picked} label={`You meant ${n.picked}, not ${n.typed}`} />,
      not “{n.typed}”.
    </p>
  );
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
  "peek.asked": PeekAsked,
  choices: PeekWait,
} as const;

/** What the live turn still needs from you: its simple open wait, and its empty blanks. */
function callsOf(m: AgentMessage | undefined) {
  const waits: ChoicesData[] = [];
  const blanks: PeekBlankData[] = [];
  const stops: PeekChoiceData[] = [];
  if (m?.role !== "assistant" || m.state !== "live") return { waits, blanks, stops };
  const add = (it: PeekPlanItem) => {
    if (it.kind === "blank" && it.value === undefined) blanks.push(it);
    if (it.kind === "choice" && blocks(it)) stops.push(it);
  };
  for (const p of m.parts) {
    if (p.type === "tool" && p.name === "AskUserQuestion") {
      const c = choicesOf(p);
      if (c.open && simpleWait(c)) waits.push(c);
    } else if (p.type === "view" && p.name === "peek.blank") {
      add({ kind: "blank", ...(p.data as PeekBlankData) });
    } else if (p.type === "view" && p.name === "peek.choice") {
      add({ kind: "choice", ...(p.data as PeekChoiceData) });
    } else if (p.type === "view" && p.name === "peek.plan") {
      for (const it of (p.data as PeekPlanData).items) add(it);
    }
  }
  return { waits, blanks, stops };
}

/** D3: a call that stops the agent, its part in the box. */
function StopRow({ d }: { d: PeekChoiceData }) {
  return (
    <div data-peek={d.id}>
      <ValueBody d={d} onSet={useSet(d, true)} ask />
    </div>
  );
}

/** The question the agent stopped on: its options in view, since nothing moves until you pick (AG-20). */
function WaitRow({ c }: { c: ChoicesData }) {
  const answer = useContext(Answer);
  const q = c.questions[0];
  if (!q) return null;
  return (
    <div data-peek={c.id} className="grid gap-2">
      <p className="m-0 text-[13.5px]/[1.45] text-(--ui-ink)">
        {q.question}{" "}
        <span className="text-[12px] text-(--ui-ink-3)">· The agent waits on this</span>
      </p>
      <Chips
        label={q.question}
        options={q.options.map((o) => ({ label: o.label, hint: o.description }))}
        value={c.answers?.[q.question]}
        onPick={c.open ? (v) => answer(c.id, true, { [q.question]: v }) : null}
      />
    </div>
  );
}

/** An open call's one home is in the log; this line points at it (AG-23). A call that waits leads. */
function Pointer({
  stops,
  blanks,
}: {
  stops: readonly PeekChoiceData[];
  blanks: readonly PeekBlankData[];
}) {
  const go = (id: string) => {
    const el = document.querySelector<HTMLElement>(`[data-peek="${CSS.escape(id)}"]`);
    if (!el) return;
    el.scrollIntoView({ block: "center", behavior: "smooth" });
    // a word opens; a card is already open
    if (el.role === "button") window.setTimeout(() => el.click(), 280);
  };
  const to = [
    ...stops.map((d) => ({ id: d.id, text: d.question.replace(/\?$/, "").toLowerCase() })),
    ...blanks.map((d) => ({ id: d.id, text: d.slot ?? d.question.toLowerCase() })),
  ];
  return (
    <p className={NOTE}>
      {stops.length ? (
        <span className="text-(--ui-live)">
          <Icon name="wait" size={13} className="mr-1.5 inline-block align-[-2px]" />
          I’m waiting on you:
        </span>
      ) : (
        "Fill in the blank and I’ll go on:"
      )}{" "}
      {to.map((x, i) => (
        <Fragment key={x.id}>
          {/* biome-ignore lint/a11y/useSemanticElements: a <button> is inline-block and cannot wrap with its sentence */}
          <span
            role="button"
            tabIndex={0}
            onClick={() => go(x.id)}
            onKeyDown={(e) => {
              if (e.key !== "Enter" && e.key !== " ") return;
              e.preventDefault();
              go(x.id);
            }}
            className="ui-mark ui-mark-blank"
          >
            {x.text}
          </span>
          {i < to.length - 1 ? ", " : null}
        </Fragment>
      ))}
    </p>
  );
}

/** Before Enter: how the agent reads the words in the box, as Feedforward's line (D2, open). */
function ReadingRow({ text }: { text: string }) {
  return (
    <p className={cx(NOTE, "flex items-start gap-1.5")}>
      <Icon name="eye" size={13} className="mt-0.5 flex-none" />
      <span key={text} className="min-w-0 wrap-anywhere ui-mark-swap">
        Reads as <span className="text-(--ui-ink)">{text}</span>
      </span>
    </p>
  );
}

/** Parts short enough to sit open on a draft row; the rest open from their word. */
const INLINE = new Set<PeekControl>(["chips", "stepper", "switch"]);

/** Before Enter: each call the agent read from your words, its part in reach; new ones grow in. */
function DraftRows({
  plan,
  pending,
  onSet,
}: {
  plan: PeekPlanData;
  /** ids still read: a skeleton holds the row's place until its value resolves */
  pending?: readonly string[] | undefined;
  onSet: ((id: string, value: PeekValue) => void) | null;
}) {
  const still = useStill();
  const t = still ? { duration: 0 } : { duration: MOTION.settle.ms / 1000, ease: EASE };
  return (
    <div className="grid">
      <AnimatePresence initial={false}>
        {plan.items.map((it) =>
          it.kind === "choice" ? (
            <motion.div
              key={it.id}
              initial={{ height: 0, opacity: 0, filter: "blur(4px)" }}
              animate={{ height: "auto", opacity: 1, filter: "blur(0px)" }}
              transition={t}
              className="overflow-clip [overflow-clip-margin:6px]"
            >
              <FitHeight>
                <Swap as="div" id={pending?.includes(it.id) ? "wait" : "ready"} className="w-full">
                  {pending?.includes(it.id) ? (
                    <DraftSkeleton d={it} />
                  ) : (
                    <DraftRow d={it} onSet={onSet ? (v) => onSet(it.id, v) : null} />
                  )}
                </Swap>
              </FitHeight>
            </motion.div>
          ) : null,
        )}
      </AnimatePresence>
    </div>
  );
}

const BONE = "ui-skeleton relative block h-2.5 overflow-hidden rounded-full bg-(--ui-fill)";

/** A row still read: bars the length of its words, tiles the shape of its wireframes. */
function DraftSkeleton({ d }: { d: PeekChoiceData }) {
  const q = <span className={BONE} style={{ width: `min(${d.question.length * 0.8}ch, 60%)` }} />;
  if (controlFor(d) === "tiles")
    return (
      <div role="status" aria-label="Reading" className="@container grid gap-2 pt-1 pb-2">
        {q}
        <div
          className={cx(
            "grid gap-2.5",
            d.options.length === 4 ? "grid-cols-2 @md:grid-cols-4" : "grid-cols-3",
          )}
        >
          {d.options.map((o) => (
            <span key={o.label} className="grid gap-1.5">
              <span className="ui-skeleton relative aspect-[3/2] overflow-hidden rounded-(--ui-radius) bg-(--ui-fill)" />
              <span className={cx(BONE, "w-1/2")} />
            </span>
          ))}
        </div>
      </div>
    );
  return (
    <div
      role="status"
      aria-label="Reading"
      className="flex min-h-10 items-center justify-between gap-x-4 py-0.5"
    >
      {q}
      <span className={BONE} style={{ width: `${Math.max(wordOf(d).length, 4) * 0.8}ch` }} />
    </div>
  );
}

function DraftRow({ d, onSet }: { d: PeekChoiceData; onSet: ((v: PeekValue) => void) | null }) {
  const control = controlFor(d);
  const q = <span className="text-[13px]/[1.4] text-(--ui-ink-2)">{d.question}</span>;
  const part = (
    <Part control={control} d={d} value={d.value} onChange={(v) => onSet?.(v)} disabled={!onSet} />
  );
  if (control === "tiles")
    return (
      <div data-peek={d.id} className="grid gap-2 pt-1 pb-2">
        {q}
        {part}
      </div>
    );
  const inline = INLINE.has(control);
  return (
    <div
      data-peek={inline ? d.id : undefined}
      className="flex min-h-10 flex-wrap items-center justify-between gap-x-4 gap-y-1 py-0.5"
    >
      {q}
      {inline ? (
        part
      ) : (
        <span className="text-[13.5px] text-(--ui-ink)">
          <ChoiceMark d={d} live onSet={onSet ?? undefined} />
        </span>
      )}
    </div>
  );
}

/** Before Enter: a name the code lacks, and the close real names, one click each. */
function NameRow({ n, onPick }: { n: PeekName; onPick?: ((name: string) => void) | undefined }) {
  return (
    <p className="m-0 text-[13px]/[1.6] text-(--ui-ink-2)">
      No “{n.typed}” in the code. Did you mean{" "}
      {n.near.map((x, i) => (
        <Fragment key={x.name}>
          {i ? (i === n.near.length - 1 ? " or " : ", ") : null}
          <button
            type="button"
            disabled={!onPick}
            onClick={() => onPick?.(x.name)}
            {...tipProps(x.where)}
            className="ui-mark ui-mark-guess border-0 bg-transparent p-0 font-[inherit] text-[length:inherit] text-(--ui-ink)"
          >
            {x.name}
          </button>
        </Fragment>
      ))}
      ?
    </p>
  );
}

/**
 * Over the box: what needs you now. Before Enter, the reading and a missing name; while a turn
 * runs, the question it waits on and a pointer to its open blanks. An answered question leaves
 * here and its sentence arrives in the log. It closes when nothing is left or the turn ends.
 */
type DockProps = {
  /** Out of a thread only (a story); in `AgentThread`'s `above`, the dock reads the thread. */
  messages?: readonly AgentMessage[] | undefined;
  reading?: string | undefined;
  /** Before Enter: the calls read from your words, each with its part open (Decision 5). */
  draft?: PeekPlanData | undefined;
  /** Draft ids the agent still reads: skeleton rows. */
  pending?: readonly string[] | undefined;
  onDraft?: ((id: string, value: PeekValue) => void) | undefined;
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

// the thread's store, not the host's prop: an answered wait leaves the dock in the commit its log line mounts in
function ThreadDock(p: DockProps) {
  return <DockRows {...p} last={useLastMessage()} stacked />;
}

function DockRows({
  last,
  reading,
  draft,
  pending,
  onDraft,
  name,
  onPickName,
  stacked,
}: DockProps & {
  last: AgentMessage | undefined;
  /** In a thread: the top of the composer's box (AG-10), on its paper, a hair under it. */
  stacked?: boolean;
}) {
  const still = useStill();
  const calls = callsOf(last);
  const { waits, blanks } = calls;
  // a call that waits is its own row; a card already shows its part, so the pointer names it
  const stops = calls.stops.filter((d) => !d.card);
  const pointTo = calls.stops.filter((d) => d.card);
  const rows: { key: string; node: ReactNode }[] = [];
  if (reading) rows.push({ key: "reading", node: <ReadingRow text={reading} /> });
  if (draft?.items.length)
    rows.push({
      key: "draft",
      node: <DraftRows plan={draft} pending={pending} onSet={onDraft ?? null} />,
    });
  if (name && name.picked === undefined)
    rows.push({
      key: `name-${name.typed}`,
      node: <NameRow n={name} onPick={onPickName ? (x) => onPickName(name.typed, x) : undefined} />,
    });
  for (const c of waits) rows.push({ key: c.id, node: <WaitRow c={c} /> });
  for (const d of stops) rows.push({ key: d.id, node: <StopRow d={d} /> });
  if (blanks.length || pointTo.length)
    rows.push({ key: "blanks", node: <Pointer stops={pointTo} blanks={blanks} /> });
  const title =
    waits.length || blanks.length || calls.stops.length ? "Needs you" : "Before you send";
  return (
    <AnimatePresence initial={false}>
      {rows.length ? (
        <motion.section
          key="dock"
          aria-label={title}
          data-dock
          initial={{ height: 0, opacity: 0, marginBottom: 0 }}
          animate={{ height: "auto", opacity: 1, marginBottom: stacked ? 0 : 8 }}
          exit={{
            height: 0,
            opacity: 0,
            marginBottom: 0,
            transition: still
              ? { duration: 0 }
              : { duration: MOTION.settle.ms / 1000, ease: SETTLE },
          }}
          transition={still ? { duration: 0 } : { duration: MOTION.settle.ms / 1000, ease: EASE }}
          className="overflow-hidden"
        >
          <div
            className={cx(
              "grid",
              stacked
                ? "rounded-t-[14px] shadow-[inset_0_-1px_0_var(--ui-hair)]"
                : // no raise: the height clip cuts it
                  "rounded-(--ui-radius-panel) bg-(--ui-paper) shadow-[inset_0_0_0_1px_var(--ui-hair)]",
            )}
          >
            <div className="ui-scroll-fade-y max-h-[min(60dvh,460px)] overflow-y-auto overscroll-contain">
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

/** A dock row, in and out on its height, its words from a blur; a hairline between rows. */
function Slide({ children, still }: { children: ReactNode; still: boolean }) {
  return (
    <motion.div
      initial={{ height: 0, opacity: 0, filter: "blur(4px)" }}
      animate={{ height: "auto", opacity: 1, filter: "blur(0px)" }}
      exit={{
        height: 0,
        opacity: 0,
        filter: "blur(2px)",
        // words first, then the room shuts (see Grow)
        transition: still
          ? { duration: 0 }
          : {
              opacity: { duration: MOTION.exit.ms / 1000, ease: EASE },
              filter: { duration: MOTION.exit.ms / 1000, ease: EASE },
              height: { duration: MOTION.settle.ms / 1000, ease: SETTLE, delay: 0.08 },
            },
      }}
      transition={still ? { duration: 0 } : { duration: MOTION.settle.ms / 1000, ease: EASE }}
      className="overflow-hidden [&+&]:border-t [&+&]:border-(--ui-hair)"
    >
      <div className="px-3 py-2.5">{children}</div>
    </motion.div>
  );
}
