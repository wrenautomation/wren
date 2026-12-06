/**
 * A column at the window's right that outlives the page (AppShell `aside`): the agent's chat
 * (designs/2026-11-04-multi-user-runtime.md, Decision 6). Its left edge drags its width; dragged
 * past the fold it closes. On a phone it is the bottom sheet's shape (phone.tsx), full height.
 */
import { cubicBezier, type MotionStyle, motion, useReducedMotion } from "motion/react";
import {
  createContext,
  type ReactNode,
  useContext,
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
} from "react";
import { cx } from "./format.js";
import { Resizer } from "./frame.js";
import { tipProps } from "./hint.js";
import { Icon, type IconName } from "./icons.js";
import { useNarrow } from "./list-bar.js";
import { EASE, LEAVE, MOTION } from "./motion.js";

export const PANEL = { min: 340, max: 760, fold: 280, width: 440 } as const;

/** The shell's `aside` under pills: its own card on the wallpaper, beside the page's (redesign D3). */
export const PanelDock = createContext(false);

export function SidePanel({
  open,
  label,
  width,
  onWidth,
  onClose,
  title,
  actions,
  children,
}: {
  open: boolean;
  label: string;
  width: number;
  onWidth: (w: number) => void;
  onClose: () => void;
  /** The head's left: a name, or a picker. None: no head; the content draws its own with `PanelClose`. */
  title?: ReactNode;
  /** The head's right, before Close. */
  actions?: ReactNode;
  children: ReactNode;
}) {
  const host = useRef<HTMLElement>(null);
  const still = useReducedMotion() ?? false;
  const phone = useNarrow();
  const docked = useContext(PanelDock);
  // arrives on the ease, leaves quicker; closed it stays mounted, so the chat keeps its session.
  // Opened many times a day: short and near (redesign D3, "subtler animations")
  const move = open
    ? { duration: MOTION.panel.openMs / 1000, ease: EASE }
    : { duration: MOTION.panel.closeMs / 1000, ease: LEAVE };
  // reduced motion: a fade in place; the room jumps (after the fade, on close)
  const fade = { duration: MOTION.lessMs / 1000, ease: "linear" } as const;
  const room = still ? { duration: 0, delay: open ? 0 : fade.duration } : move;
  const shut = still ? { opacity: 0 } : phone ? { y: "100%" } : { opacity: 0, x: 8 };
  // shut and done moving: out of the tab order and the a11y tree (motion's transitionEnd never
  // set display:none here, so a closed chat stayed focusable at width 0)
  const [gone, setGone] = useState(!open);
  if (open && gone) setGone(false);
  return (
    <motion.div
      // its room: the page gives way as it opens and takes the room back as it shuts
      className={cx("flex min-h-0 flex-none overflow-hidden", !open && gone && "hidden")}
      initial={false}
      animate={{ width: open ? "auto" : 0 }}
      transition={room}
      onAnimationComplete={() => (open ? undefined : setGone(true))}
    >
      <motion.aside
        ref={host}
        aria-label={label}
        // phone sheet inside a page: lifts frame + main over the phone head and tabs (shell.tsx has-[[data-full]])
        data-full={phone && !gone ? "" : undefined}
        style={{ "--panel-w": `${width}px` } as MotionStyle}
        initial={false}
        animate={open ? { opacity: 1, x: 0, y: 0 } : shut}
        transition={still ? fade : move}
        // Esc closes; a part that takes Esc itself (a rename, a menu in a portal) stops it first
        onKeyDown={(e) => {
          if (e.key !== "Escape" || e.defaultPrevented || !open) return;
          if (!host.current?.contains(e.target as Node)) return;
          e.preventDefault();
          onClose();
        }}
        className={cx(
          // inset card, a faint rim: Claude's and ChatGPT's side panel
          "relative flex min-h-0 w-(--panel-w) flex-none flex-col bg-(--ui-paper)",
          // a key or a reset eases to its width; a drag follows the pointer (Resizer sets data-resizing)
          "transition-[width] duration-(--ui-motion-morph) ease-(--ui-expo) data-resizing:transition-none motion-reduce:transition-none",
          // main keeps >= 560px while the panel can give: 616 = 560 + main pad 48 + panel gap 8;
          // under that main narrows and its pages reflow (@container/main)
          "min-[901px]:w-[max(340px,min(var(--panel-w),calc(100cqw-616px)))]",
          docked
            ? // a card on the wallpaper as the page's: its gap, radius and glass (v116 .anton); the
              // corner door flies into its head while open (AgentCircle), so the composer has the corner
              "min-[901px]:mb-(--ui-frame) min-[901px]:ml-(--ui-frame) min-[901px]:rounded-(--ui-radius-sheet) min-[901px]:bg-(--ui-window) min-[901px]:shadow-[0_0_0_1px_var(--ui-hair),var(--ui-raise),var(--ui-lift)] min-[901px]:[backdrop-filter:var(--ui-window-blur)]"
            : "min-[901px]:my-2 min-[901px]:mr-2 min-[901px]:rounded-[12px] min-[901px]:border min-[901px]:border-[color-mix(in_srgb,var(--ui-ink)_8%,transparent)] min-[901px]:shadow-[0_1px_3px_rgb(0_0_0/.04)]",
          "max-[900px]:fixed max-[900px]:inset-x-0 max-[900px]:bottom-0 max-[900px]:z-40 max-[900px]:h-[calc(100dvh-env(safe-area-inset-top)-10px)] max-[900px]:w-full max-[900px]:rounded-t-(--ui-radius-sheet) max-[900px]:border-t max-[900px]:border-l-0 max-[900px]:shadow-(--ui-shadow)",
        )}
      >
        <Resizer
          side="left"
          label={label}
          width={width}
          shut={false}
          shutPx={0}
          range={PANEL}
          host={() => host.current}
          cssVar="--panel-w"
          style={{ left: -5 }}
          onDone={(n) => {
            if (!n.shut) return onWidth(n.width);
            // a drag shut it: the next open starts at its kept width, not the dragged one
            host.current?.style.setProperty("--panel-w", `${width}px`);
            onClose();
          }}
          onReset={() => onWidth(PANEL.width)}
        />
        {title ? (
          <header className="flex min-h-[54px] flex-none items-center gap-1.5 border-(--ui-hair) border-b pr-2 pl-4">
            <div className="flex min-w-0 flex-1 items-center gap-2">{title}</div>
            {actions}
            <PanelClose label={label} onClose={onClose} />
          </header>
        ) : null}
        <div className="flex min-h-0 flex-1 flex-col">{children}</div>
      </motion.aside>
    </motion.div>
  );
}

/** A panel head's icon button: New, Expand, Close. */
/** A head action's look; a part with its own trigger (a menu) takes it too. */
export const PANEL_ACT =
  "grid size-8 flex-none place-items-center rounded-(--ui-radius) text-(--ui-ink-2) no-underline transition-[background-color,color,scale] duration-(--ui-motion-state) active:scale-[.97] motion-reduce:transition-none hover:bg-(--ui-fill) hover:text-(--ui-ink) data-popup-open:bg-(--ui-wash) pointer-coarse:size-11";

export function PanelAct({
  icon,
  label,
  keys,
  onClick,
  href,
}: {
  icon: IconName;
  label: string;
  keys?: string;
  onClick?: () => void;
  href?: string;
}) {
  const cls = PANEL_ACT;
  const tip = tipProps(label, keys ? { keys } : {});
  return href ? (
    <a href={href} aria-label={label} onClick={onClick} {...tip} className={cls}>
      <Icon name={icon} size={15} />
    </a>
  ) : (
    <button type="button" aria-label={label} onClick={onClick} {...tip} className={cls}>
      <Icon name={icon} size={16} />
    </button>
  );
}

/** The panel's Close (⌘J). */
export function PanelClose({ label, onClose }: { label: string; onClose: () => void }) {
  return (
    <PanelAct icon="close" label={`Close ${label.toLowerCase()}`} keys="⌘J" onClick={onClose} />
  );
}

/** The panel's one door (AppShell `agent`): the shell puts it in each frame; compact is the icon. */
export interface PanelDoor {
  open: boolean;
  onToggle: () => void;
}

export function PanelButton({
  open,
  onToggle,
  compact = false,
  side,
}: PanelDoor & { compact?: boolean; side?: "right" }) {
  const tip = open ? "Close the agent" : "Ask the agent about this page";
  return (
    <button
      type="button"
      aria-pressed={open}
      aria-label={compact ? "Agent" : undefined}
      {...tipProps(tip, {
        keys: "⌘J",
        ...(side ? { side } : {}),
        ...(compact ? { as: "none" } : {}),
      })}
      className={cx(
        "inline-flex h-8 flex-none items-center gap-2 rounded-(--ui-radius) border-0 bg-transparent px-2.5 text-[13px] font-medium text-(--ui-ink-2) transition-[background-color,color,scale] duration-(--ui-motion-state) active:scale-[.97] motion-reduce:transition-none hover:bg-(--ui-hover) hover:text-(--ui-ink) aria-pressed:bg-(--ui-wash) aria-pressed:text-(--ui-ink) pointer-coarse:h-11",
        compact && "w-8 justify-center px-0 pointer-coarse:w-11",
      )}
      onClick={onToggle}
    >
      <Icon name="agent" size={20} className="[--icon-accent:var(--nav-icon-accent)]" />
      {compact ? null : "Agent"}
    </button>
  );
}

// standard ease, not the house enter ease: a ~700px move with EASE jumped 75% in 60ms, then crept
const flightEase = cubicBezier(0.4, 0, 0.2, 1);
/** The head's planet: its last box, read as the panel unmounts, so a close flies back from it. */
let lastSlot: Box | null = null;
/** The last input: a close by a pointer or by ⌘J lands focus on the door without the ring. */
let lastInput: "pointer" | "shortcut" | "key" = "pointer";
interface Box {
  x: number;
  y: number;
  s: number;
}
const boxOf = (el: Element | null | undefined): Box | null => {
  if (!el) return null;
  const b = el.getBoundingClientRect();
  return b.width ? { x: b.left, y: b.top, s: b.width } : null;
};
const slotBox = () => boxOf(document.querySelector("[data-agent-slot]"));

/** Focus the agent's composer, now or when it mounts (a chat still loading); the cleanup stops waiting. */
const focusComposer = () => {
  const find = () =>
    document
      .querySelector("[data-agent-slot]")
      ?.closest("aside")
      ?.querySelector<HTMLTextAreaElement>('textarea[aria-label="Message"]');
  const go = () => {
    const el = find();
    el?.focus({ preventScroll: true });
    return !!el;
  };
  if (go()) return undefined;
  // a person who moved on (clicked elsewhere) keeps their focus
  const watch = new MutationObserver(() => {
    const a = document.activeElement;
    if ((a && a !== document.body) || go()) watch.disconnect();
  });
  watch.observe(document.body, { childList: true, subtree: true });
  const quit = setTimeout(() => watch.disconnect(), 5000);
  return () => {
    watch.disconnect();
    clearTimeout(quit);
  };
};

/**
 * The planet in the agent panel's head (WA-1469): the title icon, not a button. The corner door
 * lands here while the chat is up; hidden on a phone, where the top bar holds the door.
 */
export function AgentTitleMark() {
  const ref = useRef<HTMLSpanElement>(null);
  useLayoutEffect(() => {
    const el = ref.current;
    // runs before React detaches the panel: the close flight starts from here
    return () => {
      lastSlot = boxOf(el) ?? lastSlot;
    };
  }, []);
  return (
    <span
      ref={ref}
      data-agent-slot=""
      aria-hidden
      className={cx(
        "grid size-6 flex-none place-items-center [--icon-accent:var(--nav-icon-accent)] [--mark-fill:var(--ui-paper)] max-[900px]:hidden",
        // the flying planet stands in for it mid-move
        "[:root[data-agent-flight]_&]:invisible",
      )}
    >
      <Icon name="agentOpen" size={24} />
    </span>
  );
}

/**
 * The door on a computer, every frame: the agent's planet alone at the lower right, no circle
 * (William 11-30). Open, it flies into the panel head as its title (`AgentTitleMark`, Notion AI's
 * docked panel) and turns the accent; the head's Close, Esc or ⌘J fly it back. One planet: a fixed
 * copy moves between the two boxes, read each frame, so a resize or a drag mid-move still lands.
 */
export function AgentCircle({ open, onToggle }: PanelDoor) {
  const door = useRef<HTMLButtonElement>(null);
  const ghost = useRef<HTMLSpanElement>(null);
  const still = useReducedMotion() ?? false;
  const [flying, setFlying] = useState(false);
  const at = useRef<Box | null>(null);
  const raf = useRef(0);
  const was = useRef(open);
  const [landed, setLanded] = useState(0);
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      lastInput = e.key.toLowerCase() === "j" && (e.metaKey || e.ctrlKey) ? "shortcut" : "key";
    };
    const onPointer = () => {
      lastInput = "pointer";
    };
    addEventListener("keydown", onKey, true);
    addEventListener("pointerdown", onPointer, true);
    return () => {
      removeEventListener("keydown", onKey, true);
      removeEventListener("pointerdown", onPointer, true);
      cancelAnimationFrame(raf.current);
    };
  }, []);
  // landed: open, the composer (it may still be loading); shut, the door
  // biome-ignore lint/correctness/useExhaustiveDependencies: on a landing only
  useEffect(() => {
    if (!landed) return;
    // the ring only after a keyboard walk (Esc, Enter on Close): Chrome would carry it over from
    // the composer even after a click or ⌘J (focusVisible: Chrome 135+; older show it)
    if (!open)
      return void door.current?.focus({
        preventScroll: true,
        focusVisible: lastInput === "key",
      } as FocusOptions);
    return focusComposer();
  }, [landed]);
  // biome-ignore lint/correctness/useExhaustiveDependencies: on a toggle only
  useLayoutEffect(() => {
    // a toggle only: not a load with the chat up, not StrictMode's second run
    if (was.current === open) return;
    was.current = open;
    const corner = () => {
      const b = boxOf(door.current);
      return b && { x: b.x + 3, y: b.y + 3, s: 46 };
    };
    const land = () => {
      at.current = null;
      document.documentElement.removeAttribute("data-agent-flight");
      // focus once the door or the head is shown again (the effect below)
      setLanded((n) => n + 1);
      setFlying(false);
    };
    cancelAnimationFrame(raf.current);
    const phone = matchMedia("(max-width: 900px)").matches;
    if (phone) return;
    // reduced motion: no move; the corner and the head cross-fade (their own 120 ms fades)
    if (still) {
      raf.current = requestAnimationFrame(land);
      return;
    }
    const to = open ? slotBox : corner;
    const from = at.current ?? (open ? corner() : (slotBox() ?? lastSlot)) ?? to();
    if (!from) return land();
    const start = performance.now();
    document.documentElement.setAttribute("data-agent-flight", "");
    setFlying(true);
    const step = (now: number) => {
      const t = Math.min(1, (now - start) / MOTION.flight.ms);
      const k = flightEase(t);
      const end = to() ?? from;
      const b = {
        x: from.x + (end.x - from.x) * k,
        y: from.y + (end.y - from.y) * k,
        s: from.s + (end.s - from.s) * k,
      };
      at.current = b;
      if (ghost.current)
        ghost.current.style.transform = `translate(${b.x}px, ${b.y}px) scale(${b.s / 46})`;
      if (t < 1) raf.current = requestAnimationFrame(step);
      else land();
    };
    step(start);
  }, [open]);
  const up = open || flying;
  return (
    <>
      <button
        ref={door}
        type="button"
        aria-label="Agent"
        aria-expanded={open}
        data-agent-circle=""
        {...tipProps("Ask the agent about this page", { keys: "⌘J", side: "left" })}
        className={cx(
          "fixed right-[18px] bottom-[18px] z-30 grid size-[52px] place-items-center rounded-full border-0 bg-transparent p-0 text-(--ui-ink) transition-[scale,translate] duration-(--ui-motion-state) ease-(--ui-ease) hover:-translate-y-px active:translate-y-0 active:scale-[.96] motion-reduce:transition-[opacity,visibility] motion-reduce:duration-[120ms] max-[900px]:hidden",
          // the ring only for keyboard focus
          "outline-none focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-(--ui-focus)",
          // the planet's body in paper over the page, lifted off it
          "[--icon-accent:var(--nav-icon-accent)] [--mark-fill:var(--ui-paper)] [filter:drop-shadow(0_2px_6px_rgb(0_0_0/.18))]",
          // up: it lives in the panel head; the composer has the corner
          up && "invisible opacity-0",
        )}
        onClick={onToggle}
      >
        <Icon name="agent" size={46} />
      </button>
      {flying ? (
        <span
          ref={(el) => {
            ghost.current = el;
            const b = at.current;
            if (el && b) el.style.transform = `translate(${b.x}px, ${b.y}px) scale(${b.s / 46})`;
          }}
          aria-hidden
          className="pointer-events-none fixed top-0 left-0 z-50 grid size-[46px] origin-top-left text-(--ui-ink) [--icon-accent:var(--nav-icon-accent)] [--mark-fill:var(--ui-paper)] [filter:drop-shadow(0_2px_6px_rgb(0_0_0/.18))] max-[900px]:hidden"
        >
          {/* the look it leaves, the look it lands as fading in over it (keyed: a reversal refades) */}
          <Icon name={open ? "agent" : "agentOpen"} size={46} className="col-start-1 row-start-1" />
          <Icon
            key={String(open)}
            name={open ? "agentOpen" : "agent"}
            size={46}
            className="col-start-1 row-start-1 animate-[ui-fade_var(--ui-motion-flight)_cubic-bezier(.4,0,.2,1)_both]"
          />
        </span>
      ) : null}
    </>
  );
}
