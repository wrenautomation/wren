/**
 * One batch in v116's shape (WA-1499; designs/2026-11-26-redesign.md, canon v116 batch, batch-hover,
 * batch-full): a head card, the Marked card, poster tiles. A resting pointer opens one hover card
 * (score, notes, Keep, Open full); a click, a tap or Enter opens the sample full. A clip plays in
 * its tile from the play button, one at a time; Play together runs every cut in step. Text has no
 * poster, so it keeps its cards.
 */

import type { Verdict } from "@william_jin/vireo/calls";
import { verdictOf } from "@william_jin/vireo/calls";
import { footageLength } from "@william_jin/vireo/sync";
import {
  Button,
  cx,
  handToChat,
  Icon,
  IconButton,
  PLAY_MARK_DENSE,
  HeadlessPopover as Pop,
  Seg,
  typingInPopup,
  useHovers,
  useSeek,
  videoClock,
} from "@wren/ui";
import { type ReactNode, useEffect, useMemo, useRef, useState } from "react";
import { call } from "../../api.js";
import { FramesProvider, useFrames, WIDTHS } from "./live-page.js";
import {
  type Anchor,
  anchorLabel,
  type Kind,
  type Note,
  NoteStrip,
  type Sample,
  SampleBody,
} from "./marks.js";
import { CHIP, ScoreBar, ZONE_OF } from "./score.js";
import {
  FootageLanes,
  type SyncMode,
  Together,
  TogetherProvider,
  useTogether,
} from "./together.js";

export type Patch = (id: number, fn: (s: Sample) => Sample) => void;

/** A card on the page: paper in the window, glass on the wallpaper (v116 --tile-shadow ring). */
export const TILE =
  "rounded-(--ui-radius-panel) bg-(--ui-paper) shadow-[0_0_0_1px_var(--ui-hair),var(--ui-raise)] in-data-wallpaper:bg-(--ui-window) in-data-wallpaper:[backdrop-filter:var(--ui-window-blur)]";

/** His call, his notes and Keep on one sample; a drag's last score wins. */
export function useMarks(sample: Sample, patch: Patch) {
  const [err, setErr] = useState<string | null>(null);
  const fail = (e: unknown) => setErr(String((e as Error).message ?? e));
  const sent = useRef(0);
  const judge = (score: number | null) => {
    const before = { score: sample.score, verdict: sample.verdict };
    const n = ++sent.current;
    patch(sample.id, (s) => ({ ...s, score, verdict: score == null ? null : verdictOf(score) }));
    call("variants/judge", { sample: sample.id, score }).catch((e) => {
      if (n !== sent.current) return;
      patch(sample.id, (s) => ({ ...s, ...before }));
      fail(e);
    });
  };
  const keep = () => {
    const on = !sample.keptAt;
    patch(sample.id, (s) => ({ ...s, keptAt: on ? new Date().toISOString() : null }));
    call("variants/keep", { sample: sample.id, on }).catch(fail);
  };
  const note = async (anchor: Anchor | null, tone: Note["tone"], text: string) => {
    try {
      const row = await call<Note>("variants/note", {
        sample: sample.id,
        anchor,
        tone,
        text: text.trim() || null,
      });
      patch(sample.id, (s) => ({ ...s, notes: [...s.notes, row] }));
    } catch (e) {
      fail(e);
    }
  };
  const unnote = (id: number) => {
    patch(sample.id, (s) => ({ ...s, notes: s.notes.filter((x) => x.id !== id) }));
    call("variants/unnote", { id }).catch(fail);
  };
  return { err, judge, keep, note, unnote };
}

/** "Good 8" in its zone's tint; "Not marked" grey. */
export function ZoneChip({ sample }: { sample: Pick<Sample, "score" | "verdict"> }) {
  const z = sample.verdict;
  return (
    <span
      className={cx(
        "inline-flex self-start rounded-[6px] px-1.5 py-0.5 text-[12px] font-medium whitespace-nowrap tabular-nums",
        z ? CHIP[z] : "bg-(--ui-fill) text-(--ui-ink-3)",
      )}
    >
      {z ? `${ZONE_OF[z].label}${sample.score != null ? ` ${sample.score}` : ""}` : "Not marked"}
    </span>
  );
}

const TONE_WORD = { good: "Works", bad: "Breaks" } as const;
const TONE_INK = { good: "text-(--ui-good-ink)", bad: "text-(--ui-bad)" } as const;

/** His notes, each on a tint: tone, where, why (v116 .tk-note). */
export function NoteList({
  notes,
  onRemove,
  className,
}: {
  notes: Note[];
  onRemove?: ((id: number) => void) | undefined;
  className?: string;
}) {
  if (!notes.length) return null;
  return (
    <ul className={cx("m-0 flex list-none flex-col gap-1 p-0", className)}>
      {notes.map((x) => (
        <li
          key={x.id}
          className="flex items-start gap-2 rounded-(--ui-radius) bg-(--ui-fill) px-2.5 py-1.5 text-[13px]/[1.4]"
        >
          <span className="min-w-0 flex-1 wrap-anywhere text-(--ui-ink)">
            {x.tone && (
              <span className={cx("mr-2 font-semibold", TONE_INK[x.tone])}>
                {TONE_WORD[x.tone]}
              </span>
            )}
            {x.anchor && (
              <span className="mr-2 text-(--ui-ink-3) tabular-nums">{anchorLabel(x.anchor)}</span>
            )}
            {x.text}
          </span>
          {onRemove && (
            <button
              type="button"
              aria-label="Remove note"
              className="cursor-pointer text-(--ui-ink-3) hover:text-(--ui-ink)"
              onClick={() => onRemove(x.id)}
            >
              <Icon name="close" size={14} />
            </button>
          )}
        </li>
      ))}
    </ul>
  );
}

/** The batch's still for a sample: its poster (an image's own file); none, a fill. */
function Poster({
  sample,
  kind,
  onRatio,
}: {
  sample: Sample;
  kind: Kind;
  onRatio?: ((r: number) => void) | undefined;
}) {
  const url = sample.posterUrl ?? (kind === "image" ? sample.mediaUrl : null);
  const [broken, setBroken] = useState(false);
  if (!url || broken)
    return (
      <span className="grid size-full place-items-center text-[12px] text-(--ui-ink-3)">
        No still yet
      </span>
    );
  return (
    <img
      src={url}
      alt=""
      loading="lazy"
      decoding="async"
      draggable={false}
      onLoad={(e) => onRatio?.(e.currentTarget.naturalWidth / e.currentTarget.naturalHeight)}
      onError={() => setBroken(true)}
      // contain: a batch of mixed shapes shows each whole
      className="block size-full object-contain"
    />
  );
}

/** Before a poster loads: shorts stand, pages lie, images square. */
const RATIO_OF: Record<Kind, number> = { video: 9 / 16, page: 16 / 10, image: 1, text: 1 };

/** Marked n/N and who leads (v116 t-num). */
function MarkedCard({ samples }: { samples: Sample[] }) {
  const marked = samples.filter((s) => s.verdict).length;
  let lead: { s: Sample; n: number } | null = null;
  samples.forEach((s, i) => {
    if (s.score != null && (!lead || s.score > (lead.s.score ?? 0))) lead = { s, n: i + 1 };
  });
  const top = lead as { s: Sample; n: number } | null;
  return (
    <section className={cx(TILE, "flex flex-col gap-1 p-5")} aria-label="Marked">
      <span className="text-[12px] font-medium text-(--ui-ink-3)">Marked</span>
      <span className="text-[44px]/[1] font-semibold tracking-[-0.02em] text-(--ui-ink) tabular-nums">
        {marked}
        <span className="text-[18px] font-normal text-(--ui-ink-3)">/{samples.length}</span>
      </span>
      <span className="mt-1 text-[13px] wrap-anywhere text-(--ui-ink-2)">
        {top ? `${top.s.name || `#${top.n}`} leads at ${top.s.score}` : "Nothing marked yet"}
      </span>
    </section>
  );
}

type Show = "all" | "unmarked" | "marked";
const SHOWS = [
  { value: "all", label: "All" },
  { value: "unmarked", label: "Not marked" },
  { value: "marked", label: "Marked" },
] as const;

/** A closed batch (or one a newer replaced): read only; `change` is the idea it tested, null while blind. */
export type Closed = { change: (id: number) => string | null };

export function BatchBoard({
  kind,
  samples,
  patch,
  head,
  foot,
  cards,
  closed,
  crumb,
  subject,
}: {
  kind: Kind;
  /** in shown order: #N is the place here, under any filter */
  samples: Sample[];
  patch: Patch;
  /** the head card's words: back, switch, names, why */
  head: ReactNode;
  foot?: ReactNode;
  /** a text batch's cards: text has no poster to tile */
  cards: ReactNode;
  closed?: Closed | undefined;
  /** the full view's way back: "Batch 3" */
  crumb: string;
  /** the full view's line over the name */
  subject: string;
}) {
  return (
    <FramesProvider ids={samples.map((s) => s.id)}>
      <Board
        kind={kind}
        samples={samples}
        patch={patch}
        head={head}
        foot={foot}
        cards={cards}
        closed={closed}
        crumb={crumb}
        subject={subject}
      />
    </FramesProvider>
  );
}

function Board({
  kind,
  samples,
  patch,
  head,
  foot,
  cards,
  closed,
  crumb,
  subject,
}: Parameters<typeof BatchBoard>[0]) {
  const frames = useFrames();
  const [show, setShow] = useState<Show>("all");
  const group = useMemo(() => new Together(), []);
  const [mode, setMode] = useState<SyncMode>("off");
  useEffect(() => group.setMode(mode), [group, mode]);
  const text = kind === "text";
  const staged = frames?.stage ?? null;
  // a started tile's place, for the full view it opens; once: Next then Back starts over
  const [from, setFrom] = useState<Place | null>(null);
  useEffect(() => {
    setFrom((f) => (f && f.id !== staged ? null : f));
  }, [staged]);
  if (staged != null && samples.some((s) => s.id === staged))
    return (
      <SampleFull
        kind={kind}
        samples={samples}
        id={staged}
        patch={patch}
        closed={closed}
        crumb={crumb}
        subject={subject}
        from={from?.id === staged ? from : null}
      />
    );
  return (
    <div className="flex flex-col gap-3">
      <div className="grid gap-3 @min-[720px]/main:grid-cols-[minmax(0,1fr)_220px]">
        <section className={cx(TILE, "flex min-w-0 flex-col gap-3 p-5")}>
          {head}
          {!text && (
            <div className="flex flex-wrap items-center gap-x-3 gap-y-2">
              <Seg dense label="Show" items={SHOWS} value={show} onChange={setShow} />
              {kind === "video" && (
                <PlayTogether group={group} samples={samples} mode={mode} onMode={setMode} />
              )}
            </div>
          )}
        </section>
        <MarkedCard samples={samples} />
      </div>
      {text ? (
        cards
      ) : (
        <TogetherProvider value={group}>
          <PosterGrid
            kind={kind}
            samples={samples}
            show={show}
            together={mode !== "off"}
            patch={patch}
            closed={closed}
            onPlace={setFrom}
          />
        </TogetherProvider>
      )}
      {foot}
    </div>
  );
}

/** Cuts of one batch in step: the clip you play leads, the rest follow muted (`./together.tsx`). */
function PlayTogether({
  group,
  samples,
  mode,
  onMode,
}: {
  group: Together;
  samples: Sample[];
  mode: SyncMode;
  onMode: (m: SyncMode) => void;
}) {
  const clips = samples.filter((s) => s.mediaUrl);
  const sources = clips.flatMap((s) => (s.source ? [s.source] : []));
  // same moment needs every cut's spans over one footage
  const oneFootage =
    sources.length === clips.length && new Set(sources.map((x) => x.ref)).size === 1;
  const modes = [
    { value: "off", label: "Apart" },
    ...(oneFootage ? [{ value: "moment", label: "Same moment" }] : []),
    { value: "clock", label: "Same clock" },
  ] as { value: SyncMode; label: string }[];
  if (clips.length < 2) return null;
  return (
    <>
      <span className="flex items-center gap-2 @min-[720px]/main:ml-auto">
        <span aria-hidden="true" className="text-[12.5px] text-(--ui-ink-3)">
          Play
        </span>
        <Seg dense label="Play together" items={modes} value={mode} onChange={onMode} />
      </span>
      {mode === "moment" && (
        <div className="basis-full">
          <FootageLanes
            group={group}
            length={footageLength(sources)}
            cuts={samples.flatMap((s, i) =>
              s.source ? [{ n: i + 1, spans: s.source.spans }] : [],
            )}
          />
        </div>
      )}
    </>
  );
}

/** Rest this long on a tile before its card opens; the next tile then opens at once. */
const HOVER_OPEN_MS = 250;
const HOVER_CLOSE_MS = 150;

function PosterGrid({
  kind,
  samples,
  show,
  together,
  patch,
  closed,
  onPlace,
}: {
  kind: Kind;
  samples: Sample[];
  show: Show;
  /** Play together on: every clip loads, so followers can join */
  together: boolean;
  patch: Patch;
  closed?: Closed | undefined;
  /** A started clip opened full: where it was */
  onPlace: (p: Place) => void;
}) {
  const frames = useFrames();
  const videos = useRef(new Map<number, HTMLVideoElement>()).current;
  const hovers = useHovers();
  const card = useMemo(() => Pop.createHandle<number>(), []);
  // a score drag that leaves the card keeps it open
  const dragging = useRef(false);
  useEffect(() => {
    const up = () => {
      dragging.current = false;
    };
    window.addEventListener("pointerup", up);
    window.addEventListener("pointercancel", up);
    return () => {
      window.removeEventListener("pointerup", up);
      window.removeEventListener("pointercancel", up);
    };
  }, []);
  // the first poster sets the batch's shape; tiles in a row then line up
  const [ratio, setRatio] = useState(RATIO_OF[kind]);
  const sized = useRef(false);
  const onRatio = (r: number) => {
    if (sized.current || !Number.isFinite(r) || r <= 0) return;
    sized.current = true;
    setRatio(r);
  };
  const rows = samples
    .map((s, i) => ({ s, n: i + 1 }))
    .filter(({ s }) => (show === "all" ? true : show === "marked" ? !!s.verdict : !s.verdict));
  const full = (id: number) => {
    card.close();
    const v = videos.get(id);
    if (v && v.currentTime > 0 && !v.ended) onPlace({ id, t: v.currentTime, play: !v.paused });
    frames?.show(id);
  };
  // standing shapes: 6 across at 1280, 2 on a phone; lying ones: 4 and 1
  const min = ratio < 1 ? 150 : 260;
  return (
    <>
      {rows.length ? (
        <ul
          className="m-0 grid list-none gap-3 p-0"
          style={{ gridTemplateColumns: `repeat(auto-fill, minmax(min(100%, ${min}px), 1fr))` }}
        >
          {rows.map(({ s, n }) => (
            <Tile
              key={s.id}
              sample={s}
              n={n}
              kind={kind}
              ratio={ratio}
              onRatio={onRatio}
              together={together}
              card={card}
              hovers={hovers}
              videos={videos}
              onFull={() => full(s.id)}
            />
          ))}
        </ul>
      ) : (
        <p className="m-0 px-1 py-6 text-[13px] text-(--ui-ink-3)">
          {show === "marked" ? "Nothing marked yet." : "Every sample is marked."}
        </p>
      )}
      <Pop.Root
        handle={card}
        onOpenChange={(open, d) => {
          if (!open && d.reason === "trigger-hover" && (dragging.current || typingInPopup()))
            d.cancel();
        }}
      >
        {({ payload }) => {
          const at = samples.findIndex((s) => s.id === payload);
          const s = samples[at];
          return (
            <Pop.Portal>
              <Pop.Positioner
                side="right"
                align="start"
                sideOffset={8}
                collisionPadding={16}
                className="z-40"
              >
                <Pop.Popup
                  aria-label={s ? `#${at + 1}${s.name ? ` ${s.name}` : ""}` : undefined}
                  data-slot="popover-content"
                  onPointerDownCapture={(e) => {
                    if ((e.target as Element).closest("[data-slider]")) dragging.current = true;
                  }}
                  className={cx(
                    "w-[380px] max-w-[calc(100vw-32px)] rounded-(--ui-radius-panel) bg-(--ui-paper) p-3 outline-none",
                    "shadow-[0_0_0_1px_var(--ui-hair),var(--ui-float)]",
                    "transition-opacity duration-120 ease-(--ui-ease) data-[ending-style]:opacity-0 data-[starting-style]:opacity-0 motion-reduce:transition-none",
                  )}
                >
                  {s && (
                    <HoverBody
                      key={s.id}
                      sample={s}
                      n={at + 1}
                      kind={kind}
                      ratio={ratio}
                      patch={patch}
                      closed={closed}
                      onFull={() => full(s.id)}
                    />
                  )}
                </Pop.Popup>
              </Pop.Positioner>
            </Pop.Portal>
          );
        }}
      </Pop.Root>
    </>
  );
}

const SWAP =
  "absolute transition-opacity duration-120 ease-(--ui-ease) motion-reduce:transition-none";

/** A clip's place in the batch: the full view opens there. */
type Place = { id: number; t: number; play: boolean };

/** The seek line under a started clip: how far in, and its slider values, set without a render. */
function drawLine(v: HTMLVideoElement | null, line: HTMLElement | null, bar: HTMLElement | null) {
  if (!v || !line || !v.duration || !Number.isFinite(v.duration)) return;
  line.style.transform = `scaleX(${v.currentTime / v.duration})`;
  bar?.setAttribute("aria-valuemax", String(Math.round(v.duration)));
  bar?.setAttribute("aria-valuenow", String(Math.round(v.currentTime)));
  bar?.setAttribute("aria-valuetext", `${videoClock(v.currentTime)} of ${videoClock(v.duration)}`);
}

/**
 * One poster tile. A clip plays in place from the button on its still; the button sits beside the
 * tile's own button, never in it (no control inside a control). A click anywhere else opens full.
 */
function Tile({
  sample: s,
  n,
  kind,
  ratio,
  onRatio,
  together,
  card,
  hovers,
  videos,
  onFull,
}: {
  sample: Sample;
  n: number;
  kind: Kind;
  ratio: number;
  onRatio: (r: number) => void;
  together: boolean;
  card: ReturnType<typeof Pop.createHandle<number>>;
  hovers: boolean;
  /** each tile's clip, by sample id: open full reads its place */
  videos: Map<number, HTMLVideoElement>;
  onFull: () => void;
}) {
  const clip = kind === "video" && !!s.mediaUrl;
  const video = useRef<HTMLVideoElement>(null);
  const line = useRef<HTMLSpanElement>(null);
  const bar = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const v = video.current;
    if (!v) return;
    videos.set(s.id, v);
    return () => void videos.delete(s.id);
  }, [videos, s.id]);
  const { cut, lead } = useTogether(s.id, video, s.source?.spans ?? null);
  const [playing, setPlaying] = useState(false);
  const [started, setStarted] = useState(false);
  const [failed, setFailed] = useState(false);
  // pressed, no frame yet: a slow file
  const [waiting, setWaiting] = useState(false);
  // the line under the clip moves per frame, without a render
  useEffect(() => {
    if (!playing) return;
    let f = 0;
    const tick = () => {
      drawLine(video.current, line.current, bar.current);
      f = requestAnimationFrame(tick);
    };
    f = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(f);
  }, [playing]);
  const mark = () => drawLine(video.current, line.current, bar.current);
  // the bar mounts on the first play: give it the clip's length now
  useEffect(() => {
    if (started) drawLine(video.current, line.current, bar.current);
  }, [started]);
  const { drag, props: seekProps } = useSeek(video, bar, () => {
    // his seek leads now, before its "seeked" lands: the leader's next align would undo it
    lead();
    mark();
  });
  const toggle = () => {
    const v = video.current;
    if (!v) return;
    if (v.paused) void v.play().catch(() => {});
    else v.pause();
  };
  const label = `#${n}${s.name ? ` ${s.name}` : ""}`;
  return (
    <li className="relative min-w-0">
      <Pop.Trigger
        handle={card}
        payload={s.id}
        openOnHover={hovers}
        delay={HOVER_OPEN_MS}
        closeDelay={HOVER_CLOSE_MS}
        render={<button type="button" />}
        aria-label={`${label}: open full`}
        onClick={(e) => {
          // a click or tap opens the sample full, never the card
          e.preventBaseUIHandler();
          onFull();
        }}
        className={cx(
          TILE,
          "flex h-full w-full cursor-pointer flex-col gap-2 p-2 text-left transition-shadow duration-120 ease-(--ui-ease)",
          "outline-none focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-(--ui-focus)",
          // the tile whose card is open: v116 .tk3.hov
          "data-[popup-open]:shadow-[0_0_0_2px_var(--ui-ink-3),var(--ui-raise)]",
        )}
      >
        <span
          className="relative block overflow-hidden rounded-(--ui-radius) bg-(--ui-fill)"
          style={{ aspectRatio: ratio }}
        >
          <Poster sample={s} kind={kind} onRatio={onRatio} />
          {clip && (
            // no controls: not a control, so it may sit in the tile's button
            // biome-ignore lint/a11y/useMediaCaption: our own drafts and clips, no captions yet
            <video
              ref={video}
              src={s.mediaUrl ?? undefined}
              poster={s.posterUrl ?? undefined}
              playsInline
              preload={together ? "metadata" : "none"}
              className={cx(
                "absolute inset-0 block size-full object-contain transition-opacity duration-120 ease-(--ui-ease) motion-reduce:transition-none",
                started ? "opacity-100" : "opacity-0",
              )}
              onPlay={(e) => {
                setPlaying(true);
                setStarted(true);
                // no frame to show yet ("waiting" does not fire on a file not yet fetched)
                setWaiting(e.currentTarget.readyState < HTMLMediaElement.HAVE_FUTURE_DATA);
              }}
              onPause={() => {
                setPlaying(false);
                setWaiting(false);
              }}
              onWaiting={() => setWaiting(true)}
              onPlaying={() => setWaiting(false)}
              // a lane tap or the leader moves a paused clip
              onSeeked={mark}
              onLoadedMetadata={mark}
              onError={() => {
                setFailed(true);
                setPlaying(false);
                setWaiting(false);
              }}
            />
          )}
          {cut && (
            <span className="absolute inset-0 grid place-items-center bg-black/60 text-[13px] font-semibold text-white">
              Cut here
            </span>
          )}
          {s.keptAt && (
            <span className="absolute top-1.5 right-1.5 rounded-[5px] bg-black/55 px-1.5 py-0.5 text-[11px] text-white">
              Kept
            </span>
          )}
        </span>
        <span className="px-1 text-[13px]/[1.35] wrap-anywhere text-(--ui-ink)">
          <span className="text-(--ui-ink-3) tabular-nums">#{n}</span>
          {s.name ? ` ${s.name}` : ""}
        </span>
        <span className="mt-auto flex px-1 pb-1">
          <ZoneChip sample={s} />
        </span>
      </Pop.Trigger>
      {clip && (
        // the still's box over the tile's button: the play button's corner
        <span
          className="pointer-events-none absolute inset-x-2 top-2 overflow-hidden rounded-(--ui-radius)"
          style={{ aspectRatio: ratio }}
        >
          {cut ? null : failed ? (
            <span className="absolute bottom-2 left-2 rounded-[5px] bg-black/55 px-1.5 py-0.5 text-[11px] text-white">
              Can't play here
            </span>
          ) : (
            <button
              type="button"
              aria-label={playing ? `Pause ${label}` : `Play ${label}`}
              aria-busy={playing && waiting}
              className="group pointer-events-auto absolute bottom-2 left-2 z-10 cursor-pointer rounded-full border-0 bg-transparent p-0 outline-none"
              onClick={toggle}
              // the pointer aims at the clip, not the card: the card goes
              onPointerEnter={() => card.close()}
            >
              <span className={PLAY_MARK_DENSE}>
                <Icon
                  name="play"
                  size={15}
                  className={cx(SWAP, "translate-x-px", playing && "opacity-0")}
                />
                <Icon
                  name="pause"
                  size={15}
                  className={cx(SWAP, (!playing || waiting) && "opacity-0")}
                />
                {/* the file is on its way */}
                <span
                  aria-hidden="true"
                  className={cx(
                    SWAP,
                    "size-3.5 animate-spin rounded-full border-2 border-white/35 border-t-white",
                    !(playing && waiting) && "opacity-0",
                  )}
                />
              </span>
            </button>
          )}
          {started && !failed && (
            // after Play (tab order; Play on top). Thin at rest, thick under the pointer: YouTube's feed
            <div
              ref={bar}
              role="slider"
              tabIndex={0}
              aria-label={`Seek ${label}`}
              aria-valuemin={0}
              aria-valuemax={0}
              aria-valuenow={0}
              aria-valuetext="0:00"
              className="group/seek pointer-events-auto absolute inset-x-0 bottom-0 flex h-3 cursor-pointer touch-pan-y items-end outline-none focus-visible:outline-2 focus-visible:outline-solid focus-visible:-outline-offset-2 focus-visible:outline-(--ui-focus) pointer-coarse:h-6"
              // the pointer aims at the clip, not the card: the card goes
              onPointerEnter={() => card.close()}
              {...seekProps}
            >
              <span
                className={cx(
                  // 3 px at rest, 6 under the pointer: a transform, not a height (no layout per frame)
                  "block h-1.5 w-full origin-bottom bg-black/35 transition-transform duration-120 ease-(--ui-ease) motion-reduce:transition-none",
                  // one scale class at a time: two would race on CSS order
                  drag
                    ? "scale-y-100"
                    : "scale-y-50 group-hover/seek:scale-y-100 group-focus-visible/seek:scale-y-100",
                )}
              >
                <span
                  ref={line}
                  className="block h-full origin-left bg-white"
                  style={{ transform: "scaleX(0)" }}
                />
              </span>
            </div>
          )}
        </span>
      )}
    </li>
  );
}

/** A glance: the rest wait in the full view, never a scroll inside the card. */
const HOVER_NOTES = 3;

/** The hover card: still, score, notes, Keep, Open full (v116 .hc). */
function HoverBody({
  sample: s,
  n,
  kind,
  ratio,
  patch,
  closed,
  onFull,
}: {
  sample: Sample;
  n: number;
  kind: Kind;
  ratio: number;
  patch: Patch;
  closed?: Closed | undefined;
  onFull: () => void;
}) {
  const m = useMarks(s, patch);
  const change = closed?.change(s.id);
  // a lying still takes the card's width; a standing one sits beside the words
  const lying = ratio >= 1;
  return (
    <div className={cx("grid gap-3.5", lying ? "grid-cols-1" : "grid-cols-[132px_minmax(0,1fr)]")}>
      <div
        className="self-start overflow-hidden rounded-(--ui-radius) bg-(--ui-fill)"
        style={{ aspectRatio: ratio }}
      >
        <Poster sample={s} kind={kind} />
      </div>
      <div className="flex min-w-0 flex-col gap-2.5">
        <p className="m-0 text-[14.5px]/[1.3] font-semibold wrap-anywhere text-(--ui-ink)">
          <span className="text-(--ui-ink-3) tabular-nums">#{n}</span>
          {s.name ? ` ${s.name}` : ""}
        </p>
        {closed ? (
          <>
            <ZoneChip sample={s} />
            {change && (
              <p className="m-0 text-[13px] text-(--ui-ink-2)">
                <span className="text-(--ui-ink-3)">Tested: </span>
                {change}
              </p>
            )}
          </>
        ) : (
          <div data-slider="">
            <ScoreBar stack score={s.score} onScore={m.judge} />
          </div>
        )}
        {s.notes.length ? (
          <>
            <NoteList notes={s.notes.slice(0, HOVER_NOTES)} />
            {s.notes.length > HOVER_NOTES && (
              <p className="m-0 text-[12.5px] text-(--ui-ink-3)">
                {s.notes.length - HOVER_NOTES} more in the full view
              </p>
            )}
          </>
        ) : (
          <p className="m-0 text-[12.5px] text-(--ui-ink-3)">No notes yet.</p>
        )}
        <div className="mt-auto flex flex-wrap items-center gap-2">
          {!closed && (
            <Button size="dense" tone="quiet" icon="pin" onClick={m.keep}>
              {s.keptAt ? "Kept" : "Keep"}
            </Button>
          )}
          <Button size="dense" icon="expand" onClick={onFull}>
            Open full
          </Button>
        </div>
        {m.err && <div className="text-[12px] text-(--ui-bad)">{m.err}</div>}
      </div>
    </div>
  );
}

/**
 * One sample full (v116 batch-full): the sample live at its size, its call, notes and marks beside
 * it, the batch under them. ← → step, Esc goes back. The page's Width switch stays for pages.
 */
function SampleFull({
  kind,
  samples,
  id,
  patch,
  closed,
  crumb,
  subject,
  from,
}: {
  kind: Kind;
  samples: Sample[];
  id: number;
  patch: Patch;
  closed?: Closed | undefined;
  crumb: string;
  subject: string;
  /** the tile's clip was started: open there */
  from: Place | null;
}) {
  const frames = useFrames();
  const at = samples.findIndex((s) => s.id === id);
  const s = samples[at] as Sample;
  const m = useMarks(s, patch);
  const [pending, setPending] = useState<{ anchor: Anchor | null } | null>(null);
  const [boxing, setBoxing] = useState(false);
  const step = (by: number) => {
    const to = samples[(at + by + samples.length) % samples.length];
    if (to) {
      setPending(null);
      setBoxing(false);
      frames?.show(to.id);
    }
  };
  const back = () => frames?.show(null);
  // biome-ignore lint/correctness/useExhaustiveDependencies: rebound per sample
  useEffect(() => {
    const key = (e: KeyboardEvent) => {
      if ((e.target as Element).closest?.("input, textarea, [role=slider]")) return;
      if (e.key === "Escape") back();
      if (e.key === "ArrowRight") step(1);
      if (e.key === "ArrowLeft") step(-1);
    };
    window.addEventListener("keydown", key);
    return () => window.removeEventListener("keydown", key);
  }, [id]);
  // open at the top: the grid's scroll would leave the sample above the fold
  const top = useRef<HTMLDivElement>(null);
  useEffect(() => {
    top.current?.scrollIntoView({ block: "nearest" });
  }, []);
  const canBox = kind !== "text" && !closed;
  const change = closed?.change(s.id);
  // a page takes the room; a short stands beside its words
  const wide = kind === "page" || kind === "image";
  return (
    // data-staged: the page's K/J leave it alone
    <div ref={top} data-staged="" className={cx(TILE, "flex min-w-0 flex-col")}>
      <div className="flex items-center gap-2 border-b border-(--ui-hair) px-3 py-2">
        <Button size="dense" tone="quiet" icon="left" onClick={back}>
          {crumb}
        </Button>
        <span className="min-w-0 flex-1 text-[13px] wrap-anywhere text-(--ui-ink-2)">
          <span className="tabular-nums">
            #{at + 1} of {samples.length}
          </span>
          {s.name ? ` · ${s.name}` : ""}
        </span>
        <IconButton icon="left" label="Back one" onClick={() => step(-1)} />
        <IconButton icon="right" label="Next" onClick={() => step(1)} />
        <IconButton icon="close" label="Close" onClick={back} />
      </div>
      <div
        className={cx(
          "grid min-w-0 gap-6 p-4 @min-[720px]/main:p-6",
          wide
            ? "@min-[1000px]/main:grid-cols-[minmax(0,1fr)_360px]"
            : "@min-[720px]/main:grid-cols-[minmax(0,auto)_minmax(0,1fr)] @min-[720px]/main:items-start",
        )}
      >
        <div
          className={cx(
            "flex min-w-0 flex-col gap-2",
            kind === "page" && "h-[min(78dvh,860px)]",
            !wide && "@min-[720px]/main:w-[min(420px,40cqw)]",
          )}
        >
          <SampleBody
            // one per sample: a clip's time and a half-marked moment never carry to the next
            key={s.id}
            kind={kind}
            sample={s}
            boxing={boxing}
            pending={pending?.anchor ?? null}
            onAnchor={(anchor) => !closed && setPending({ anchor })}
            startAt={from}
          />
          {kind === "page" && (
            <div className="flex">
              <Seg
                dense
                label="Width"
                items={WIDTHS}
                value={frames?.width ?? "desktop"}
                onChange={(w) => frames?.setWidth(w)}
              />
            </div>
          )}
        </div>
        <div className="flex min-w-0 flex-col gap-4">
          <div className="flex flex-col gap-1">
            <span className="text-[12.5px] wrap-anywhere text-(--ui-ink-3)">{subject}</span>
            <h3 className="m-0 text-[24px]/[1.2] font-semibold tracking-[-0.01em] wrap-anywhere text-(--ui-ink)">
              {s.name || `Sample #${at + 1}`}
            </h3>
          </div>
          {closed ? (
            <div className="flex flex-col gap-2">
              <ZoneChip sample={s} />
              {change && (
                <p className="m-0 text-[13px] text-(--ui-ink-2)">
                  <span className="text-(--ui-ink-3)">Tested: </span>
                  {change}
                </p>
              )}
            </div>
          ) : (
            <ScoreBar stack score={s.score} onScore={m.judge} />
          )}
          <NoteList notes={s.notes} onRemove={closed ? undefined : m.unnote} />
          {pending && (
            <NoteStrip
              anchor={pending.anchor}
              onSave={(tone, text) => {
                const anchor = pending.anchor;
                setPending(null);
                setBoxing(false);
                void m.note(anchor, tone, text);
              }}
              onCancel={() => setPending(null)}
            />
          )}
          <div className="flex flex-wrap items-center gap-1">
            {canBox && (
              <Button
                size="dense"
                tone={boxing ? "primary" : "quiet"}
                icon="area"
                aria-pressed={boxing}
                onClick={() => setBoxing((b) => !b)}
              >
                {boxing ? "Drag over a part" : "Mark an area"}
              </Button>
            )}
            {!closed && (
              <>
                <Button
                  size="dense"
                  tone="quiet"
                  icon="note"
                  onClick={() => setPending({ anchor: null })}
                >
                  Note
                </Button>
                <Button size="dense" tone="quiet" icon="pin" onClick={m.keep}>
                  {s.keptAt ? "Kept" : "Keep"}
                </Button>
              </>
            )}
            <Button
              size="dense"
              tone="quiet"
              icon="sparkle"
              onClick={() =>
                handToChat(`About #${at + 1}${s.name ? ` (${s.name})` : ""}, sample ${s.id}: `, {
                  draft: true,
                })
              }
            >
              Ask Anton
            </Button>
          </div>
          {m.err && <div className="text-[12px] text-(--ui-bad)">{m.err}</div>}
          <InBatch kind={kind} samples={samples} id={id} onPick={(to) => frames?.show(to)} />
        </div>
      </div>
    </div>
  );
}

/** Every sample of the batch, small: this one ringed; a tap shows it (v116 "In this batch"). */
function InBatch({
  kind,
  samples,
  id,
  onPick,
}: {
  kind: Kind;
  samples: Sample[];
  id: number;
  onPick: (id: number) => void;
}) {
  if (kind === "text") return null;
  return (
    <section className="flex flex-col gap-2">
      <h4 className="m-0 text-[13px] font-semibold text-(--ui-ink)">
        In this batch <span className="font-normal text-(--ui-ink-3)">{samples.length}</span>
      </h4>
      <ul
        className="m-0 grid list-none gap-1.5 p-0"
        style={{ gridTemplateColumns: "repeat(auto-fill, minmax(64px, 1fr))" }}
      >
        {samples.map((x, i) => (
          <li key={x.id}>
            <button
              type="button"
              aria-label={`#${i + 1}${x.name ? ` ${x.name}` : ""}`}
              aria-current={x.id === id ? "true" : undefined}
              onClick={() => onPick(x.id)}
              className={cx(
                "relative block aspect-[3/4] w-full cursor-pointer overflow-hidden rounded-[6px] bg-(--ui-fill) outline-none focus-visible:outline-2 focus-visible:outline-(--ui-focus)",
                x.id === id
                  ? "shadow-[0_0_0_2px_var(--ui-ink)]"
                  : "shadow-[0_0_0_1px_var(--ui-hair)] hover:shadow-[0_0_0_1px_var(--ui-ink-3)]",
              )}
            >
              <Poster sample={x} kind={kind} />
              <span className="absolute bottom-1 left-1 rounded-[4px] bg-black/55 px-1 text-[10.5px] text-white tabular-nums">
                #{i + 1}
              </span>
              {x.verdict && (
                <span
                  className={cx(
                    "absolute top-1 right-1 size-2 rounded-full",
                    VERDICT_DOT[x.verdict],
                  )}
                />
              )}
            </button>
          </li>
        ))}
      </ul>
    </section>
  );
}

const VERDICT_DOT = {
  amazing: "bg-best",
  good: "bg-(--ui-good)",
  okay: "bg-(--ui-ink-3)",
  bad: "bg-(--ui-bad)",
} as const satisfies Record<Verdict, string>;
