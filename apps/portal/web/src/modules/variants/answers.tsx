/**
 * The agent's answers to his marks (WA-1606; vireo designs/2026-12-06-studio.md D4). A reply sits
 * inside the mark's own card, on its edge (Figma's comment replies). Compare opens the marked
 * version beside the one that answers it, the mark drawn on the first (Frame.io's comparison
 * viewer).
 */

import { Button, cx, Icon, Seg } from "@wren/ui";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@wren/ui/components/ui/dialog";
import { type ReactNode, useRef, useState } from "react";
import { href } from "../../route.js";
import { BareFrames, type FrameWidth, WIDTHS } from "./live-page.js";
import {
  anchorLabel,
  type Kind,
  type Note,
  type Sample,
  SampleBody,
  type Version,
} from "./marks.js";

const TONE_WORD = { good: "Works", bad: "Breaks" } as const;
const TONE_INK = { good: "text-(--ui-good-ink)", bad: "text-(--ui-bad)" } as const;

/** One mark's card: its words, then the agent's replies (v116 .tk-note). */
export const MARK_CARD =
  "flex flex-col gap-1.5 rounded-(--ui-radius) bg-(--ui-fill) px-2.5 py-1.5 text-[13px]/[1.4]";

const LINK =
  "text-(--ui-ink-2) underline-offset-2 transition-colors duration-(--ui-motion-state) hover:text-(--ui-ink) hover:underline";

/** `hero:2 #1`, a link to its batch. */
function Where({ v }: { v: Version }) {
  return (
    <a href={href("/variants/batches", { b: v.ref })} className={cx(LINK, "tabular-nums")}>
      {v.ref} #{v.at}
    </a>
  );
}

/** A mark's words: tone, where on the sample, what he wrote. */
export function MarkWords({ note, whole }: { note: Note; whole?: boolean }) {
  const a = note.anchor;
  return (
    <span className="min-w-0 flex-1 wrap-anywhere text-(--ui-ink)">
      {note.tone && (
        <span className={cx("mr-2 font-semibold", TONE_INK[note.tone])}>
          {TONE_WORD[note.tone]}
        </span>
      )}
      {a && (
        <span className="mr-2 text-(--ui-ink-3) tabular-nums">
          {whole && a.type === "quote" ? `“${a.exact}”` : anchorLabel(a)}
        </span>
      )}
      {note.text}
    </span>
  );
}

/** The agent's reply under a mark: where it answered, Compare, then why (the line he reads). */
function Reply({ why, where, compare }: { why: string; where: ReactNode; compare: ReactNode }) {
  return (
    <div className="flex flex-col gap-0.5">
      <div className="flex min-w-0 items-center gap-1.5 text-[12px] text-(--ui-ink-3)">
        <Icon name="sparkle" size={13} />
        <span className="min-w-0 flex-1 truncate">{where}</span>
        {compare}
      </div>
      <p className="m-0 wrap-anywhere text-(--ui-ink)">{why}</p>
    </div>
  );
}

/** A sample as the page holds it, from an answer's other end. */
const asSample = (v: Version, notes: Note[]): Sample => ({
  id: v.id,
  name: v.name,
  body: v.body,
  mediaUrl: v.mediaUrl,
  posterUrl: v.posterUrl,
  score: null,
  verdict: null,
  keptAt: null,
  notes,
});

/** The sample on screen as an answer's end: no ref, so it reads "This version". */
const thisVersion = (s: Sample): Version => ({
  id: s.id,
  ref: "",
  at: 0,
  name: s.name ?? null,
  body: s.body,
  mediaUrl: s.mediaUrl,
  posterUrl: s.posterUrl,
});

interface Pair {
  kind: Kind;
  mark: Note;
  why: string;
  before: Version;
  after: Version;
}

/** "Compare": the marked version beside the one that answers it. */
function Compare(p: Pair) {
  const [open, setOpen] = useState(false);
  return (
    <>
      <Button size="dense" tone="quiet" onClick={() => setOpen(true)}>
        Compare
      </Button>
      <Dialog open={open} onOpenChange={setOpen}>
        {/* always here: the portal mounts on open and leaves after the exit plays */}
        <CompareView {...p} />
      </Dialog>
    </>
  );
}

const PANE = { page: "h-[40dvh] md:h-[min(64dvh,680px)]", video: "", image: "", text: "" } as const;

function CompareView({ kind, mark, why, before, after }: Pair) {
  const [width, setWidth] = useState<FrameWidth>("desktop");
  // first focus on the mark itself: no ring on Width or Close when opened by a click
  const head = useRef<HTMLDivElement>(null);
  const side = (label: string, v: Version, notes: Note[]) => (
    <section className="flex min-w-0 flex-col gap-2">
      <div className="flex min-w-0 flex-wrap items-baseline gap-x-2 text-[12.5px]">
        <span className="font-semibold text-(--ui-ink)">{label}</span>
        <span className="shrink-0 text-(--ui-ink-3) tabular-nums">
          {v.ref ? `${v.ref} #${v.at}` : "This version"}
        </span>
        {v.name && <span className="min-w-0 wrap-anywhere text-(--ui-ink-2)">{v.name}</span>}
      </div>
      <div className={cx("flex min-w-0 flex-col", PANE[kind])}>
        <SampleBody kind={kind} sample={asSample(v, notes)} boxing={false} />
      </div>
    </section>
  );
  return (
    <DialogContent
      initialFocus={head}
      className={cx(
        "max-h-[calc(100dvh-2rem)] gap-4 overflow-y-auto",
        // words sit close; a page or a clip takes the room
        kind === "text"
          ? "sm:max-w-[min(760px,calc(100%-2rem))]"
          : "sm:max-w-[min(1120px,calc(100%-2rem))]",
      )}
    >
      <DialogHeader ref={head} tabIndex={-1} className="gap-1.5 pr-12 outline-none">
        <DialogTitle className="sr-only">Before and after this mark</DialogTitle>
        <div className="flex text-[14px]/[1.45]">
          <MarkWords note={mark} whole />
        </div>
        <DialogDescription className="flex items-start gap-1.5 text-[13px]/[1.45] text-(--ui-ink-2)">
          <Icon name="sparkle" size={13} className="mt-[3px] shrink-0 text-(--ui-ink-3)" />
          <span className="wrap-anywhere">{why}</span>
        </DialogDescription>
      </DialogHeader>
      {kind === "page" && (
        <div className="flex">
          <Seg dense label="Width" items={WIDTHS} value={width} onChange={setWidth} />
        </div>
      )}
      <BareFrames width={width}>
        <div className="grid min-w-0 gap-5 md:grid-cols-2">
          {/* the mark drawn where he put it; the answer bare */}
          {side("Before", before, [mark])}
          {side("After", after, [])}
        </div>
      </BareFrames>
    </DialogContent>
  );
}

/** Under a mark on the marked version: each answer, where it landed, Compare. */
export function MarkReplies({ kind, note, on }: { kind: Kind; note: Note; on: Sample }) {
  const got = note.answers ?? [];
  if (!got.length) return null;
  const here = thisVersion(on);
  return got.map((a, i) => (
    <Reply
      key={a.child?.id ?? `gone-${i}`}
      why={a.why}
      where={
        a.child ? (
          <>
            Answered in <Where v={a.child} />
          </>
        ) : (
          "Answered"
        )
      }
      compare={
        a.child && <Compare kind={kind} mark={note} why={a.why} before={here} after={a.child} />
      }
    />
  ));
}

/** On the version that answers: each mark it answers, with the agent's why. */
export function Answers({ kind, sample }: { kind: Kind; sample: Sample }) {
  const got = (sample.answers ?? []).filter((a) => a.note);
  if (!got.length) return null;
  return (
    <section className="flex flex-col gap-1.5">
      <h4 className="m-0 text-[12.5px] font-medium text-(--ui-ink-2)">
        {got.length === 1 ? "Answers 1 mark" : `Answers ${got.length} marks`}
      </h4>
      <ul className="m-0 flex list-none flex-col gap-1 p-0">
        {got.map((a) => {
          const mark = a.note as Note;
          return (
            <li key={mark.id} className={MARK_CARD}>
              <MarkWords note={mark} />
              <Reply
                why={a.why}
                where={
                  a.parent ? (
                    <>
                      Marked on <Where v={a.parent} />
                    </>
                  ) : null
                }
                compare={
                  a.parent && (
                    <Compare
                      kind={kind}
                      mark={mark}
                      why={a.why}
                      before={a.parent}
                      after={thisVersion(sample)}
                    />
                  )
                }
              />
            </li>
          );
        })}
      </ul>
    </section>
  );
}
