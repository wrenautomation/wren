/**
 * Turn peeks (virtuoso/designs/2026-12-03-turn-peeks.md): the agent's calls inside a turn. Every
 * open call sits in one panel over the box (`PeekDock`): a choice it made and goes on with, a
 * blank it leaves for you, the one question it waits on, and, before Enter, the reading of your
 * words and a name the code lacks. A read-only copy of each call stays in the log where it was
 * made (`PEEK_VIEWS`), in the same card. A send, spend, delete or publish stays `ConfirmCard`.
 */
import type { DataMessagePartProps } from "@assistant-ui/react";
import { AnimatePresence, motion, useReducedMotion } from "motion/react";
import { createContext, type ReactNode, useContext, useRef, useState } from "react";
import { Answer, Choices, Say } from "./agent-cards.js";
import { type AgentMessage, type ChoicesData, choicesOf } from "./agent-thread.js";
import { Ring } from "./busy.js";
import { Button } from "./controls.js";
import { cx } from "./format.js";
import { tipProps } from "./hint.js";
import { Icon, type IconName } from "./icons.js";
import { EASE } from "./motion.js";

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

const STATE: Record<PeekState, { word: string; icon: IconName | null; tone: string }> = {
  picked: { word: "Chosen for you", icon: "sparkle", tone: "text-(--ui-ink-3)" },
  set: { word: "You set", icon: "user", tone: "text-(--ui-ink-2)" },
  pending: { word: "Lands at its next step", icon: null, tone: "text-(--ui-live)" },
  applied: { word: "Applied", icon: "check", tone: "text-(--ui-good-ink)" },
  late: { word: "Too late for this turn", icon: "clock", tone: "text-(--ui-ink-3)" },
  missed: { word: "Never landed", icon: "clock", tone: "text-(--ui-ink-3)" },
};

function StateWord({ state }: { state: PeekState }) {
  const s = STATE[state];
  return (
    <span
      key={state}
      className={cx(
        "inline-flex flex-none items-center gap-1.5 text-[12px] font-medium [animation:ui-fade_.18s_both]",
        s.tone,
      )}
    >
      {s.icon ? <Icon name={s.icon} size={12} /> : <Ring />}
      {s.word}
    </span>
  );
}

const SHELL =
  "grid gap-2.5 rounded-[12px] bg-(--ui-paper) px-3.5 py-3 shadow-[inset_0_0_0_1px_var(--ui-hair),0_1px_2px_rgb(0_0_0/.04)]";

const CHIP =
  "inline-flex min-h-7 max-w-full items-center rounded-full px-2.5 py-1 text-left text-[12.5px] transition-[background-color,color,box-shadow] duration-150";

function Head({ text, children }: { text: string; children: ReactNode }) {
  return (
    <div className="flex flex-wrap items-baseline justify-between gap-x-3 gap-y-1">
      <span className="min-w-0 text-[13.5px] font-semibold wrap-anywhere text-(--ui-ink)">
        {text}
      </span>
      {children}
    </div>
  );
}

/** The options as chips; the one in force is filled. Read-only: the same chips, disabled. */
function Chips({
  label,
  options,
  value,
  yours,
  onPick,
}: {
  label: string;
  options: readonly PeekOption[];
  value: string | undefined;
  /** You chose it: ink fill. The agent chose it: accent tint. */
  yours: boolean;
  onPick: ((label: string) => void) | null;
}) {
  return (
    <fieldset
      disabled={!onPick}
      className="m-0 flex min-w-0 flex-wrap gap-1.5 border-0 p-0"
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
            className={cx(
              CHIP,
              on
                ? yours
                  ? "bg-(--ui-ink) font-medium text-(--ui-paper)"
                  : "bg-(--ui-accent-tint) font-medium text-(--ui-live) shadow-[inset_0_0_0_1px_color-mix(in_srgb,var(--ui-live)_35%,transparent)]"
                : "bg-(--ui-fill) text-(--ui-ink-2) enabled:hover:bg-(--ui-hover) enabled:hover:text-(--ui-ink)",
            )}
          >
            <span className="min-w-0 wrap-anywhere">{o.label}</span>
          </button>
        );
      })}
    </fieldset>
  );
}

const Redo = ({ text }: { text: string }) => (
  <span className="flex items-start gap-1.5 text-[12.5px]/[1.45] text-(--ui-good-ink) [animation:ui-fade_.2s_both]">
    <Icon name="check" size={12} className="mt-0.5 flex-none" />
    {text}
  </span>
);

/** A call the agent made and went on with. Live (the dock): another option switches it. */
function ChoiceBody({ d, live }: { d: PeekChoiceData; live: boolean }) {
  const { onSwitch } = useContext(Handlers);
  const say = useContext(Say);
  const over = d.state === "late" || d.state === "missed";
  return (
    <div data-peek={live ? d.id : undefined} className="grid min-w-0 gap-2">
      <Head text={d.question}>
        <StateWord state={d.state} />
      </Head>
      <Chips
        label={d.question}
        options={d.options}
        value={d.value}
        yours={d.state !== "picked"}
        onPick={live && !over && onSwitch ? (v) => onSwitch(d.id, v) : null}
      />
      {d.why && d.state === "picked" ? (
        <span className="text-[12.5px]/[1.45] text-(--ui-ink-3)">{d.why}</span>
      ) : null}
      {d.redo && d.state === "applied" ? <Redo text={d.redo} /> : null}
      {over ? (
        <span className="flex flex-wrap items-center gap-2 text-[12.5px] text-(--ui-ink-3)">
          {d.state === "late"
            ? "The work it touched already went out."
            : "The turn ended before the agent took it."}
          <Button
            tone="quiet"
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
      className="grid min-w-0 gap-2 outline-none"
    >
      <Head text={d.question}>
        {filled ? (
          <StateWord state="set" />
        ) : (
          <span className="inline-flex flex-none items-center gap-1.5 text-[12px] font-medium text-(--ui-ink-3)">
            <Icon name="minus" size={12} />
            Blank, the agent goes on
          </span>
        )}
      </Head>
      {filled ? (
        <span
          key="v"
          className="text-[13.5px] wrap-anywhere text-(--ui-ink) [animation:ui-fade_.18s_both]"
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
            card.current?.focus(); // focus stays on the card; the input unmounts
            onFill?.(d.id, text.trim());
          }}
          className="h-9 min-w-0 rounded-[10px] border-0 bg-(--ui-fill) px-3 text-[13.5px] text-(--ui-ink) outline-none placeholder:text-(--ui-ink-3) focus:shadow-[inset_0_0_0_1.5px_var(--ui-focus)]"
        />
      )}
      {d.note && !filled ? (
        <span className="text-[12.5px]/[1.45] text-(--ui-ink-3)">{d.note}</span>
      ) : null}
      {d.redo && filled ? <Redo text={d.redo} /> : null}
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
    <div data-peek={live ? c.id : undefined} className="grid min-w-0 gap-2">
      <Head text={q.question}>
        {value === undefined ? (
          <span className="inline-flex flex-none items-center gap-1.5 text-[12px] font-medium text-(--ui-live) [animation:ui-fade_.18s_both]">
            <Ring />
            Waits on you
          </span>
        ) : (
          <StateWord state="set" />
        )}
      </Head>
      <Chips
        label={q.question}
        options={q.options.map((o) => ({ label: o.label, hint: o.description }))}
        value={value}
        yours
        onPick={live && c.open ? (v) => answer(c.id, true, { [q.question]: v }) : null}
      />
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
                  ? "bg-(--ui-ink) text-(--ui-paper)"
                  : "bg-(--ui-paper) text-(--ui-ink) shadow-[inset_0_0_0_1px_var(--ui-hair)] enabled:hover:shadow-[inset_0_0_0_1px_var(--ui-ink-3)]",
              )}
            >
              <span className="font-medium">{x.name}</span>
              <span
                className={cx("min-w-0 wrap-anywhere", on ? "opacity-70" : "text-(--ui-ink-3)")}
              >
                {x.where}
              </span>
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

// Log copies: read-only, at the point each call was made, once it has a value.

function PeekChoice({ data }: { data: unknown }) {
  return (
    <div className={cx("ui-rise", SHELL)}>
      <ChoiceBody d={data as PeekChoiceData} live={false} />
    </div>
  );
}

function PeekBlank({ data }: { data: unknown }) {
  const d = data as PeekBlankData;
  if (d.value === undefined) return null;
  return (
    <div className={cx("ui-rise", SHELL)}>
      <BlankBody d={d} live={false} />
    </div>
  );
}

/** The agent's first step on work past a few steps: the goal, then each call once it has a value. */
function PeekPlan({ data }: { data: unknown }) {
  const d = data as PeekPlanData;
  return (
    <section aria-label="Before I start" className={cx("ui-rise", SHELL, "gap-3 py-3.5")}>
      <div className="grid gap-1">
        <span className="text-[12px] font-semibold text-(--ui-ink-3)">Before I start</span>
        <span className="text-[14px]/[1.45] text-(--ui-ink)">{d.goal}</span>
      </div>
      {d.items.map((it) =>
        it.kind === "blank" && it.value === undefined ? null : (
          <div
            key={it.id}
            className="border-t border-(--ui-hair) pt-3 [animation:ui-fade_.2s_both]"
          >
            {it.kind === "choice" ? (
              <ChoiceBody d={it} live={false} />
            ) : (
              <BlankBody d={it} live={false} />
            )}
          </div>
        ),
      )}
    </section>
  );
}

/** AskUserQuestion in the log: a simple one once answered (open, it is in the dock); else stock. */
function PeekWait(props: { data: unknown }) {
  const c = props.data as ChoicesData;
  if (!c.questions.length) return null;
  if (!simpleWait(c)) return <Choices {...(props as DataMessagePartProps<ChoicesData>)} />;
  if (!c.answers) return null;
  return (
    <div className={cx("ui-rise", SHELL)}>
      <WaitBody c={c} live={false} />
    </div>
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

type DockCall =
  | { kind: "choice"; d: PeekChoiceData }
  | { kind: "blank"; d: PeekBlankData }
  | { kind: "wait"; c: ChoicesData };

/** The live turn's calls: a simple open wait first (the agent is stopped on it), then in order. */
function callsOf(m: AgentMessage | undefined): DockCall[] {
  if (m?.role !== "assistant" || m.state !== "live") return [];
  const waits: DockCall[] = [];
  const rest: DockCall[] = [];
  for (const p of m.parts) {
    if (p.type === "tool" && p.name === "AskUserQuestion") {
      const c = choicesOf(p);
      if (c.open && simpleWait(c)) waits.push({ kind: "wait", c });
    } else if (p.type === "view" && p.name === "peek.choice") {
      rest.push({ kind: "choice", d: p.data as PeekChoiceData });
    } else if (p.type === "view" && p.name === "peek.blank") {
      rest.push({ kind: "blank", d: p.data as PeekBlankData });
    } else if (p.type === "view" && p.name === "peek.plan") {
      for (const it of (p.data as PeekPlanData).items)
        rest.push(it.kind === "choice" ? { kind: "choice", d: it } : { kind: "blank", d: it });
    }
  }
  return [...waits, ...rest];
}

/**
 * Over the box: every open call, live. Before Enter, the reading and a missing name; while a turn
 * runs, its wait, choices and blanks. It closes when the turn ends; the log keeps the copies.
 */
export function PeekDock({
  messages,
  reading,
  name,
  onPickName,
}: {
  messages: readonly AgentMessage[];
  reading?: string | undefined;
  name?: PeekName | undefined;
  onPickName?: ((typed: string, picked: string) => void) | undefined;
}) {
  const still = useReducedMotion() ?? false;
  const calls = callsOf(messages.at(-1));
  const rows: { key: string; node: ReactNode }[] = [];
  if (reading) rows.push({ key: "reading", node: <ReadingLine text={reading} /> });
  if (name)
    rows.push({
      key: `name-${name.typed}`,
      node: (
        <NameCard n={name} onPick={onPickName ? (x) => onPickName(name.typed, x) : undefined} />
      ),
    });
  for (const c of calls)
    rows.push(
      c.kind === "wait"
        ? { key: c.c.id, node: <WaitBody c={c.c} live /> }
        : c.kind === "choice"
          ? { key: c.d.id, node: <ChoiceBody d={c.d} live /> }
          : { key: c.d.id, node: <BlankBody d={c.d} live /> },
    );
  const title = calls.length ? "This turn's calls" : "Before you send";
  return (
    <AnimatePresence initial={false}>
      {rows.length ? (
        <motion.section
          key="dock"
          aria-label={title}
          initial={{ height: 0, opacity: 0, marginBottom: 0 }}
          animate={{ height: "auto", opacity: 1, marginBottom: 8 }}
          exit={{ height: 0, opacity: 0, marginBottom: 0 }}
          transition={still ? { duration: 0 } : { duration: 0.24, ease: EASE }}
          className="overflow-hidden"
        >
          <div className="grid rounded-[12px] bg-(--ui-paper) shadow-[inset_0_0_0_1px_var(--ui-hair),0_1px_2px_rgb(0_0_0/.04)]">
            <span
              key={title}
              className="flex items-center gap-1.5 px-3.5 pt-2.5 text-[12px] text-(--ui-ink-3) [animation:ui-fade_.18s_both]"
            >
              <Icon name="choices" size={12} />
              {title}
            </span>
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
      <div className="px-3.5 py-3">{children}</div>
    </motion.div>
  );
}
