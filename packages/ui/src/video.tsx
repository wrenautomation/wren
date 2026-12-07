/**
 * A video with the kit's controls (WA-1172): a round play over the first frame, then a bar under
 * the frame, never over it, so a box can be drawn on any part. The scrubber carries marks (spans
 * or moments, toned good or bad; a click jumps to the mark's start). Custom, not media-chrome:
 * marks sit on the track's own geometry, and callers keep the bare <video> (play in step, boxes).
 */
import {
  type HTMLAttributes,
  type ReactNode,
  type Ref,
  type RefObject,
  useEffect,
  useImperativeHandle,
  useRef,
  useState,
} from "react";
import { cx } from "./format.js";
import { tipProps } from "./hint.js";
import { Icon } from "./icons.js";

export interface VideoMark {
  id: string | number;
  start: number;
  end?: number | undefined;
  tone?: "good" | "bad" | null | undefined;
  /** Faint: a span still being marked. */
  live?: boolean;
}

/** m:ss */
export const videoClock = (s: number) => {
  const v = Number.isFinite(s) ? Math.max(0, s) : 0;
  const m = Math.floor(v / 60);
  const r = Math.floor(v - m * 60);
  return `${m}:${r < 10 ? "0" : ""}${r}`;
};

/** Arrow steps on a seek bar, in seconds. */
const SEEK_KEYS: Record<string, number> = {
  ArrowRight: 1,
  ArrowLeft: -1,
  ArrowUp: 5,
  ArrowDown: -5,
  PageUp: 10,
  PageDown: -10,
};

/** A finger this far sideways scrubs; up or down first, the page scrolls. */
const TOUCH_SLOP_PX = 6;

/**
 * A seek bar's pointer and keys over a bare <video>: press or drag on `track`, arrows, Home/End.
 * The caller draws the bar and sets its aria values. A pressed `[data-start]` inside jumps there.
 */
function useSeek(
  video: RefObject<HTMLVideoElement | null>,
  track: RefObject<HTMLElement | null>,
  onSeek?: (t: number) => void,
) {
  const [drag, setDrag] = useState(false);
  // a finger down, not yet a scrub or a tap
  const touch = useRef<{ x: number; y: number } | null>(null);
  const seek = (to: number) => {
    const v = video.current;
    if (!v || !Number.isFinite(v.duration) || !v.duration) return;
    v.currentTime = Math.min(v.duration, Math.max(0, to));
    onSeek?.(v.currentTime);
  };
  const seekAt = (clientX: number) => {
    const r = track.current?.getBoundingClientRect();
    const v = video.current;
    if (r?.width && v) seek(((clientX - r.left) / r.width) * v.duration);
  };
  const props: HTMLAttributes<HTMLElement> = {
    onPointerDown: (e) => {
      const mark = (e.target as HTMLElement).dataset.start;
      if (mark) return seek(Number(mark));
      if (e.pointerType === "touch") {
        touch.current = { x: e.clientX, y: e.clientY };
        return;
      }
      e.currentTarget.setPointerCapture(e.pointerId);
      setDrag(true);
      seekAt(e.clientX);
    },
    onPointerMove: (e) => {
      const t = touch.current;
      if (t) {
        if (Math.abs(e.clientX - t.x) <= Math.max(TOUCH_SLOP_PX, Math.abs(e.clientY - t.y))) return;
        touch.current = null;
        e.currentTarget.setPointerCapture(e.pointerId);
        setDrag(true);
        return seekAt(e.clientX);
      }
      if (drag) seekAt(e.clientX);
    },
    onPointerUp: (e) => {
      // a tap
      if (touch.current) seekAt(e.clientX);
      touch.current = null;
      setDrag(false);
    },
    // the page took the finger: a scroll, no seek
    onPointerCancel: () => {
      touch.current = null;
      setDrag(false);
    },
    onKeyDown: (e) => {
      const v = video.current;
      if (!v) return;
      const step = SEEK_KEYS[e.key];
      if (step) seek(v.currentTime + step);
      else if (e.key === "Home") seek(0);
      else if (e.key === "End") seek(v.duration);
      else return;
      e.preventDefault();
    },
  };
  return { drag, seek, props };
}

const MARK = { good: "bg-(--ui-good)", bad: "bg-(--ui-bad)" } as const;

/** bar: under a frame, the kit's inks. over: white on a still, thin until the pointer comes. */
const TRACK = {
  bar: {
    root: "h-8 touch-none",
    rail: "h-1.5 bg-(--ui-edge) group-focus-visible/seek:outline-2 group-focus-visible/seek:outline-(--ui-focus)",
    hover: "bg-(--ui-ink-3)/35",
    fill: "bg-(--ui-ink-3)",
    knob: "bg-(--ui-ink) ring-2 ring-(--ui-paper) shadow-(--ui-float)",
    tip: "bg-(--ui-ink) text-(--ui-paper)",
  },
  over: {
    // a sideways drag scrubs, an up-down one scrolls the grid
    root: "h-4 touch-pan-y pointer-coarse:h-7",
    rail: "h-1.5 bg-white/30 origin-center",
    hover: "bg-white/45",
    fill: "bg-white",
    knob: "bg-white shadow-[0_1px_4px_rgb(0_0_0/0.4)]",
    tip: "bg-black/75 text-white",
  },
} as const;

/**
 * The seek track over a bare <video>: fill, knob, a time tip under the pointer, marks. Draws
 * itself from the clip's events, per frame while it plays, without a render.
 */
export function SeekTrack({
  video,
  label,
  tone = "bar",
  marks = [],
  onSeek,
  className,
}: {
  video: RefObject<HTMLVideoElement | null>;
  label: string;
  tone?: keyof typeof TRACK;
  marks?: readonly VideoMark[];
  onSeek?: (t: number) => void;
  className?: string;
}) {
  const root = useRef<HTMLDivElement>(null);
  const fill = useRef<HTMLSpanElement>(null);
  const hover = useRef<HTMLSpanElement>(null);
  const knob = useRef<HTMLSpanElement>(null);
  const tip = useRef<HTMLSpanElement>(null);
  const [dur, setDur] = useState(0);
  const paint = () => {
    const v = video.current;
    const r = root.current;
    if (!v || !r) return;
    const d = Number.isFinite(v.duration) ? v.duration : 0;
    const p = d ? Math.min(1, v.currentTime / d) : 0;
    if (fill.current) fill.current.style.transform = `scaleX(${p})`;
    if (knob.current) knob.current.style.transform = `translateX(${p * 100}%)`;
    r.setAttribute("aria-valuemax", String(Math.round(d)));
    r.setAttribute("aria-valuenow", String(Math.round(v.currentTime)));
    r.setAttribute("aria-valuetext", `${videoClock(v.currentTime)} of ${videoClock(d)}`);
  };
  const { drag, props: seek } = useSeek(video, root, (t) => {
    paint();
    onSeek?.(t);
  });
  // biome-ignore lint/correctness/useExhaustiveDependencies: paint reads refs only
  useEffect(() => {
    const v = video.current;
    if (!v) return;
    let f = 0;
    const tick = () => {
      paint();
      f = requestAnimationFrame(tick);
    };
    const run = () => {
      cancelAnimationFrame(f);
      f = requestAnimationFrame(tick);
    };
    const stop = () => {
      cancelAnimationFrame(f);
      paint();
    };
    const length = () => {
      setDur(Number.isFinite(v.duration) ? v.duration : 0);
      paint();
    };
    const on: Record<string, () => void> = {
      play: run,
      pause: stop,
      ended: stop,
      seeked: paint,
      timeupdate: paint,
      loadedmetadata: length,
      durationchange: length,
    };
    for (const [ev, fn] of Object.entries(on)) v.addEventListener(ev, fn);
    length();
    if (!v.paused) run();
    return () => {
      cancelAnimationFrame(f);
      for (const [ev, fn] of Object.entries(on)) v.removeEventListener(ev, fn);
    };
  }, [video]);
  // the time under the pointer: the tip and the faint fill up to it
  const aim = (clientX: number) => {
    const r = root.current?.getBoundingClientRect();
    const t = tip.current;
    if (!r?.width || !t || !dur) return;
    const p = Math.min(1, Math.max(0, (clientX - r.left) / r.width));
    t.textContent = videoClock(p * dur);
    // kept inside the track: the still clips what hangs out
    const half = t.offsetWidth / 2;
    t.style.transform = `translateX(${Math.min(r.width - half, Math.max(half, p * r.width)) - half}px)`;
    if (hover.current) hover.current.style.transform = `scaleX(${p})`;
  };
  const at = (x: number) => `${dur ? (Math.min(Math.max(x, 0), dur) / dur) * 100 : 0}%`;
  const look = TRACK[tone];
  return (
    <div
      ref={root}
      role="slider"
      tabIndex={0}
      aria-label={label}
      aria-valuemin={0}
      aria-valuemax={Math.round(dur)}
      aria-valuenow={0}
      aria-valuetext="0:00"
      data-drag={drag || undefined}
      className={cx(
        "group/seek relative flex min-w-10 cursor-pointer items-center outline-none",
        tone === "over" &&
          "focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-white",
        look.root,
        className,
      )}
      {...seek}
      onPointerMove={(e) => {
        seek.onPointerMove?.(e);
        aim(e.clientX);
      }}
    >
      <span
        className={cx(
          "relative block w-full overflow-hidden rounded-full outline-offset-4",
          look.rail,
          // thin at rest, full under the pointer: a transform, not a height
          tone === "over" &&
            "scale-y-50 transition-transform duration-120 ease-(--ui-ease) group-hover/seek:scale-y-100 group-focus-visible/seek:scale-y-100 group-data-drag/seek:scale-y-100 motion-reduce:transition-none",
        )}
      >
        <span
          ref={hover}
          className={cx(
            "absolute inset-0 origin-left opacity-0 group-hover/seek:opacity-100",
            look.hover,
          )}
          style={{ transform: "scaleX(0)" }}
        />
        <span
          ref={fill}
          className={cx("absolute inset-0 origin-left", look.fill)}
          style={{ transform: "scaleX(0)" }}
        />
      </span>
      {marks.length > 0 && (
        // over the rail, unclipped: a mark stands a little taller than the track
        <span className="absolute inset-x-0 top-1/2 h-1.5 -translate-y-1/2">
          {marks.map((m) => (
            // not a button: no control inside the slider (axe nested-interactive)
            <span
              key={m.id}
              data-start={m.start}
              className={cx(
                "absolute -inset-y-0.5 min-w-1.5 cursor-pointer rounded-full",
                m.live
                  ? "min-w-1 bg-(--ui-live) opacity-55"
                  : m.tone
                    ? MARK[m.tone]
                    : "bg-(--ui-link)",
              )}
              style={{ left: at(m.start), width: `calc(${at(m.end ?? m.start)} - ${at(m.start)})` }}
            />
          ))}
        </span>
      )}
      {/* spans the track, moved by its own width: the knob rides a transform */}
      <span
        ref={knob}
        aria-hidden="true"
        className="pointer-events-none absolute inset-0"
        style={{ transform: "translateX(0%)" }}
      >
        <span
          className={cx(
            "absolute top-1/2 left-0 size-3 -translate-x-1/2 -translate-y-1/2 rounded-full transition-[opacity,scale] duration-120 ease-(--ui-ease) motion-reduce:transition-none",
            look.knob,
            drag
              ? "opacity-100"
              : "scale-50 opacity-0 group-hover/seek:scale-100 group-hover/seek:opacity-100 group-focus-visible/seek:scale-100 group-focus-visible/seek:opacity-100",
          )}
        />
      </span>
      <span
        ref={tip}
        aria-hidden="true"
        className={cx(
          "pointer-events-none absolute bottom-full left-0 mb-1.5 rounded-[5px] px-1.5 py-0.5 text-[11px] font-medium whitespace-nowrap tabular-nums opacity-0 transition-opacity duration-120 group-hover/seek:opacity-100 group-data-drag/seek:opacity-100 pointer-coarse:hidden",
          look.tip,
        )}
      />
    </div>
  );
}
/** The glass play mark over a still (put in a `group` button): one look for every sample. */
export const PLAY_MARK =
  "flex size-14 items-center justify-center rounded-full bg-black/30 text-white shadow-[0_2px_12px_rgb(0_0_0/0.25)] ring-1 ring-white/35 backdrop-blur-md transition-[background-color,scale] duration-150 ease-(--ui-ease) group-hover:scale-102 group-hover:bg-black/45 group-focus-visible:outline-2 group-focus-visible:outline-offset-2 group-focus-visible:outline-(--ui-focus) group-active:scale-95 motion-reduce:transition-none";
/** The same mark, small: a play button in a tile's corner (44 px under touch). */
export const PLAY_MARK_DENSE =
  "relative flex size-8 items-center justify-center rounded-full bg-black/55 text-white shadow-[0_2px_8px_rgb(0_0_0/0.25)] ring-1 ring-white/35 backdrop-blur-md transition-[background-color,scale] duration-150 ease-(--ui-ease) group-hover:bg-black/70 group-focus-visible:outline-2 group-focus-visible:outline-offset-2 group-focus-visible:outline-(--ui-focus) group-active:scale-95 pointer-coarse:size-11 motion-reduce:transition-none";
/** Tallest a frame grows outside full screen. */
const VIDEO_MAX_H = "min(70dvh, 44rem)";
/** A bar button: the kit's quiet icon button. */
export const VIDEO_BUTTON =
  "inline-flex size-8 shrink-0 cursor-pointer items-center justify-center rounded-(--ui-radius) border-0 bg-transparent text-(--ui-ink-2) transition-colors hover:bg-(--ui-hover) hover:text-(--ui-ink) aria-pressed:bg-(--ui-accent-wash) aria-pressed:text-(--ui-active) pointer-coarse:size-11";

export function Video({
  src,
  poster,
  marks = [],
  tools,
  frame,
  locked = false,
  className,
  ref,
  onTime,
  startAt,
  quiet,
  onQuiet,
}: {
  src: string;
  poster?: string | null | undefined;
  marks?: readonly VideoMark[];
  /** The caller's buttons, between the scrubber and sound (use `VIDEO_BUTTON`). */
  tools?: ReactNode;
  /** Layers over the frame (boxes, a cover), under the round play. */
  frame?: ReactNode;
  /** The frame takes the pointer (a box is drawn): no play on a click there; the bar still works. */
  locked?: boolean;
  className?: string;
  ref?: Ref<HTMLVideoElement>;
  onTime?: (t: number) => void;
  /** Where to open: a clip carried in from elsewhere, playing on if it was (a refused play lands paused). Read once. */
  startAt?: { t: number; play: boolean } | null | undefined;
  /** Sound off, held by the caller (a batch's one switch). Left out: the clip's own. */
  quiet?: boolean | undefined;
  onQuiet?: ((quiet: boolean) => void) | undefined;
}) {
  const video = useRef<HTMLVideoElement>(null);
  const box = useRef<HTMLDivElement>(null);
  // set before any caller effect reads it
  useImperativeHandle(ref, () => video.current as HTMLVideoElement, []);
  const [playing, setPlaying] = useState(false);
  const [started, setStarted] = useState(false);
  const [t, setT] = useState(0);
  const [dur, setDur] = useState(0);
  const [own, setOwn] = useState(false);
  const muted = onQuiet ? !!quiet : own;
  const [full, setFull] = useState(false);
  const start = useRef(startAt);
  // the clip's own w/h: no bars; 16:9 until metadata
  const [ratio, setRatio] = useState(16 / 9);

  useEffect(() => {
    const on = () => setFull(document.fullscreenElement === box.current);
    document.addEventListener("fullscreenchange", on);
    return () => document.removeEventListener("fullscreenchange", on);
  }, []);

  const toggle = () => {
    const v = video.current;
    if (!v) return;
    if (v.paused) void v.play().catch(() => {});
    else v.pause();
  };
  const time = (e: { currentTarget: HTMLVideoElement }) => {
    setT(e.currentTarget.currentTime);
    onTime?.(e.currentTarget.currentTime);
  };

  return (
    <div
      ref={box}
      className={cx(
        "mx-auto flex w-full min-w-0 flex-col",
        full && "bg-(--ui-paper) p-3",
        className,
      )}
      // height cap: a tall clip narrows, never past the bar's room
      style={full ? undefined : { maxWidth: `max(20rem, calc(${VIDEO_MAX_H} * ${ratio}))` }}
    >
      <div
        className={cx(
          // fill shows only before the first frame or poster paints
          "relative overflow-hidden rounded-(--ui-radius)",
          full ? "min-h-0 flex-1" : "bg-(--ui-fill)",
        )}
        style={full ? undefined : { aspectRatio: ratio }}
      >
        {/* biome-ignore lint/a11y/useMediaCaption: our own drafts and clips, no captions yet */}
        <video
          ref={video}
          src={src}
          poster={poster ?? undefined}
          playsInline
          preload="metadata"
          className="block size-full object-contain"
          onClick={locked ? undefined : toggle}
          onPlay={() => {
            setPlaying(true);
            setStarted(true);
          }}
          onPause={() => setPlaying(false)}
          onVolumeChange={(e) => setOwn(e.currentTarget.muted)}
          onLoadedMetadata={(e) => {
            const v = e.currentTarget;
            setDur(v.duration);
            if (v.videoWidth && v.videoHeight) setRatio(v.videoWidth / v.videoHeight);
            const from = start.current;
            start.current = null;
            if (from) {
              v.currentTime = Math.min(from.t, v.duration);
              // the caller's switch holds before the first sound
              if (onQuiet) v.muted = !!quiet;
              if (from.play) void v.play().catch(() => {});
            }
          }}
          onTimeUpdate={time}
          onSeeked={time}
        />
        {frame}
        {!started && !locked && (
          <button
            type="button"
            aria-label="Play"
            onClick={toggle}
            className="group absolute top-1/2 left-1/2 -translate-x-1/2 -translate-y-1/2 cursor-pointer rounded-full border-0 bg-transparent p-0 outline-none"
          >
            <span className={PLAY_MARK}>
              <Icon name="play" size={22} className="translate-x-px" />
            </span>
          </button>
        )}
      </div>
      <div className="flex min-w-0 items-center gap-0.5 pt-1">
        <button
          type="button"
          className={VIDEO_BUTTON}
          onClick={toggle}
          {...tipProps(playing ? "Pause" : "Play", { as: "name" })}
        >
          <Icon name={playing ? "pause" : "play"} size={15} />
        </button>
        <span className="shrink-0 px-1 text-[12px] text-(--ui-ink-2) tabular-nums">
          {videoClock(t)} / {videoClock(dur)}
        </span>
        <SeekTrack video={video} label="Seek" marks={marks} onSeek={setT} className="mx-3 flex-1" />
        {tools}
        <button
          type="button"
          className={VIDEO_BUTTON}
          onClick={() => {
            if (onQuiet) onQuiet(!muted);
            else if (video.current) video.current.muted = !video.current.muted;
          }}
          {...tipProps(muted ? "Sound on" : "Mute", { as: "name" })}
        >
          <Icon name={muted ? "muted" : "sound"} size={16} />
        </button>
        <button
          type="button"
          className={VIDEO_BUTTON}
          onClick={() =>
            full
              ? void document.exitFullscreen().catch(() => {})
              : void box.current?.requestFullscreen().catch(() => {})
          }
          {...tipProps(full ? "Leave full screen" : "Full screen", { as: "name" })}
        >
          <Icon name={full ? "shrink" : "expand"} size={15} />
        </button>
      </div>
    </div>
  );
}
