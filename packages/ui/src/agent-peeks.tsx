/**
 * Turn peeks (virtuoso/designs/2026-12-03-turn-peeks.md, "Picks inside the sentence"): the
 * agent's calls inside a turn, as words in its own sentence. A guess has a dotted line, a value
 * you set a solid one, an open blank is grey words. A click opens the call: its question, its
 * options, its reason, who set it. Over the box (`PeekDock`) sits only what needs you now: the
 * one question the agent waits on, a pointer to an open blank, and, before Enter, the reading of
 * your words and a name the code lacks. A send, spend, delete or publish stays `ConfirmCard`.
 */
import type { DataMessagePartProps } from "@assistant-ui/react";
import { AnimatePresence, LayoutGroup, motion } from "motion/react";
import { createContext, Fragment, type ReactNode, useContext, useId, useState } from "react";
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
import { Popover, PopoverContent, PopoverTrigger } from "./components/ui/popover.js";
import { Button } from "./controls.js";
import { cx } from "./format.js";
import { tipProps } from "./hint.js";
import { Icon, type IconName } from "./icons.js";
import { EASE, MOVE, useStill } from "./motion.js";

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
  onSwitch?: ((id: string, value: string) => void) | undefined;
  onFill?: ((id: string, text: string) => void) | undefined;
}

const Handlers = createContext<PeekHandlers>({});

export function PeekProvider({ children, ...h }: PeekHandlers & { children: ReactNode }) {
  return <Handlers.Provider value={h}>{children}</Handlers.Provider>;
}

/** The agent's prose: the reply's body text, so a call reads as part of what it says. */
const SAY = "m-0 min-w-0 text-[14.5px]/[1.55] text-pretty wrap-anywhere text-(--ui-ink)";
/** A quiet line: under the sentence, in the dock, in a popover's head. */
const NOTE = "m-0 text-[13px]/[1.45] text-(--ui-ink-3)";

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

/** "open": a blank still unanswered; a choice is never open. */
type Who = PeekState | "open";

const STATE: Record<Who, { word: string; icon: IconName | null; tone: string }> = {
  picked: { word: "Picked for you", icon: "agent", tone: "text-(--ui-ink-3)" },
  set: { word: "You set", icon: "user", tone: "text-(--ui-ink-3)" },
  pending: { word: "Lands at its next step", icon: null, tone: "text-(--ui-ink-3)" }, // the ring keeps --ui-live
  open: {
    word: "Open: the agent goes on without it",
    icon: "blank",
    tone: "text-(--ui-ink-3)",
  },
  applied: { word: "You set. Applied", icon: "check", tone: "text-(--ui-good-ink)" },
  late: { word: "Too late for this turn", icon: "clock", tone: "text-(--ui-ink-3)" },
  missed: { word: "Never landed", icon: "clock", tone: "text-(--ui-ink-3)" },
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

/** DESIGN.md "A choice": control corners; off is paper on a hair ring, the pick ink on fill. */
const CHIP =
  "relative inline-flex min-h-7 max-w-full pointer-coarse:min-h-11 items-center rounded-(--ui-radius) px-2.5 py-0.5 text-left text-[12.5px] transition-[background-color,color,box-shadow,scale] duration-150 active:enabled:scale-[0.97]";
const CHIP_OFF =
  "bg-(--ui-paper) text-(--ui-ink-2) shadow-[inset_0_0_0_1px_var(--ui-hair)] enabled:hover:text-(--ui-ink) enabled:hover:shadow-[inset_0_0_0_1px_var(--ui-edge)]";
const CHIP_ON = "font-medium text-(--ui-ink)";

/** The pick's fill: one per chip row, it slides to the new option (MO-3). */
function PickFill() {
  const still = useStill();
  return (
    <motion.span
      layoutId="pick"
      aria-hidden
      transition={still ? { duration: 0 } : MOVE}
      className="absolute inset-0 rounded-(--ui-radius) bg-(--ui-fill) shadow-[inset_0_0_0_1px_var(--ui-edge)]"
    />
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
        align="start"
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
        className="w-auto max-w-80 min-w-60 gap-0 bg-(--ui-paper) p-3.5 text-(--ui-ink)"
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
function ChoiceMark({ d, live }: { d: PeekChoiceData; live: boolean }) {
  const { onSwitch } = useContext(Handlers);
  const over = d.state === "late" || d.state === "missed";
  const can = live && !over && !!onSwitch;
  return (
    <Mark
      kind={d.state === "picked" ? "guess" : "set"}
      text={d.value}
      label={aria(d.question, d.value, d.state)}
      peek={d.id}
      pending={d.state === "pending"}
    >
      <ChoicePop d={d} onPick={can ? (v) => onSwitch?.(d.id, v) : null} />
    </Mark>
  );
}

function ChoicePop({ d, onPick }: { d: PeekChoiceData; onPick: ((v: string) => void) | null }) {
  const close = useContext(Close);
  return (
    <>
      <p className={NOTE}>{d.question}</p>
      <Chips
        label={d.question}
        options={d.options}
        value={d.value}
        onPick={
          onPick
            ? (v) => {
                close();
                onPick(v);
              }
            : null
        }
      />
      {d.why && d.state === "picked" ? (
        <p className="m-0 text-[12.5px]/[1.45] text-(--ui-ink-2)">{d.why}</p>
      ) : null}
      <WhoLine state={d.state} />
    </>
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
  const room = still ? { duration: 0 } : { duration: 0.24, ease: EASE };
  const ink = (delay: number) => (still ? { duration: 0 } : { duration: 0.2, ease: EASE, delay });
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
              height: { ...room, delay: still ? 0 : 0.1 },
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
            onClick={() => say(`${it.question}: use ${it.value}, and redo what it touched.`)}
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
  return (
    <div className="ui-arrive grid">
      <p className={SAY}>{words(sayOf(it.question, it.say), () => markOf(it, live))}</p>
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
    <section aria-label="The plan" className="ui-arrive grid">
      <p className={SAY}>
        {head}
        {rest.map((it) => (
          <Fragment key={it.id}>
            {" "}
            {words(sayOf(it.question, it.say), () => markOf(it, live))}
          </Fragment>
        ))}
      </p>
      {d.items.map((it) => (
        <After key={it.id} it={it} />
      ))}
    </section>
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
  choices: PeekWait,
} as const;

/** What the live turn still needs from you: its simple open wait, and its empty blanks. */
function callsOf(m: AgentMessage | undefined) {
  const waits: ChoicesData[] = [];
  const blanks: PeekBlankData[] = [];
  if (m?.role !== "assistant" || m.state !== "live") return { waits, blanks };
  const blank = (d: PeekBlankData) => {
    if (d.value === undefined) blanks.push(d);
  };
  for (const p of m.parts) {
    if (p.type === "tool" && p.name === "AskUserQuestion") {
      const c = choicesOf(p);
      if (c.open && simpleWait(c)) waits.push(c);
    } else if (p.type === "view" && p.name === "peek.blank") {
      blank(p.data as PeekBlankData);
    } else if (p.type === "view" && p.name === "peek.plan") {
      for (const it of (p.data as PeekPlanData).items) if (it.kind === "blank") blank(it);
    }
  }
  return { waits, blanks };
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

/** An open blank's one home is its word in the log; this line points at it (AG-23). */
function BlankPointer({ blanks }: { blanks: readonly PeekBlankData[] }) {
  const go = (id: string) => {
    const el = document.querySelector<HTMLElement>(
      `[data-peek="${CSS.escape(id)}"][role="button"]`,
    );
    if (!el) return;
    el.scrollIntoView({ block: "center", behavior: "smooth" });
    window.setTimeout(() => el.click(), 280);
  };
  return (
    <p className={cx(NOTE, "text-(--ui-ink-2)")}>
      Fill in the blank and I’ll go on:{" "}
      {blanks.map((d, i) => (
        <Fragment key={d.id}>
          {i ? ", " : null}
          <button
            type="button"
            onClick={() => go(d.id)}
            className="ui-mark ui-mark-blank border-0 bg-transparent p-0 font-[inherit] text-[length:inherit]"
          >
            {d.slot ?? d.question.toLowerCase()}
          </button>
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
  name,
  onPickName,
  stacked,
}: DockProps & {
  last: AgentMessage | undefined;
  /** In a thread: the top of the composer's box (AG-10), its fill and corners, a hair under it. */
  stacked?: boolean;
}) {
  const still = useStill();
  const { waits, blanks } = callsOf(last);
  const rows: { key: string; node: ReactNode }[] = [];
  if (reading) rows.push({ key: "reading", node: <ReadingRow text={reading} /> });
  if (name && name.picked === undefined)
    rows.push({
      key: `name-${name.typed}`,
      node: <NameRow n={name} onPick={onPickName ? (x) => onPickName(name.typed, x) : undefined} />,
    });
  for (const c of waits) rows.push({ key: c.id, node: <WaitRow c={c} /> });
  if (blanks.length) rows.push({ key: "blanks", node: <BlankPointer blanks={blanks} /> });
  const title = waits.length || blanks.length ? "Needs you" : "Before you send";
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
                ? "rounded-t-(--ui-radius-panel) bg-(--ui-fill) shadow-[inset_0_-1px_0_var(--ui-hair)]"
                : // no raise: the height clip cuts it
                  "rounded-(--ui-radius-panel) bg-(--ui-paper) shadow-[inset_0_0_0_1px_var(--ui-hair)]",
            )}
          >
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

/** A dock row, in and out on its height, its words from a blur; a hairline between rows. */
function Slide({ children, still }: { children: ReactNode; still: boolean }) {
  return (
    <motion.div
      initial={{ height: 0, opacity: 0, filter: "blur(4px)" }}
      animate={{ height: "auto", opacity: 1, filter: "blur(0px)" }}
      exit={{ height: 0, opacity: 0, filter: "blur(2px)" }}
      transition={still ? { duration: 0 } : { duration: 0.24, ease: EASE }}
      className="overflow-hidden [&+&]:border-t [&+&]:border-(--ui-hair)"
    >
      <div className="px-3 py-2.5">{children}</div>
    </motion.div>
  );
}
