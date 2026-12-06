/**
 * Motion (motion.dev) in the artifact's values: one place for the curves, the timings and the
 * parts that grow and shrink. A part that changes size uses these, never its own numbers.
 * Source: designs/2026-10-20-design-language/design-language.src.html, `--spring`, `--ease`.
 */
import { AnimatePresence, type MotionProps, motion, useReducedMotion } from "motion/react";
import { type ReactNode, useEffect, useLayoutEffect, useRef, useState } from "react";
import { type BusySize, Ring } from "./busy.js";
import { cx } from "./format.js";
import { onTune, tuned } from "./tune.js";

/** `--ui-spring`: things you press or open. It overshoots a little. */
export const SPRING = [0.2, 0.9, 0.25, 1.12] as const;
/** `--ui-ease`: things that arrive. */
export const EASE = [0.16, 1, 0.3, 1] as const;
/** Things that leave: ease-out, quicker than they came (Vaul's drawer curve); ease-in reads as lag. */
export const LEAVE = [0.32, 0.72, 0, 1] as const;
/** A room that opens or shuts round content that is already in or out: in-out, so its edge never jumps a frame. */
export const SETTLE = [0.65, 0, 0.35, 1] as const;
/** `--ui-expo`: a move or size change that settles (Agentation, design-palette D6). */
const EXPO = [0.19, 1, 0.22, 1] as const;
/** `--ui-back`: a popup that lands with a short overshoot (Agentation). */
export const BACK = [0.34, 1.56, 0.64, 1] as const;
/** A size or place change: 0.3 s on the spring. */
export const MOVE = { duration: 0.3, ease: SPRING };
/** A fade: 0.2 s. */
export const FADE = { duration: 0.2, ease: "linear" } as const;

/**
 * The motion vocabulary (designs/2026-12-05-design-palette.md, D3): one set of numbers for every
 * part. The numbers live in `tune.json` as Granule knobs (vireo/designs/2026-12-06-studio.md);
 * `tune.css` holds the CSS half as `--ui-motion-*`. A live value from the Granule page updates
 * this object in place, so the next animation uses it. Blur stays small (FR-8).
 */
const m = (key: string) => tuned(`motion.${key}`);
export const MOTION = {
  /** pointer-down on anything pressable (MV-13) */
  press: {
    scale: m("press.scale"),
    cardScale: m("press.cardScale"),
    /** an icon alone: smaller, so it gives more */
    iconScale: m("press.iconScale"),
    ms: m("press.ms"),
  },
  /** content that arrives because of an act or new data; fade, then blur, then rise settle (D6) */
  enter: {
    y: m("enter.y"),
    blur: m("enter.blur"),
    ms: m("enter.ms"),
    blurMs: m("enter.blurMs"),
    riseMs: m("enter.riseMs"),
  },
  /** agent text landing in a thread: slow enough to see (turn peeks reference, 520 ms) */
  arrive: { y: m("arrive.y"), blur: m("arrive.blur"), ms: m("arrive.ms") },
  /** the same content leaving: quicker, a hair up (MO-7) */
  exit: { y: m("exit.y"), blur: m("exit.blur"), ms: m("exit.ms") },
  /** a value or label changing in place: blur hides the overlap (MV-17) */
  swap: {
    blur: m("swap.blur"),
    scale: m("swap.scale"),
    outMs: m("swap.outMs"),
    inMs: m("swap.inMs"),
  },
  /** a popover, toast or picked chip, from its trigger (MV-12, MV-14) */
  pop: {
    scale: m("pop.scale"),
    blur: m("pop.blur"),
    y: m("pop.y"),
    ms: m("pop.ms"),
    bounce: m("pop.bounce"),
  },
  /** hover text: the first waits, the next ones show at once while warm (MO-31, MV-10) */
  hint: {
    delayMs: m("hint.delayMs"),
    warmMs: m("hint.warmMs"),
    ms: m("hint.ms"),
    scale: m("hint.scale"),
    blur: m("hint.blur"),
  },
  /** a count that changes: the old one rolls out, the new one in from the other side (MO-3) */
  roll: { ms: m("roll.ms"), blur: m("roll.blur") },
  /** a commit landed: squeeze, overshoot, rest */
  confirm: { down: m("confirm.down"), up: m("confirm.up"), ms: m("confirm.ms") },
  /** the same thing changing size */
  morph: { ms: m("morph.ms") },
  /** a list's other items closing the gap */
  settle: { ms: m("settle.ms") },
  /** side panel and sheets: no blur on a big surface */
  panel: { openMs: m("panel.openMs"), closeMs: m("panel.closeMs") },
  /** the agent door flying between the corner and the panel head */
  flight: { ms: m("flight.ms") },
  /** a graph's pan, zoom and fit */
  camera: { ms: m("camera.ms") },
  /** hover, colour and fill changes (`--ui-motion-state`) */
  state: { ms: m("state.ms") },
  /** reduced motion keeps this fade so feedback stays (MO-27) */
  lessMs: m("lessMs"),
};

onTune((key, value) => {
  const path = key.split(".");
  if (path.shift() !== "motion") return;
  const last = path.pop();
  let at: Record<string, unknown> = MOTION;
  for (const p of path) at = at[p] as Record<string, unknown>;
  if (last && typeof at?.[last] === "number") at[last] = value;
});

const s = (ms: number) => ms / 1000;
const blur = (px: number) => `blur(${px}px)`;

/** Motion turned down: the device setting, or Layout's "Less" (`data-motion="less"`). */
export function useStill(): boolean {
  const device = useReducedMotion() ?? false;
  return (
    device ||
    (typeof document !== "undefined" && document.documentElement.dataset.motion === "less")
  );
}

type Presence = Required<Pick<MotionProps, "initial" | "animate" | "exit" | "transition">>;

/** Enter and exit as Motion props: blur, fade and a small rise. Still: a short fade only. */
export function appearProps(still: boolean): Presence {
  if (still)
    return {
      initial: { opacity: 0 },
      animate: { opacity: 1 },
      exit: { opacity: 0, transition: { duration: s(MOTION.lessMs) } },
      transition: { duration: s(MOTION.lessMs) },
    };
  return {
    initial: { opacity: 0, y: MOTION.enter.y, filter: blur(MOTION.enter.blur) },
    animate: { opacity: 1, y: 0, filter: blur(0) },
    exit: {
      opacity: 0,
      y: MOTION.exit.y,
      filter: blur(MOTION.exit.blur),
      transition: { duration: s(MOTION.exit.ms), ease: LEAVE },
    },
    transition: {
      opacity: { duration: s(MOTION.enter.ms), ease: EASE },
      filter: { duration: s(MOTION.enter.blurMs), ease: EASE },
      y: { duration: s(MOTION.enter.riseMs), ease: EXPO },
    },
  };
}

/**
 * Content that comes and goes because of an act or new data (a peek, an answer, a hint): it blurs
 * and fades in, and leaves quicker than it came. `show` false plays the exit. Interrupts turn back
 * from the live value (MO-29).
 */
export function Appear({
  show = true,
  children,
  className,
  as = "div",
}: {
  show?: boolean;
  children: ReactNode;
  className?: string;
  as?: "div" | "span" | "li" | "section";
}) {
  const still = useStill();
  const Tag = motion[as];
  return (
    <AnimatePresence initial={false}>
      {show ? (
        <Tag key="appear" className={className} {...appearProps(still)}>
          {children}
        </Tag>
      ) : null}
    </AnimatePresence>
  );
}

/**
 * A box whose height eases to its content's: text that rewraps (a word swapped for a shorter one)
 * moves what is below it, never jumps it. First paint is plain `auto`; only later changes ease.
 */
export function FitHeight({ children, className }: { children: ReactNode; className?: string }) {
  const still = useStill();
  const inner = useRef<HTMLDivElement>(null);
  const [h, setH] = useState<number | "auto">("auto");
  useLayoutEffect(() => {
    const el = inner.current;
    if (!el || typeof ResizeObserver === "undefined") return;
    const ro = new ResizeObserver(([e]) => e && setH(e.borderBoxSize[0]?.blockSize ?? "auto"));
    ro.observe(el);
    return () => ro.disconnect();
  }, []);
  return (
    <motion.div
      initial={false}
      animate={{ height: h }}
      transition={still ? { duration: 0 } : { duration: s(MOTION.settle.ms), ease: SETTLE }}
      // clip, with room for underlines and focus rings past the edge
      className="overflow-clip [overflow-clip-margin:6px]"
    >
      <div ref={inner} className={className}>
        {children}
      </div>
    </motion.div>
  );
}

/**
 * One slot whose content changes in place (a status word, a value, a pane): the old one blurs out
 * as the new one blurs in over it (`popLayout`), so the slot never shows a blank frame. Keyed by
 * `id`; the same id never animates. Still: a short cross-fade.
 */
export function Swap({
  id,
  children,
  className,
  as = "span",
}: {
  id: string | number;
  children: ReactNode;
  className?: string;
  as?: "div" | "span";
}) {
  const still = useStill();
  const Tag = motion[as];
  const fade = { duration: s(MOTION.lessMs) };
  return (
    <span className={cx("relative inline-grid", as === "div" && "grid", className)}>
      <AnimatePresence mode="popLayout" initial={false}>
        <Tag
          key={id}
          className="[grid-area:1/1]"
          initial={
            still
              ? { opacity: 0 }
              : { opacity: 0, scale: MOTION.swap.scale, filter: blur(MOTION.swap.blur) }
          }
          animate={still ? { opacity: 1 } : { opacity: 1, scale: 1, filter: blur(0) }}
          exit={
            still
              ? { opacity: 0, transition: fade }
              : {
                  opacity: 0,
                  filter: blur(MOTION.swap.blur),
                  transition: { duration: s(MOTION.swap.outMs), ease: LEAVE },
                }
          }
          transition={still ? fade : { duration: s(MOTION.swap.inMs), ease: EASE }}
        >
          {children}
        </Tag>
      </AnimatePresence>
    </span>
  );
}

/** A popover, toast or chip that pops from its trigger: scale from 0.93 with a light spring. */
export function popProps(still: boolean): Presence {
  if (still) return appearProps(true);
  return {
    initial: { opacity: 0, scale: MOTION.pop.scale, filter: blur(MOTION.pop.blur) },
    animate: { opacity: 1, scale: 1, filter: blur(0) },
    exit: {
      opacity: 0,
      scale: MOTION.pop.scale,
      filter: blur(MOTION.pop.blur),
      transition: { duration: s(MOTION.exit.ms), ease: LEAVE },
    },
    transition: {
      default: { type: "spring", visualDuration: s(MOTION.pop.ms), bounce: MOTION.pop.bounce },
      opacity: { duration: s(MOTION.pop.ms), ease: EASE },
      filter: { duration: s(MOTION.pop.ms), ease: EASE },
    },
  };
}

/**
 * The busy ring where it takes room (a chip, a tab): its place grows from nothing on the spring
 * while the ring fades in, and shrinks back when the work ends. A fast toggle turns back from
 * where it is. Reduced motion: the room comes and goes at once, and the ring only fades. In a
 * flex row with a gap, set `--ui-gap` to that gap so the gap grows with the room.
 */
export function RingSlot({ on, size }: { on: boolean; size?: BusySize }) {
  const still = useStill();
  const width = still ? { duration: 0 } : MOVE;
  return (
    <AnimatePresence initial={false}>
      {on ? (
        <motion.span
          key="ring"
          className="ui-ring-slot"
          aria-hidden="true"
          initial={{ width: 0, opacity: 0 }}
          animate={{ width: "auto", opacity: 1 }}
          exit={{ width: 0, opacity: 0 }}
          transition={{ width, opacity: FADE }}
        >
          <Ring {...(size ? { size } : {})} />
        </motion.span>
      ) : null}
    </AnimatePresence>
  );
}

/**
 * A list whose items leave and come back in place (an answer held for undo, a push): one going
 * fades and shrinks a hair, quicker than it came (MO-7); the rest close the gap by transform
 * (FLIP, `layout`), never by height (MO-26). An item back mid-exit turns around from where it is
 * (MO-29). The first items show at once. Reduced motion: fades only.
 */
export function Leaves<T>({
  items,
  keyOf,
  children,
  className,
  itemClassName,
}: {
  items: readonly T[];
  keyOf: (item: T) => string;
  children: (item: T) => ReactNode;
  className?: string;
  itemClassName?: string;
}) {
  const still = useStill();
  const shrink = (k: number) => (still ? {} : { scale: k });
  const soft = (px: number) => (still ? {} : { filter: blur(px) });
  return (
    // popLayout lifts a leaving item out of flow, so its parent holds it: `relative`; `isolate` keeps
    // the leaving one (z -1) under the items that close its gap, inside the list
    <ul className={cx("relative isolate m-0 list-none p-0", className)}>
      <AnimatePresence mode="popLayout" initial={false}>
        {items.map((item) => (
          <motion.li
            key={keyOf(item)}
            layout={still ? false : "position"}
            initial={{ opacity: 0, ...shrink(MOTION.swap.scale), ...soft(MOTION.enter.blur) }}
            animate={{ opacity: 1, ...shrink(1), ...soft(0) }}
            exit={{
              opacity: 0,
              zIndex: -1,
              ...shrink(0.98),
              ...soft(MOTION.exit.blur),
              transition: { duration: s(MOTION.exit.ms), ease: LEAVE, zIndex: { duration: 0 } },
            }}
            transition={{
              duration: s(MOTION.enter.ms),
              ease: EASE,
              layout: { duration: s(MOTION.settle.ms), ease: EASE },
            }}
            className={itemClassName}
          >
            {children(item)}
          </motion.li>
        ))}
      </AnimatePresence>
    </ul>
  );
}

/**
 * A count that changes rolls (MO-3): up, the old number leaves upward and the new one comes from
 * below; down, the other way. Blur hides the overlap. Never on the first draw. Board lanes, the
 * Decisions head. Still: a short cross-fade.
 */
export function RollingNumber({ n, className }: { n: number; className?: string | undefined }) {
  const still = useStill();
  // the last number on screen, set after commit (a render may run twice)
  const last = useRef(n);
  const dir = n >= last.current ? 1 : -1;
  useEffect(() => {
    last.current = n;
  }, [n]);
  const off = (sign: number) =>
    still ? {} : { y: `${110 * sign}%`, filter: blur(MOTION.roll.blur) };
  const time = { duration: s(still ? MOTION.lessMs : MOTION.roll.ms), ease: LEAVE };
  return (
    <b
      className={cx(
        "relative inline-grid overflow-clip tabular-nums [overflow-clip-margin:4px]",
        className,
      )}
    >
      <AnimatePresence mode="popLayout" initial={false} custom={dir}>
        <motion.span
          key={n}
          className="[grid-area:1/1]"
          custom={dir}
          variants={{
            from: (d: number) => ({ opacity: 0, ...off(d) }),
            rest: { opacity: 1, y: 0, filter: blur(0) },
            gone: (d: number) => ({ opacity: 0, ...off(-d) }),
          }}
          initial="from"
          animate="rest"
          exit="gone"
          transition={time}
        >
          {n}
        </motion.span>
      </AnimatePresence>
    </b>
  );
}
