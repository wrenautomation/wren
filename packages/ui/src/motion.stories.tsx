import type { Meta, StoryObj } from "@storybook/react-vite";
import { AnimatePresence, motion } from "motion/react";
import { type ReactNode, useEffect, useLayoutEffect, useState } from "react";
import { Button, IconButton, Tag } from "./controls.js";
import { tipProps } from "./hint.js";
import {
  Appear,
  EASE,
  LEAVE,
  Leaves,
  MOTION,
  popProps,
  RollingNumber,
  Swap,
  useStill,
} from "./motion.js";

/**
 * Wren's motion vocabulary (designs/2026-12-05-design-palette.md, D3), played by the shared parts
 * in motion.tsx. Motion answers an act or an arrival: press a control and watch what it sets off.
 * Reduced motion (the device, or Layout's "Less") keeps a short fade only.
 */
export default {
  title: "Foundations/Motion",
  id: "motion",
} satisfies Meta;

type Story = StoryObj;

function Stage({
  name,
  numbers,
  children,
}: {
  name: string;
  numbers: string;
  children: ReactNode;
}) {
  return (
    <section className="grid max-w-xl gap-3">
      <header className="grid gap-0.5">
        <h2 className="m-0 font-semibold text-(--ui-ink) text-[15px]">{name}</h2>
        <code className="text-(--ui-ink-3) text-[12px]">{numbers}</code>
      </header>
      <div className="grid min-h-40 content-start gap-4 rounded-(--ui-radius-panel) bg-(--ui-tile) p-5">
        {children}
      </div>
    </section>
  );
}

const { enter, exit, swap, pop, press, panel, settle } = MOTION;

/** Content that arrives because you acted: it blurs and fades in, and leaves quicker than it came. */
export const EnterAndExit: Story = {
  name: "Enter and exit",
  render: () => {
    const [show, setShow] = useState(true);
    return (
      <Stage
        name="Enter and exit"
        numbers={`enter ${enter.ms} ms · y ${enter.y} → 0 · blur ${enter.blur} → 0 px | exit ${exit.ms} ms · y → ${exit.y} · blur → ${exit.blur} px`}
      >
        <Button tone="secondary" onClick={() => setShow((s) => !s)}>
          {show ? "Hide the answer" : "Show the answer"}
        </Button>
        <Appear
          show={show}
          className="grid gap-1 rounded-(--ui-radius-panel) bg-(--ui-paper) p-4 shadow-(--ui-raise)"
        >
          <b className="font-semibold text-[14px]">Put the offer in all 34 drafts.</b>
          <span className="text-(--ui-ink-2) text-[13px]">$99 cleaning · You set</span>
        </Appear>
      </Stage>
    );
  },
};

const WORDS = ["Reading the file", "Matching 400 people", "Writing 34 drafts", "Done"];

/** A value or a label that changes in place: the old one blurs out under the new one; no blank frame. */
export const SwapInPlace: Story = {
  name: "Swap",
  render: () => {
    const [i, setI] = useState(0);
    const [n, setN] = useState(34);
    return (
      <Stage
        name="Swap"
        numbers={`out ${swap.outMs} ms · in ${swap.inMs} ms · blur ${swap.blur} px · scale ${swap.scale} → 1`}
      >
        <div className="flex flex-wrap gap-3">
          <Button tone="secondary" onClick={() => setI((v) => (v + 1) % WORDS.length)}>
            Next step
          </Button>
          <Button tone="secondary" onClick={() => setN((v) => v + 7)}>
            Add 7 drafts
          </Button>
        </div>
        <div className="grid gap-2 text-[14px]">
          <span className="text-(--ui-ink-2)">
            Status: <Swap id={i}>{WORDS[i]}</Swap>
          </span>
          <span className="text-(--ui-ink-2)">
            Drafts:{" "}
            <Swap id={n} className="font-semibold text-(--ui-ink) tabular-nums">
              {n}
            </Swap>
          </span>
        </div>
      </Stage>
    );
  },
};

/** A menu or a picked chip: it pops from what you pressed, with a light spring. */
export const Pop: Story = {
  render: () => {
    const [open, setOpen] = useState(false);
    const still = useStill();
    return (
      <Stage
        name="Pop"
        numbers={`${pop.ms} ms spring · bounce ${pop.bounce} · scale ${pop.scale} → 1 · blur ${pop.blur} → 0 px`}
      >
        <div className="relative">
          <Button tone="secondary" onClick={() => setOpen((o) => !o)} aria-expanded={open}>
            File type
          </Button>
          <AnimatePresence>
            {open ? (
              <motion.div
                key="menu"
                {...popProps(still)}
                style={{ transformOrigin: "top left" }}
                className="absolute top-11 left-0 z-10 grid w-48 gap-0.5 rounded-(--ui-radius-sheet) bg-(--ui-paper) p-1.5 shadow-(--ui-float)"
              >
                {["CSV", "Excel (.xlsx)"].map((t) => (
                  <button
                    key={t}
                    type="button"
                    onClick={() => setOpen(false)}
                    className="ui-press rounded-(--ui-radius) px-2 py-1.5 text-left text-[13px] hover:bg-(--ui-hover)"
                  >
                    {t}
                  </button>
                ))}
              </motion.div>
            ) : null}
          </AnimatePresence>
        </div>
      </Stage>
    );
  },
};

/** Anything you press gives on pointer-down. Hold the pointer to see it. */
export const Press: Story = {
  render: () => (
    <Stage
      name="Press"
      numbers={`${press.ms} ms · scale ${press.scale} (cards ${press.cardScale})`}
    >
      <div className="flex flex-wrap items-center gap-3">
        <Button tone="primary">Approve</Button>
        <Button tone="secondary">Edit</Button>
        <button
          type="button"
          className="grid gap-1 rounded-(--ui-radius-panel) bg-(--ui-paper) p-4 text-left shadow-(--ui-raise) transition-transform duration-(--ui-motion-press) ease-(--ui-ease) active:scale-[0.985]"
        >
          <b className="font-semibold text-[14px]">A card you can open</b>
          <span className="text-(--ui-ink-2) text-[13px]">Scales a little less than a button</span>
        </button>
      </div>
    </Stage>
  ),
};

let next = 4;

/** Rows come and go; the rest close the gap by moving, never by height. */
export const List: Story = {
  render: () => {
    const [rows, setRows] = useState([
      { id: "1", text: "Ran 2 commands" },
      { id: "2", text: "Changed 1 file" },
      { id: "3", text: "Swapped the CSV writer for .xlsx" },
    ]);
    return (
      <Stage
        name="List add and remove"
        numbers={`add ${enter.ms} ms with blur · remove ${exit.ms} ms · the rest move ${settle.ms} ms`}
      >
        <Button
          tone="secondary"
          onClick={() => {
            next += 1;
            setRows((r) => [{ id: String(next), text: `Step ${next}: wrote a test` }, ...r]);
          }}
        >
          Add a step
        </Button>
        <Leaves items={rows} keyOf={(r) => r.id} className="grid gap-1.5">
          {(r) => (
            <div className="flex items-center justify-between gap-3 rounded-(--ui-radius) bg-(--ui-paper) px-3 py-2 text-[13px] shadow-(--ui-raise)">
              <span className="min-w-0 truncate">{r.text}</span>
              <button
                type="button"
                className="ui-press shrink-0 text-(--ui-ink-3) text-[12px] hover:text-(--ui-ink)"
                onClick={() => setRows((all) => all.filter((x) => x.id !== r.id))}
              >
                Remove
              </button>
            </div>
          )}
        </Leaves>
      </Stage>
    );
  },
};

/** A panel slides in from its edge and leaves the same way; a big surface never blurs. */
export const Panel: Story = {
  render: () => {
    const [open, setOpen] = useState(false);
    const still = useStill();
    return (
      <Stage
        name="Panel"
        numbers={`open ${panel.openMs} ms · close ${panel.closeMs} ms · x 100% → 0 · no blur`}
      >
        <Button tone="secondary" onClick={() => setOpen((o) => !o)}>
          {open ? "Close the agent" : "Open the agent"}
        </Button>
        <div className="relative h-56 overflow-hidden rounded-(--ui-radius-panel) bg-(--ui-paper) shadow-(--ui-raise)">
          <AnimatePresence initial={false}>
            {open ? (
              <motion.aside
                key="panel"
                initial={still ? { opacity: 0 } : { x: "100%" }}
                animate={still ? { opacity: 1 } : { x: 0 }}
                exit={
                  still
                    ? { opacity: 0, transition: { duration: MOTION.lessMs / 1000 } }
                    : { x: "100%", transition: { duration: panel.closeMs / 1000, ease: LEAVE } }
                }
                transition={{ duration: (still ? MOTION.lessMs : panel.openMs) / 1000, ease: EASE }}
                className="absolute inset-y-0 right-0 grid w-[min(280px,80%)] content-start gap-2 bg-(--ui-paper) p-4 shadow-(--ui-shadow)"
              >
                <b className="font-semibold text-[14px]">Agent</b>
                <Tag tone="accent" busy>
                  Working
                </Tag>
              </motion.aside>
            ) : null}
          </AnimatePresence>
        </div>
      </Stage>
    );
  },
};

const TUNE_LINES = [
  "Read the 34 drafts and found the offer line in 29.",
  "Five open with a question instead; I left those.",
  "Want the same line at the top of all 34?",
];
const TUNE_WORDS = ["Drafting", "Checking", "Sending", "Done"];

/**
 * `.ui-pop` on a loop, no Base UI: the attributes a menu gets as it opens and closes. A real menu
 * would take focus each beat and turns into a sheet below 900 px.
 */
function PopReplay({ open }: { open: boolean }) {
  const [phase, setPhase] = useState<"gone" | "start" | "shown" | "end">(open ? "shown" : "gone");
  useLayoutEffect(() => {
    if (open) {
      setPhase("start");
      // one frame at the start values, so the transition has a from
      const f = requestAnimationFrame(() => requestAnimationFrame(() => setPhase("shown")));
      return () => cancelAnimationFrame(f);
    }
    setPhase((p) => (p === "gone" ? p : "end"));
    const t = setTimeout(() => setPhase("gone"), MOTION.exit.ms);
    return () => clearTimeout(t);
  }, [open]);
  return (
    <div className="relative h-28">
      <Button tone="secondary" aria-expanded={open}>
        File type
      </Button>
      {phase === "gone" ? null : (
        <div
          data-side="bottom"
          {...(phase === "start" ? { "data-starting-style": "" } : {})}
          {...(phase === "end" ? { "data-ending-style": "" } : {})}
          style={{ transformOrigin: "top left" }}
          className="ui-pop absolute top-10 left-0 z-10 grid w-48 gap-0.5 rounded-(--ui-radius-panel) bg-(--ui-paper) p-1 text-[13px] shadow-(--ui-float)"
        >
          <span className="rounded-[calc(var(--ui-radius-panel)-4px)] bg-(--ui-hover) px-2 py-1.5">
            CSV
          </span>
          <span className="px-2 py-1.5">Excel (.xlsx)</span>
        </div>
      )}
    </div>
  );
}

/**
 * Granule's first part (vireo/designs/2026-12-06-studio.md): every token plays on a loop, so a knob
 * you drag shows on the next beat with no click. The beat waits for the slowest entrance.
 */
export const Tune: Story = {
  name: "Tune (loop)",
  render: () => {
    const still = useStill();
    const [beat, setBeat] = useState(0);
    useEffect(() => {
      let t: ReturnType<typeof setTimeout>;
      // re-read each beat: a live knob changes the wait too
      const next = () => {
        t = setTimeout(
          () => {
            setBeat((b) => b + 1);
            next();
          },
          Math.max(1400, MOTION.arrive.ms + 2 * 80 + 900),
        );
      };
      next();
      return () => clearTimeout(t);
    }, []);
    const on = beat % 2 === 0;
    return (
      <section className="grid max-w-xl gap-5">
        <Stage name="Arrive" numbers="agent text landing, 80 ms apart">
          <div key={beat} className="grid gap-1.5 text-[14px] text-(--ui-ink)">
            {TUNE_LINES.map((line, i) => (
              <p key={line} className="ui-arrive m-0" style={{ animationDelay: `${i * 80}ms` }}>
                {line}
              </p>
            ))}
          </div>
        </Stage>
        <Stage
          name="Enter, exit and swap"
          numbers="the card comes and goes; the word swaps in place"
        >
          <p className="m-0 text-[14px] text-(--ui-ink-2)">
            Status:{" "}
            <Swap id={beat % TUNE_WORDS.length} className="font-semibold text-(--ui-ink)">
              {TUNE_WORDS[beat % TUNE_WORDS.length]}
            </Swap>
          </p>
          <Appear
            show={on}
            className="grid gap-1 rounded-(--ui-radius-panel) bg-(--ui-paper) p-4 shadow-(--ui-raise)"
          >
            <b className="font-semibold text-[14px]">Put the offer in all 34 drafts.</b>
            <span className="text-(--ui-ink-3) text-[13px]">
              29 have it; 5 open with a question.
            </span>
          </Appear>
        </Stage>
        <Stage name="Pop" numbers="a toast or picked chip from its trigger">
          <AnimatePresence initial={false}>
            {on ? (
              <motion.span key="chip" className="justify-self-start" {...popProps(still)}>
                <Tag tone="accent">Picked</Tag>
              </motion.span>
            ) : null}
          </AnimatePresence>
        </Stage>
        <Stage name="Popup" numbers="ui-pop: a menu from its trigger, out quicker">
          <PopReplay open={on} />
        </Stage>
        <Stage name="Roll and confirm" numbers="a count rolls to its new value; a pick lands">
          <p className="m-0 text-[14px] text-(--ui-ink-2)">
            Sent <RollingNumber n={30 + beat} className="text-(--ui-ink)" /> of 64
          </p>
          <span key={beat} className="ui-confirm justify-self-start">
            <Tag tone="accent">Approved</Tag>
          </span>
        </Stage>
        <Stage
          name="Icon press and hover text"
          numbers="press an icon; rest the pointer for its text"
        >
          <div className="flex items-center gap-1">
            <IconButton
              icon="copy"
              label="Copy"
              {...tipProps("Copy", { keys: "⌘C", as: "name" })}
            />
            <IconButton icon="more" label="More" {...tipProps("More", { as: "name" })} />
            <IconButton icon="check" label="Approve" {...tipProps("Approve", { as: "name" })} />
          </div>
        </Stage>
      </section>
    );
  },
};
