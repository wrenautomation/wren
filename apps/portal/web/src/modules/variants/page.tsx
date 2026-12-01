/**
 * Variants, its own app (designs/2026-11-05-variants.md). `MarkBatch`: one open batch, blind, as
 * poster tiles (`./batch-grid.tsx`); a score, notes on a line, a region or a moment, then Hand
 * to Vireo: the batch closes and the side chat takes a turn that points at it (`agent/drive.ts`).
 * Batches: `./batches.tsx`, the open ones marked there. A subject whole (`SubjectDetail`): its
 * tree, good rate, guides under test; Explorer › Vireo opens it. The agent writes through `wren variants`; these pages only judge.
 */

import { Button, cx, handToChat, LoadFailed, Seg, Tag, Textarea, useEdit, useSeen } from "@wren/ui";
import { type ReactNode, useEffect, useState } from "react";
import { call } from "../../api.js";
import { useCall } from "../../load.js";
import { BatchBoard, NoteList, type Patch, TILE, useMarks, ZoneChip } from "./batch-grid.js";
import { SubjectBoard } from "./board.js";
import { type Live, LiveView } from "./live.js";
import { type Anchor, type Kind, NoteStrip, pct, type Sample, SampleBody } from "./marks.js";
import { ScoreBar } from "./score.js";
import { SubjectTree, type TreeSteer } from "./tree.js";
import { TreeGhost } from "./tree-ghost.js";

export const TALLY = ["amazing", "good", "okay", "bad"] as const;
export interface Open {
  batch: { id: number; n: number; title: string | null; createdAt: string; note: string | null };
  subject: { id: number; slug: string; name: string; kind: Kind; brief: string | null };
  samples: Sample[];
}
interface SubjectRow {
  id: number;
  slug: string;
  name: string;
  kind: Kind;
  brief: string | null;
  state: string;
  samples: number;
  kept: number;
  toPick: number;
}
interface Effect {
  with: { good: number; n: number };
  without: { good: number; n: number };
  diff: number | null;
  early: boolean;
}
interface Guide {
  id: number;
  text: string;
  source: string;
  state: "testing" | "locked" | "dropped";
  subjectId: number | null;
  kind: Kind | null;
  decidedAt?: string | null;
  effect: Effect;
}
export interface SubjectView {
  subject: SubjectRow;
  guides: Guide[];
  batches: {
    id: number;
    why: string;
    note: string | null;
    state: string;
    createdAt: string;
    closedAt?: string | null;
    goodRate: number | null;
    samples: (Sample & {
      change: string | null;
      name?: string | null;
      parents?: { id: number; took: string | null }[];
    })[];
  }[];
  leaders: { sample: number; strength: number; se: number }[];
  live?: Live;
  steers?: TreeSteer[];
  pruned?: number[];
}

/** One open batch to mark, blind; Hand to Vireo closes it. */
export function MarkBatch({
  open,
  patch,
  onSent,
  head,
}: {
  open: Open;
  patch: Patch;
  onSent: () => void;
  /** the batch page's head card words */
  head: ReactNode;
}) {
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const judged = open.samples.filter((s) => s.verdict).length;
  const tally = TALLY.map((t) => [t, open.samples.filter((s) => s.verdict === t).length] as const)
    .filter(([, n]) => n)
    .map(([t, n]) => `${n} ${t}`)
    .join(", ");
  useSeen("record", {
    label: `Batch ${open.subject.slug}:${open.batch.n}`,
    icon: "page",
    text: `${open.subject.slug} (${open.subject.kind}), batch ${open.subject.slug}:${open.batch.n} (id ${open.batch.id}), ${judged} of ${open.samples.length} marked`,
  });
  const anyGood = open.samples.some((s) => s.verdict === "amazing" || s.verdict === "good");
  /** none = "None of these": every unmarked sample bad, then close, in one action */
  const send = async (none = false) => {
    setBusy(true);
    setErr(null);
    try {
      if (none) {
        const rest = open.samples.filter((s) => !s.verdict);
        await Promise.all(
          rest.map((s) => call("variants/judge", { sample: s.id, verdict: "bad" })),
        );
        for (const s of rest) patch(s.id, (x) => ({ ...x, score: 2, verdict: "bad" }));
      }
      // the calls and notes are records; the chat gets one line that points at them
      await call("variants/close", { batch: open.batch.id, note: null });
      // first line = the chat's title
      handToChat(
        none
          ? `Batch ${open.batch.n} of ${open.subject.slug}${open.batch.title ? `: ${open.batch.title}` : ""}\nNone of these: all ${open.samples.length} marked bad and closed. Read my notes, then tell me what you see.`
          : `Batch ${open.batch.n} of ${open.subject.slug}${open.batch.title ? `: ${open.batch.title}` : ""}\nMarked and closed: ${tally || "no calls"}${judged < open.samples.length ? `, ${open.samples.length - judged} unmarked` : ""}. Read my calls and notes, then tell me what you see.`,
      );
      onSent();
    } catch (e) {
      setErr(String((e as Error).message ?? e));
    } finally {
      setBusy(false);
    }
  };
  return (
    <BatchBoard
      kind={open.subject.kind}
      samples={open.samples}
      patch={patch}
      crumb={`Batch ${open.batch.n}`}
      subject={open.subject.name}
      head={head}
      cards={<TextCards samples={open.samples} patch={patch} />}
      foot={
        <div
          className={cx(
            TILE,
            "flex flex-col gap-2 px-4 py-3 @min-[720px]/main:sticky @min-[720px]/main:bottom-3 @min-[720px]/main:z-10 @min-[720px]/main:flex-row @min-[720px]/main:items-center @min-[720px]/main:justify-end @min-[720px]/main:pr-16",
          )}
        >
          <span className="text-[12.5px] text-(--ui-ink-2) @min-[720px]/main:mr-auto">
            Your guide for the next batch goes in the chat.
          </span>
          <div className="flex items-center gap-3">
            <span className="text-[12.5px] whitespace-nowrap text-(--ui-ink-3) tabular-nums">
              {judged} of {open.samples.length} marked
            </span>
            {!anyGood && (
              <Button tone="quiet" onClick={() => send(true)} disabled={busy}>
                None of these
              </Button>
            )}
            <Button
              tone="primary"
              icon="send"
              onClick={() => send()}
              disabled={busy || judged === 0}
            >
              Hand to Vireo
            </Button>
          </div>
          {err && <div className="text-[12px] text-(--ui-bad)">{err}</div>}
        </div>
      }
    />
  );
}

/** A text batch: each sample whole on its card (no poster to tile); a line takes a note. */
export function TextCards({
  samples,
  patch,
  closed,
}: {
  samples: (Sample & { change?: string | null })[];
  patch: Patch;
  /** read only; blind: no ideas */
  closed?: { blind: boolean };
}) {
  return (
    <div className="grid grid-cols-1 gap-3 @min-[720px]/main:grid-cols-2 @min-[1100px]/main:grid-cols-3">
      {samples.map((s, i) => (
        <TextCard
          key={s.id}
          n={i + 1}
          sample={s}
          patch={patch}
          closed={closed && { change: closed.blind ? null : (s.change ?? null) }}
        />
      ))}
    </div>
  );
}

function TextCard({
  n,
  sample,
  patch,
  closed,
}: {
  n: number;
  sample: Sample;
  patch: Patch;
  /** A closed batch's sample: his call and notes read only, with the idea it tested. */
  closed?: { change: string | null } | undefined;
}) {
  const [pending, setPending] = useState<{ anchor: Anchor | null } | null>(null);
  const m = useMarks(sample, patch);
  return (
    <article className={cx(TILE, "flex min-w-0 flex-col gap-3 p-3")}>
      <div className="flex flex-wrap items-center gap-2">
        {/* number + name: one header; a long name wraps under itself, Keep wraps below */}
        <span className="flex min-w-0 flex-[1_1_14rem] items-baseline gap-2">
          <span className="text-[12px] font-semibold whitespace-nowrap text-(--ui-ink-2) tabular-nums">
            #{n}
          </span>
          {sample.name && (
            <span className="min-w-0 text-[14px]/[1.35] font-semibold wrap-anywhere text-(--ui-ink)">
              {sample.name}
            </span>
          )}
        </span>
        {!closed && (
          <Button size="dense" tone="quiet" icon="pin" onClick={m.keep}>
            {sample.keptAt ? "Kept" : "Keep"}
          </Button>
        )}
      </div>
      {closed?.change && (
        <p className="m-0 text-[13px] text-(--ui-ink-2)">
          <span className="text-(--ui-ink-3)">Tested: </span>
          {closed.change}
        </p>
      )}
      <SampleBody
        kind="text"
        sample={sample}
        boxing={false}
        pending={pending?.anchor ?? null}
        onAnchor={(anchor) => !closed && setPending({ anchor })}
      />
      {pending && (
        <NoteStrip
          anchor={pending.anchor}
          onSave={(tone, text) => {
            const anchor = pending.anchor;
            setPending(null);
            void m.note(anchor, tone, text);
          }}
          onCancel={() => setPending(null)}
        />
      )}
      <NoteList notes={sample.notes} onRemove={closed ? undefined : m.unnote} />
      {closed ? (
        <div className="mt-auto flex">
          <ZoneChip sample={sample} />
        </div>
      ) : (
        <div className="mt-auto flex flex-wrap items-start gap-2">
          <ScoreBar score={sample.score} onScore={m.judge} />
          <Button
            size="dense"
            tone="quiet"
            icon="note"
            onClick={() => setPending({ anchor: null })}
          >
            Note
          </Button>
        </div>
      )}
      {m.err && <div className="text-[12px] text-(--ui-bad)">{m.err}</div>}
    </article>
  );
}

/** One subject whole, opened from Explorer › Vireo (WA-1373): its tree, live numbers, guides. */
const SUBJECT_VIEWS = [
  { value: "board", label: "Board" },
  { value: "tree", label: "Tree" },
] as const;

export function SubjectDetail({
  id,
  params,
  onBack,
  back,
}: {
  id: number;
  params: URLSearchParams;
  onBack: () => void;
  /** the back button's label: where it returns to */
  back: string;
}) {
  const got = useCall(`variants-subject:${id}`, () =>
    call<SubjectView>("variants/subject", { id }),
  );
  const tip = useEdit(`variants:subject:${id}:tip`, "");
  const [guides, setGuides] = useState<Guide[]>([]);
  const [view, setView] = useState<"tree" | "board">(
    params.get("show") === "board" ? "board" : "tree",
  );
  useEffect(() => setGuides(got.data?.guides ?? []), [got.data]);
  if (got.error && !got.data) return <LoadFailed error={got.error} onRetry={got.retry} />;
  if (!got.data) return <TreeGhost />;
  const v = got.data;
  const setState = (g: Guide, state: Guide["state"]) => {
    setGuides((gs) => gs.map((x) => (x.id === g.id ? { ...x, state } : x)));
    void call("variants/setGuide", { id: g.id, state });
  };
  const add = async () => {
    const text = tip.value.trim();
    if (!text) return;
    const row = await call<Guide>("variants/guide", { text, subject: v.subject.id });
    setGuides((gs) => [
      ...gs,
      {
        ...row,
        effect: { with: { good: 0, n: 0 }, without: { good: 0, n: 0 }, diff: null, early: true },
      },
    ]);
    tip.saved();
  };
  return (
    <div className="vt-in flex flex-col gap-6">
      <div className="flex flex-col gap-1">
        <div>
          <Button size="dense" tone="quiet" icon="left" onClick={onBack}>
            {back}
          </Button>
        </div>
        <div className="flex flex-wrap items-center gap-x-2.5 gap-y-2">
          <h2 className="m-0 text-[22px]/[1.2] font-bold tracking-[-0.01em] text-(--ui-ink)">
            {v.subject.name}
          </h2>
          <Tag>Vireo</Tag>
          <span className="text-[13px] text-(--ui-ink-3) capitalize">{v.subject.kind}</span>
        </div>
        {v.subject.brief && (
          <p className="m-0 max-w-[70ch] text-[13px] text-(--ui-ink-2)">{v.subject.brief}</p>
        )}
      </div>
      <Seg
        dense
        label="Show"
        items={SUBJECT_VIEWS}
        value={view}
        onChange={setView}
        className="self-start"
      />
      {view === "board" ? (
        <SubjectBoard subject={v.subject.id} />
      ) : (
        <SubjectTree
          subject={v.subject}
          batches={v.batches}
          guides={guides}
          params={params}
          steers={v.steers ?? []}
          pruned={v.pruned}
          onSteered={got.retry}
        />
      )}
      {v.live && v.live.rows.length > 0 && <LiveView live={v.live} picks={v} />}
      <section className="flex flex-col gap-2">
        <h3 className="m-0 text-[13px] font-semibold text-(--ui-ink-2)">Guides</h3>
        {guides.map((g) => (
          <div
            key={g.id}
            className={cx(
              "flex flex-wrap items-center gap-2 border-b border-(--ui-hair) py-2",
              g.state === "dropped" && "opacity-50",
            )}
          >
            <span className="min-w-0 flex-1 text-[13px] wrap-anywhere text-(--ui-ink)">
              {g.text}
              <span className="block text-[12px] text-(--ui-ink-3)">
                {g.state === "locked"
                  ? "Locked rule"
                  : g.state === "dropped"
                    ? "Dropped"
                    : "Testing"}
                {" · "}
                {g.effect.early
                  ? `too early (${g.effect.with.n + g.effect.without.n} judged)`
                  : `good ${pct(g.effect.with.good / Math.max(1, g.effect.with.n))} with, ${pct(g.effect.without.good / Math.max(1, g.effect.without.n))} without`}
              </span>
            </span>
            {g.state !== "locked" && (
              <Button size="dense" onClick={() => setState(g, "locked")}>
                Lock
              </Button>
            )}
            {g.state !== "dropped" && (
              <Button size="dense" tone="quiet" onClick={() => setState(g, "dropped")}>
                Drop
              </Button>
            )}
          </div>
        ))}
        <div className="flex gap-2">
          <Textarea
            rows={1}
            {...tip.field}
            placeholder="A tip to test on this subject"
            className="flex-1"
          />
          <Button onClick={add} disabled={!tip.value.trim()}>
            Add tip
          </Button>
        </div>
      </section>
    </div>
  );
}

/** Open batches, for the Batches tab's badge. */
export const openBatches = async (): Promise<number> =>
  (await call<Open[]>("variants/queue", {}).catch(() => [])).length;
