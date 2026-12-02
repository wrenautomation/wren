/**
 * Cuts of one footage, played in step (designs/2026-11-05-variants.md, Sync). The video you touch
 * leads; the rest follow, muted. "Same moment" maps through each cut's footage spans, so a
 * follower that dropped the moment waits under "Cut here". "Same clock" matches seconds.
 * No library does leader/follower sync over native <video>, so this is small and ours.
 */

import { type Span, toPlay, toSource } from "@william_jin/vireo/sync";
import { cx } from "@wren/ui";
import {
  createContext,
  type RefObject,
  useContext,
  useEffect,
  useRef,
  useState,
  useSyncExternalStore,
} from "react";

export type SyncMode = "off" | "moment" | "clock";

interface Member {
  video: HTMLVideoElement;
  spans: readonly Span[] | null;
  setCut: (cut: boolean) => void;
  cut: boolean;
}
type Ev = "play" | "pause" | "seeked";
type PlayEv = "play" | "pause";

/** Drift we let ride before a seek: under it a seek costs more than it fixes. */
const DRIFT_S = 0.15;

export class Together {
  mode: SyncMode = "off";
  private members = new Map<number, Member>();
  private leader: number | null = null;
  /** Events our own play/pause will fire: skipped, so a follower never takes the lead. */
  private ours = new Map<HTMLVideoElement, Record<PlayEv, number>>();
  /** Followers with our seek in flight. Not a count: a newer seek cuts off the old one, and only the last fires "seeked". A person's seek goes through take(), so any "seeked" here is ours. */
  private seeks = new Set<HTMLVideoElement>();
  private frame = 0;
  /** Sound off for the batch: one switch, as on a feed. Followers stay muted either way. */
  quiet = false;
  private quiets = new Set<() => void>();
  private heads = new Set<(src: number | null) => void>();

  setMode(mode: SyncMode) {
    if (mode === this.mode) return;
    this.mode = mode;
    if (mode === "off") {
      cancelAnimationFrame(this.frame);
      this.seeks.clear();
      for (const [id, m] of this.members) {
        m.video.muted = this.quiet;
        this.markCut(m, false);
        // apart: only the leader keeps playing
        if (id !== this.leader && !m.video.paused) this.act(m.video, "pause");
      }
      this.emit();
      return;
    }
    this.leader ??= this.members.keys().next().value ?? null;
    this.alignAll();
  }

  join(
    id: number,
    video: HTMLVideoElement,
    spans: readonly Span[] | null,
    setCut: Member["setCut"],
  ) {
    const m: Member = { video, spans, setCut, cut: false };
    this.members.set(id, m);
    if (this.mode === "off") video.muted = this.quiet;
    const on = (ev: Ev) => () => {
      if (ev === "seeked") {
        // no time match: a low-fps clip lands a frame off our target
        if (this.seeks.delete(video)) return;
      } else {
        const mine = this.ours.get(video);
        if (mine && mine[ev] > 0) {
          mine[ev] -= 1;
          return;
        }
      }
      if (this.mode === "off") {
        // apart: one plays at a time
        if (ev === "play")
          for (const [other, o] of this.members)
            if (other !== id && !o.video.paused) this.act(o.video, "pause");
        return;
      }
      this.leader = id;
      this.alignAll();
      if (ev === "play") this.run();
    };
    const handlers = { play: on("play"), pause: on("pause"), seeked: on("seeked") };
    for (const [ev, fn] of Object.entries(handlers)) video.addEventListener(ev, fn);
    if (this.mode !== "off") this.alignAll();
    return () => {
      for (const [ev, fn] of Object.entries(handlers)) video.removeEventListener(ev, fn);
      this.members.delete(id);
      this.ours.delete(video);
      this.seeks.delete(video);
      if (this.leader === id) this.leader = null;
    };
  }

  /** A person moved this clip: it leads, and the rest align to it now. */
  take(id: number) {
    const m = this.members.get(id);
    if (this.mode === "off" || !m) return;
    // his seek replaces ours: its "seeked" is his
    this.seeks.delete(m.video);
    this.leader = id;
    this.alignAll();
  }

  setQuiet(quiet: boolean) {
    this.quiet = quiet;
    for (const [id, m] of this.members)
      if (this.mode === "off" || id === this.leader) m.video.muted = quiet;
    for (const fn of this.quiets) fn();
  }

  /** useSyncExternalStore's subscribe */
  onQuiet = (fn: () => void) => {
    this.quiets.add(fn);
    return () => void this.quiets.delete(fn);
  };

  /** Playhead on the footage: lanes draw it each frame without a React render. */
  onHead(fn: (src: number | null) => void) {
    this.heads.add(fn);
    fn(this.sourceNow());
    return () => void this.heads.delete(fn);
  }

  /** Lanes: jump the leader to a footage moment (or the next one it keeps). */
  seekSource(src: number) {
    const lead = this.lead();
    if (!lead?.spans) return;
    const t = toPlay(lead.spans, src) ?? firstAfter(lead.spans, src);
    if (t == null) return;
    lead.video.currentTime = t;
  }

  private lead() {
    return this.leader == null ? undefined : this.members.get(this.leader);
  }

  private sourceNow(): number | null {
    const lead = this.lead();
    if (!lead) return null;
    return lead.spans ? toSource(lead.spans, lead.video.currentTime) : lead.video.currentTime;
  }

  private emit() {
    const src = this.mode === "off" ? null : this.sourceNow();
    for (const fn of this.heads) fn(src);
  }

  private run() {
    cancelAnimationFrame(this.frame);
    const tick = () => {
      if (this.mode === "off") return;
      this.alignAll();
      if (!this.lead()?.video.paused) this.frame = requestAnimationFrame(tick);
    };
    this.frame = requestAnimationFrame(tick);
  }

  private alignAll() {
    const lead = this.lead();
    if (!lead) return;
    lead.video.muted = this.quiet;
    this.markCut(lead, false);
    for (const [id, m] of this.members) if (id !== this.leader) this.align(lead, m);
    this.emit();
  }

  private align(lead: Member, m: Member) {
    const v = m.video;
    v.muted = true;
    const t =
      this.mode === "moment" && lead.spans && m.spans
        ? toPlay(m.spans, toSource(lead.spans, lead.video.currentTime))
        : Number.isFinite(v.duration) && lead.video.currentTime >= v.duration
          ? null
          : lead.video.currentTime;
    if (t == null) {
      this.markCut(m, true);
      if (!v.paused) this.act(v, "pause");
      return;
    }
    this.markCut(m, false);
    if (Math.abs(v.currentTime - t) > DRIFT_S) {
      this.seeks.add(v);
      v.currentTime = t;
    }
    if (lead.video.paused && !v.paused) this.act(v, "pause");
    if (!lead.video.paused && v.paused) this.act(v, "play");
  }

  private act(v: HTMLVideoElement, ev: "play" | "pause") {
    this.expect(v, ev);
    if (ev === "pause") return v.pause();
    v.play().catch(() => {
      const mine = this.ours.get(v);
      if (mine && mine.play > 0) mine.play -= 1;
    });
  }

  private expect(v: HTMLVideoElement, ev: PlayEv) {
    const mine = this.ours.get(v) ?? { play: 0, pause: 0 };
    mine[ev] += 1;
    this.ours.set(v, mine);
  }

  private markCut(m: Member, cut: boolean) {
    if (m.cut === cut) return;
    m.cut = cut;
    m.setCut(cut);
  }
}

/** Play time of the first kept moment after `src`; null when none is left. */
function firstAfter(spans: readonly Span[], src: number): number | null {
  let best: { s: number; t: number } | null = null;
  let at = 0;
  for (const p of spans) {
    if (p.s >= src && (!best || p.s < best.s)) best = { s: p.s, t: at };
    at += p.e - p.s;
  }
  return best?.t ?? null;
}

const TogetherCtx = createContext<Together | null>(null);
export const TogetherProvider = TogetherCtx.Provider;

const NO_SUB = () => () => {};

/**
 * Joins a video to the batch's group. `cut`: its cut dropped the leader's moment. `lead`: a person
 * moved it, so it leads now. `quiet`: the batch's sound switch (no group: this clip's own).
 */
export function useTogether(
  id: number,
  ref: RefObject<HTMLVideoElement | null>,
  spans: readonly Span[] | null,
): { cut: boolean; lead: () => void; quiet: boolean; setQuiet: (q: boolean) => void } {
  const group = useContext(TogetherCtx);
  const [cut, setCut] = useState(false);
  const [own, setOwn] = useState(false);
  const shared = useSyncExternalStore(group?.onQuiet ?? NO_SUB, () => group?.quiet ?? false);
  useEffect(() => {
    const v = ref.current;
    if (!group || !v) return;
    return group.join(id, v, spans, setCut);
  }, [group, id, ref, spans]);
  return {
    cut,
    lead: () => group?.take(id),
    quiet: group ? shared : own,
    setQuiet: (q) => {
      if (group) return group.setQuiet(q);
      if (ref.current) ref.current.muted = q;
      setOwn(q);
    },
  };
}

/**
 * What each cut keeps of the footage, one lane per cut, with the leader's playhead. Tap a lane to
 * send every cut to that moment.
 */
export function FootageLanes({
  group,
  cuts,
  length,
}: {
  group: Together;
  cuts: { n: number; spans: readonly Span[] }[];
  length: number;
}) {
  const head = useRef<HTMLDivElement>(null);
  useEffect(
    () =>
      group.onHead((src) => {
        const el = head.current;
        if (!el) return;
        el.style.opacity = src == null ? "0" : "1";
        el.style.left = `${((src ?? 0) / length) * 100}%`;
      }),
    [group, length],
  );
  return (
    <div className="flex flex-col gap-1">
      <div className="flex gap-2">
        <div className="w-7 shrink-0" />
        <div className="flex flex-1 justify-between text-[11px] text-(--ui-ink-3)">
          <span>Footage 0:00</span>
          <span>{fmt(length)}</span>
        </div>
      </div>
      <div className="flex gap-2">
        <div className="flex w-7 shrink-0 flex-col gap-1.5">
          {cuts.map((c) => (
            <span key={c.n} className="h-3 text-[11px] leading-3 font-semibold text-(--ui-ink-3)">
              #{c.n}
            </span>
          ))}
        </div>
        <button
          type="button"
          aria-label="Go to this moment in every cut"
          className="relative flex flex-1 cursor-pointer flex-col gap-1.5"
          onClick={(e) => {
            const r = e.currentTarget.getBoundingClientRect();
            group.seekSource(((e.clientX - r.left) / r.width) * length);
          }}
        >
          {cuts.map((c) => (
            <span key={c.n} className="relative block h-3 w-full rounded-full bg-(--ui-tile)">
              {c.spans.map((p) => (
                <span
                  key={`${p.s}-${p.e}`}
                  className={cx("absolute top-0 block h-3 rounded-full bg-(--ui-active)")}
                  style={{
                    left: `${(p.s / length) * 100}%`,
                    width: `${((p.e - p.s) / length) * 100}%`,
                  }}
                />
              ))}
            </span>
          ))}
          <span
            ref={head}
            className="pointer-events-none absolute -top-1 -bottom-1 w-0.5 -translate-x-1/2 rounded-full bg-(--ui-ink) opacity-0"
          />
        </button>
      </div>
    </div>
  );
}

const fmt = (s: number) => `${Math.floor(s / 60)}:${String(Math.round(s % 60)).padStart(2, "0")}`;
