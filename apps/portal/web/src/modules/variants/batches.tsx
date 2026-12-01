/**
 * Variants › Batches (vireo D11; designs/2026-11-26-batches-actions.md): the list is the shared
 * records list over `variants.batch` (cards, tabs, Filter, picks, Close and Rename); one batch
 * whole at `?b=<subject>:<n>` or `?batch=<id>` (a card's click). A closed batch: every call, notes
 * and the idea each sample tested, read only. An open batch: blind, only his own marks, then
 * handed to Vireo.
 */
import {
  type Action,
  Button,
  cx,
  Empty,
  Icon,
  IconButton,
  LoadFailed,
  Loading,
  PAGE_TITLE,
  said,
  say,
  typing,
  useSeen,
} from "@wren/ui";
import { Popover, PopoverContent, PopoverTrigger } from "@wren/ui/components/ui/popover";
import { type ReactNode, useEffect, useMemo, useRef, useState } from "react";
import { call } from "../../api.js";
import { readCall, useCall } from "../../load.js";
import type { ListPage, PageProps } from "../../module.js";
import { TemplatePage } from "../../records.js";
import { href, navigate } from "../../route.js";
import { wholeHref } from "../explorer/href.js";
import { dayLabel } from "../work/bits.js";
import { BatchBoard, type Patch, TILE } from "./batch-grid.js";
import { type Kind, pct, type Sample } from "./marks.js";
import { CompareCards, MarkBatch, type Open, TALLY } from "./page.js";
import { Rename } from "./rename.js";
import { VERDICT_ON } from "./score.js";

type Verdict = NonNullable<Sample["verdict"]>;
type Counts = Record<Verdict | "unmarked", number>;
interface Subject {
  id: number;
  slug: string;
  name: string;
  kind: Kind;
  brief: string | null;
}

/** One batch whole. `score`, `verdict`: the mean of the calls he may see. */
export interface Whole {
  ref: string;
  id: number;
  n: number;
  title: string | null;
  why: string | null;
  note: string | null;
  state: string;
  createdAt: string;
  subject: Subject;
  goodRate: number | null;
  /** who called; null while open */
  judges: string[] | null;
  newer: { n: number; ref: string } | null;
  /** the subject's batches, n ascending; absent on an answer kept from before Vireo 0.20 */
  batches?: { n: number; title: string | null; state: string; ref: string }[];
  samples: (Sample & { change: string | null })[];
}

const HERE = "/variants/batches";
const batchKey = (ref: string) => `variants-batch:${ref}`;
const readBatch = (ref: string) => call<Whole>("variants/batch", { ref });

/**
 * ‹ "3 / 6" › and K / J: the subject's batches by their place in its list, never by n (a merge
 * leaves gaps; "Batch 3 of 6" on batch 4 read as two numbers for one batch). Linear's issue
 * header. The count opens a menu of them all; "Tree" opens the subject's tree.
 */
function BatchSwitch({ row: r, params }: { row: Whole; params: URLSearchParams }) {
  const all = r.batches ?? [];
  const at = all.findIndex((b) => b.ref === r.ref);
  const prev = at > 0 ? all[at - 1] : undefined;
  const next = at >= 0 ? all[at + 1] : undefined;
  const [menu, setMenu] = useState(false);
  // the menu opens on this batch's row, not the first
  const here = useRef<HTMLAnchorElement>(null);
  const go = (ref: string | undefined) => {
    if (ref) navigate(href(HERE, { b: ref, batch: null }, params));
  };
  // the neighbours read now, so a step shows at once
  useEffect(() => {
    for (const b of [prev, next])
      if (b) readCall(batchKey(b.ref), () => readBatch(b.ref)).catch(() => {});
  }, [prev, next]);
  useEffect(() => {
    const key = (e: KeyboardEvent) => {
      if (e.key !== "k" && e.key !== "j") return;
      if (e.defaultPrevented || typing(e) || e.shiftKey) return;
      // a staged sample or an open dialog keeps its own keys
      if (document.querySelector("[data-staged], [role=dialog]")) return;
      go((e.key === "k" ? prev : next)?.ref);
    };
    window.addEventListener("keydown", key);
    return () => window.removeEventListener("keydown", key);
  });
  const tree = wholeHref(`vireo/subjects/${r.subject.slug}`);
  return (
    <div className="flex flex-wrap items-center gap-1 text-[13px]">
      {all.length > 1 && at >= 0 ? (
        <>
          <IconButton
            icon="left"
            label={prev ? `Batch ${prev.n} (K)` : "No earlier batch"}
            disabled={!prev}
            onClick={() => go(prev?.ref)}
          />
          <Popover open={menu} onOpenChange={setMenu}>
            <PopoverTrigger
              aria-label={`All batches, ${at + 1} / ${all.length}`}
              className="inline-flex h-8 cursor-pointer items-center gap-1 rounded-(--ui-radius) border-0 bg-transparent px-2 text-[13px] text-(--ui-ink-2) tabular-nums transition-[background-color,color] duration-150 hover:bg-(--ui-hover) hover:text-(--ui-ink) data-[popup-open]:bg-(--ui-hover) pointer-coarse:h-11"
            >
              {at + 1} / {all.length}
              <Icon name="down" size={14} />
            </PopoverTrigger>
            <PopoverContent
              align="start"
              aria-label={`Batches of ${r.subject.name}`}
              initialFocus={here}
              className="max-h-80 w-72 gap-0 overflow-y-auto p-1"
            >
              {all.map((b) => (
                <a
                  key={b.ref}
                  ref={b.ref === r.ref ? here : undefined}
                  href={href(HERE, { b: b.ref, batch: null }, params)}
                  aria-current={b.ref === r.ref ? "true" : undefined}
                  onClick={(e) => {
                    if (e.metaKey || e.ctrlKey || e.shiftKey || e.button !== 0) return;
                    e.preventDefault();
                    setMenu(false);
                    go(b.ref);
                  }}
                  className="flex min-h-8 items-center gap-2 rounded-(--ui-radius) px-2 py-1 text-[13px] text-(--ui-ink) no-underline hover:bg-(--ui-hover) pointer-coarse:min-h-11"
                >
                  <span className="w-7 shrink-0 text-(--ui-ink-3) tabular-nums">{b.n}</span>
                  <span className="min-w-0 flex-1 wrap-anywhere">{b.title || "No title"}</span>
                  {b.state === "open" ? (
                    <span className="text-[12px] text-(--ui-ink-3)">open</span>
                  ) : null}
                  {b.ref === r.ref ? (
                    <Icon name="check" size={14} className="text-(--ui-ink-2)" />
                  ) : null}
                </a>
              ))}
            </PopoverContent>
          </Popover>
          <IconButton
            icon="right"
            label={next ? `Batch ${next.n} (J)` : "No later batch"}
            disabled={!next}
            onClick={() => go(next?.ref)}
          />
        </>
      ) : null}
      <a
        href={tree}
        onClick={(e) => {
          if (e.metaKey || e.ctrlKey || e.shiftKey || e.button !== 0) return;
          e.preventDefault();
          navigate(tree);
        }}
        className="inline-flex h-8 items-center gap-1.5 rounded-(--ui-radius) px-2 text-(--ui-ink-2) no-underline transition-[background-color,color] duration-150 hover:bg-(--ui-hover) hover:text-(--ui-ink) pointer-coarse:h-11"
      >
        <Icon name="branch" size={14} />
        Tree
      </a>
    </div>
  );
}

/**
 * Close and Rename from the list (WA-1455). Hand to Vireo and None of these stay on the batch
 * page: each is a call on samples he must see first.
 */
const BATCH_ACTIONS: Action[] = [
  {
    id: "variants.close",
    label: "Close",
    handler: "variants/close",
    // a replaced batch has no other way to close
    when: { state: ["waiting", "replaced"] },
    bulk: true,
    confirm: "Close? The marks stay; Vireo is not told.",
    done: said("Closed"),
    sets: { state: "closed" },
  },
  {
    id: "variants.rename",
    label: "Rename",
    handler: "variants/rename",
    // unchanged text sends no name: the handler then does nothing
    ask: { field: "name", label: "Title" },
    done: said("Renamed"),
  },
];

const BATCHES_LIST: ListPage = {
  id: "batches",
  label: "Batches",
  about: "Every batch, newest first; mark an open one blind, then hand it to Vireo.",
  template: "list",
  record: "variants.batch",
  // only a subject's newest open batch waits on him (vireo store.ts:242)
  needs: { state: ["waiting"] },
  // a Vireo write anywhere pushes "variants": new batches show without a reload
  live: ["variants"],
  cardGrid: { mark: "subject", kind: "kind", foot: "marked", media: "strip" },
  empty: {
    waiting: "No batch waits on you.",
    replaced: "No open batch was replaced by a newer one.",
    closed: "No batch is closed yet.",
    all: "No batches yet. Start a subject in the chat; its batches land here.",
  },
  actions: BATCH_ACTIONS,
};

export function BatchesPage(props: PageProps) {
  // ?batch=<id>: a card's click and links made before refs; the server reads an id too
  const ref = props.params.get("b") ?? props.params.get("batch");
  return ref ? (
    // no key: the batch on screen stays while the next one reads (useCall keeps the last answer)
    <OneBatch batchRef={ref} params={props.params} />
  ) : (
    <TemplatePage {...props} page={BATCHES_LIST} path={HERE} id={undefined} app="variants" />
  );
}

/** One batch by its ref. A read with new samples while he marks it waits behind a bar. */
function OneBatch({ batchRef, params }: { batchRef: string; params: URLSearchParams }) {
  const got = useCall(batchKey(batchRef), () => readBatch(batchRef), { live: "variants" });
  const [row, setRow] = useState<Whole | null>(null);
  const [fresh, setFresh] = useState<Whole | null>(null);
  // remounts the open batch's marks after Show
  const [round, setRound] = useState(0);
  const shown = useRef(row);
  shown.current = row;
  // a session made the next batch while this one is open: say so, with the way there
  const newerSeen = useRef<number | null | undefined>(undefined);
  const newerOf = useRef<number | null>(null);
  useEffect(() => {
    const d = got.data;
    if (!d) return;
    // another batch on screen (K/J): its first read, never a toast
    if (newerOf.current !== d.id) {
      newerOf.current = d.id;
      newerSeen.current = undefined;
    }
    const id = `vireo-next:${d.subject.id}`;
    const n = d.newer;
    const was = newerSeen.current;
    newerSeen.current = n?.n ?? null;
    if (!n) return say.clear(id);
    // first read: the page's own line says it; a batch made while he looks also gets the toast
    if (was === undefined || was === n.n) return;
    say.next(id, `Batch ${n.n} is ready`, {
      label: `Open batch ${n.n}`,
      onClick: () => navigate(href(HERE, { b: n.ref, batch: null }, params)),
    });
  }, [got.data, params]);
  useEffect(() => {
    const next = got.data;
    if (!next) return;
    const now = shown.current;
    // more samples in the batch he marks: held behind Show; another batch: shown at once
    const held =
      now != null &&
      now.id === next.id &&
      now.state === "open" &&
      next.state === "open" &&
      now.samples.length !== next.samples.length;
    if (held) return setFresh(next);
    setFresh(null);
    setRow(next);
  }, [got.data]);
  if (got.error && !row)
    return got.error.message.startsWith("no batch") ? (
      <Empty title={`No batch ${batchRef}`}>
        <a href={href(HERE, { b: null, batch: null }, params)}>All batches</a>
      </Empty>
    ) : (
      <LoadFailed error={got.error} onRetry={got.retry} />
    );
  if (!row) return <Loading />;
  const patch = (sampleId: number, fn: (s: Sample) => Sample) =>
    setRow(
      (r) =>
        r && { ...r, samples: r.samples.map((s) => (s.id === sampleId ? { ...s, ...fn(s) } : s)) },
    );
  return (
    <>
      {got.error && (
        // a switch that failed: the batch on screen stays, with the way to read again
        <div
          role="alert"
          className="mb-3 flex items-center justify-between gap-3 rounded-md bg-(--ui-wash) px-3 py-2 text-[13px]"
        >
          <span className="min-w-0 wrap-anywhere">
            Batch {row.batches?.find((b) => b.ref === batchRef)?.n ?? batchRef} did not load:{" "}
            {got.error.message}
          </span>
          <Button size="dense" onClick={got.retry}>
            Retry
          </Button>
        </div>
      )}
      {fresh && (
        <div
          role="status"
          className="mb-3 flex items-center justify-between gap-3 rounded-md bg-(--ui-accent-tint) px-3 py-2 text-[13px]"
        >
          <span>New samples in this batch</span>
          <Button
            size="dense"
            onClick={() => {
              setRow(fresh);
              setFresh(null);
              setRound((n) => n + 1);
            }}
          >
            Show
          </Button>
        </div>
      )}
      <BatchView
        key={`${row.id}:${round}`}
        row={row}
        patch={patch}
        params={params}
        // closed now: the agent's why and every call show; a fresh read brings them
        onSent={() => {
          setRow((r) => r && { ...r, state: "closed" });
          got.retry();
        }}
      />
    </>
  );
}

export const countsOf = (samples: Sample[]): Counts => ({
  ...(Object.fromEntries(
    TALLY.map((t) => [t, samples.filter((s) => s.verdict === t).length]),
  ) as Record<Verdict, number>),
  unmarked: samples.filter((s) => !s.verdict).length,
});

/** "2 amazing · 1 good · 1 okay · 3 bad", each in its call's color; unmarked last. */
export function Tally({ counts: c }: { counts: Counts }) {
  const counts = TALLY.map((t) => [t, c[t]] as const);
  const none = c.unmarked;
  return (
    <span className="flex flex-wrap items-center gap-1.5">
      {counts
        .filter(([, n]) => n)
        .map(([t, n]) => (
          <span
            key={t}
            className={cx("rounded-full border px-2 py-0.5 text-[12px]", VERDICT_ON[t])}
          >
            {n} {t}
          </span>
        ))}
      {none > 0 && <span className="text-[12px] text-(--ui-ink-3)">{none} unmarked</span>}
    </span>
  );
}

function BatchView({
  row: r,
  patch,
  params,
  onSent,
}: {
  row: Whole;
  patch: Patch;
  params: URLSearchParams;
  onSent: () => void;
}) {
  const open = r.state === "open";
  useSeen("record", {
    label: `Batch ${r.subject.slug}:${r.n}`,
    icon: "page",
    text: `batch ${r.subject.slug}:${r.n} (${r.subject.kind}, id ${r.id}), ${open ? "open" : "closed"}, ${r.samples.length} samples`,
  });
  const head = <BatchHead row={r} params={params} />;
  return open ? (
    <OpenBatch row={r} patch={patch} onSent={onSent} head={head} />
  ) : (
    <ReadOnly row={r} patch={patch} head={head} />
  );
}

/** A rename pencil inline after the last word of its text, not at the box edge. */
const PENCIL_AFTER = "[&>button]:ml-1.5 [&>button]:inline-flex [&>button]:align-[-0.15em]";

/** The head card's words (v116 .page-head): the way back, subject and facts, the title, why. */
function BatchHead({ row: r, params }: { row: Whole; params: URLSearchParams }) {
  const open = r.state === "open";
  return (
    <div className="flex flex-col gap-1.5">
      <div className="-mt-2 -ml-2 flex flex-wrap items-center justify-between gap-2">
        <Button
          size="dense"
          tone="quiet"
          icon="left"
          onClick={() => navigate(href(HERE, { b: null, batch: null }, params))}
        >
          Batches
        </Button>
        <BatchSwitch row={r} params={params} />
      </div>
      {/* subject, then the facts: a long subject never strands a "·" */}
      <div className={cx("text-[13px] text-(--ui-ink-2)", PENCIL_AFTER)}>
        <Rename
          value={r.subject.name}
          label="subject"
          max={120}
          bare
          save={(to) => call("variants/rename", { subject: r.subject.id, name: to })}
        >
          {(n) => <span className="wrap-anywhere">{n}</span>}
        </Rename>
      </div>
      <span className="text-[13px] text-(--ui-ink-2) tabular-nums">
        Batch {r.n} · {dayLabel(r.createdAt)} · {r.samples.length} samples
        {r.goodRate != null && ` · ${pct(r.goodRate)} good or better`}
        {r.judges && r.judges.length > 1 && ` · ${r.judges.length} people`}
        {open && " · shown blind, in random order"}
      </span>
      <div className={cx(PAGE_TITLE, PENCIL_AFTER)}>
        <Rename
          value={r.title ?? ""}
          label="batch"
          field="Batch title"
          max={120}
          bare
          save={(to) => call("variants/rename", { batch: r.id, name: to })}
        >
          {(t) => (
            <h2
              className={cx(
                "m-0 inline text-[1em]/[inherit] wrap-anywhere",
                t ? "text-(--ui-ink)" : "text-(--ui-ink-3)",
              )}
            >
              {t || "No title"}
            </h2>
          )}
        </Rename>
      </div>
      {r.subject.brief && (
        <p className="m-0 max-w-[80ch] text-[13px] text-(--ui-ink-2)">{r.subject.brief}</p>
      )}
      {!open && (
        <div className="mt-1">
          <Tally counts={countsOf(r.samples)} />
        </div>
      )}
      {!open && r.newer && (
        <p className="m-0 mt-1 text-[13px] text-(--ui-ink-2)">
          Batch {r.newer.n} waits on you.{" "}
          <a href={href(HERE, { b: r.newer.ref })} className="text-(--ui-ink) underline">
            Open batch {r.newer.n}
          </a>
        </p>
      )}
      {r.why && (
        <p className="m-0 mt-1 max-w-[80ch] text-[13px] text-(--ui-ink)">
          <span className="text-(--ui-ink-3)">Agent: </span>
          {r.why}
        </p>
      )}
      {r.note && (
        <p className="m-0 max-w-[80ch] text-[13px] text-(--ui-ink)">
          <span className="text-(--ui-ink-3)">You: </span>
          {r.note}
        </p>
      )}
    </div>
  );
}

/** Every sample, read only. Still open (replaced): blind, no ideas. */
function ReadOnly({ row: r, patch, head }: { row: Whole; patch: Patch; head: ReactNode }) {
  const blind = r.state === "open";
  const change = useMemo(() => new Map(r.samples.map((s) => [s.id, s.change])), [r.samples]);
  return (
    <BatchBoard
      kind={r.subject.kind}
      samples={r.samples}
      patch={patch}
      head={head}
      crumb={`Batch ${r.n}`}
      subject={r.subject.name}
      closed={{ change: (id) => (blind ? null : (change.get(id) ?? null)) }}
      compare={
        <CompareCards kind={r.subject.kind} samples={r.samples} patch={patch} closed={{ blind }} />
      }
    />
  );
}

/** Head card and a wait or a failure under it, before the board can draw. */
function HeadOnly({ head, children }: { head: ReactNode; children: ReactNode }) {
  return (
    <div className="flex flex-col gap-3">
      <section className={cx(TILE, "flex min-w-0 flex-col gap-3 p-5")}>{head}</section>
      {children}
    </div>
  );
}

/**
 * The open batch as the queue holds it: blind, in its shuffled order, with his marks so far. The
 * queue holds each subject's newest only: a replaced batch shows read only.
 */
function OpenBatch({
  row,
  patch: patchRow,
  onSent,
  head,
}: {
  row: Whole;
  patch: Patch;
  onSent: () => void;
  head: ReactNode;
}) {
  const id = row.id;
  const newer = row.newer;
  const got = useCall("variants-queue", () => call<Open[]>("variants/queue", {}));
  const [open, setOpen] = useState<Open | null>(null);
  useEffect(() => setOpen(got.data?.find((o) => o.batch.id === id) ?? null), [got.data, id]);
  if (got.error && !open)
    return (
      <HeadOnly head={head}>
        <LoadFailed error={got.error} onRetry={got.retry} />
      </HeadOnly>
    );
  if (!got.data)
    return (
      <HeadOnly head={head}>
        <Loading />
      </HeadOnly>
    );
  if (!open)
    return (
      <ReadOnly
        row={row}
        patch={patchRow}
        head={
          <>
            {head}
            <p className="m-0 text-[13px] text-(--ui-ink-2)">
              {newer ? (
                <>
                  Batch {newer.n} replaced this one; you mark that.{" "}
                  <a href={href(HERE, { b: newer.ref })} className="text-(--ui-ink) underline">
                    Open batch {newer.n}
                  </a>
                </>
              ) : (
                "This batch no longer waits on you."
              )}
            </p>
          </>
        }
      />
    );
  const patch: Patch = (sampleId, fn) =>
    setOpen((o) => o && { ...o, samples: o.samples.map((s) => (s.id === sampleId ? fn(s) : s)) });
  return <MarkBatch open={open} patch={patch} onSent={onSent} head={head} />;
}
