/**
 * Granule's marks as vireo notes (WA-1632; vireo `designs/2026-12-07-granule.md`, "Mark ↔ vireo
 * map"). Prod calls go through `wren variants` (`prod-wren.mjs` in Storybook), injected as `run`.
 * A journal beside tune.json is the outbox and the local copy: `add` and `list` never wait on prod.
 */
import { createHash } from "node:crypto";
import { appendFileSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import type { Mark, MarkStore, MarkWhere } from "@william_jin/granule";

/** `wren variants <args>`: stdout, or a throw on a non-zero exit */
export type RunVariants = (args: string[]) => Promise<string>;

export interface VireoMarksOptions {
  run: RunVariants;
  /** the journal (gitignored): one row per line, the last row of a mark wins */
  journal: string;
  /** a new version's knob values and commit */
  version?: () => Promise<{ params?: Record<string, unknown>; change?: string }>;
  log?: (line: string) => void;
  /** the sessions a mark can go to (Devboard) */
  targets?: () => Promise<string[]>;
  /** wake the mark's session once its note is in vireo */
  wake?: (mark: Mark, at: { note: number; subject: string }) => Promise<void>;
  /** ms to wait for the shot add (granule's shot times out at 60 s) */
  shotWait?: number;
  /** ms before each retry */
  retries?: number[];
  /** ms after which `list` refreshes from prod in the background */
  stale?: number;
}

interface Row {
  mark: Mark;
  /** the vireo note, once written */
  note?: number;
  error?: string;
}

interface ShowNote {
  id: number;
  text: string | null;
  by: string | null;
  createdAt: string;
  anchor:
    | (MarkWhere & { type: string; mark?: string; kind?: Mark["kind"]; to?: string; shot?: string })
    | null;
  answers: { why: string; by: string | null; at: string }[];
}
interface Show {
  batches: { n: number; state: string; samples: { id: number; notes: ShowNote[] }[] }[];
}

/** the subject of a story, or of a page with no story; 60 chars at most */
export function subjectOf(w: Pick<MarkWhere, "story" | "url">): string {
  const key = w.story ?? keyOfUrl(w.url);
  const slug = `ui-${key}`
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/-+$/, "");
  if (slug.length <= 60) return slug;
  const hash = createHash("sha256").update(key).digest("hex").slice(0, 8);
  return `${slug.slice(0, 51).replace(/-+$/, "")}-${hash}`;
}

const keyOfUrl = (url: string) => {
  const u = new URL(url);
  return `${u.host}${u.pathname}`;
};

const sleep = (ms: number) => new Promise((done) => setTimeout(done, ms));

export function vireoMarks(o: VireoMarksOptions): MarkStore & { idle(): Promise<void> } {
  const { run, journal, log = console.warn } = o;
  const shotWait = o.shotWait ?? 70_000;
  const retries = o.retries ?? [5_000, 30_000, 120_000];
  const stale = o.stale ?? 30_000;
  const rows = new Map<string, Row>();
  /** marks only prod has (another machine), and prod's answers */
  const remote = new Map<string, Mark>();
  const waiting = new Map<string, () => void>();
  const queues = new Map<string, Promise<void>>();
  let loaded = false;
  let refreshed = 0;
  let refreshing = false;

  const save = (row: Row) => {
    rows.set(row.mark.id, row);
    appendFileSync(journal, `${JSON.stringify(row)}\n`);
  };

  const load = () => {
    if (loaded) return;
    loaded = true;
    let text = "";
    try {
      text = readFileSync(journal, "utf8");
    } catch {
      return;
    }
    for (const line of text.split("\n"))
      try {
        if (line.trim()) {
          const row = JSON.parse(line) as Row;
          rows.set(row.mark.id, row);
        }
      } catch {
        // a torn line
      }
    // a restart: write what is not written yet, the failed too
    for (const row of rows.values()) if (row.note == null) queue(row.mark.id, false);
  };

  const show = async (slug: string): Promise<Show | null> => {
    try {
      return JSON.parse(await run(["show", slug])) as Show;
    } catch (e) {
      if (/no subject/.test(String(e))) return null;
      throw e;
    }
  };

  const write = async (id: string) => {
    const m = (rows.get(id) as Row).mark;
    const slug = subjectOf(m.where);
    const name = m.where.story ?? keyOfUrl(m.where.url);
    let f = await show(slug);
    if (!f) {
      await run([
        "new",
        slug,
        "--name",
        name,
        "--kind",
        "image",
        "--type",
        "product-ui",
        "--seed",
        m.where.url,
      ]);
      f = (await show(slug)) as Show;
    }
    // a replay: written before the journal knew
    const notes = f.batches.flatMap((b) => b.samples.flatMap((s) => s.notes));
    const had = notes.find((n) => n.anchor?.mark === m.id);
    if (had) return had.id;
    const open = f.batches.filter((b) => b.state === "open").sort((a, b) => b.n - a.n)[0];
    let sample = open?.samples.at(-1)?.id;
    if (sample == null) {
      const dir = mkdtempSync(join(tmpdir(), "wren-marks-"));
      try {
        const file = join(dir, "batch.json");
        const v = (await o.version?.()) ?? {};
        writeFileSync(
          file,
          JSON.stringify({
            title: `Marks on ${name}`.slice(0, 120),
            why: "the version William marked in Storybook",
            samples: [
              {
                ...(m.still ? { file: m.still } : { body: m.where.url }),
                name: name.slice(0, 60),
                ...v,
              },
            ],
          }),
        );
        sample = (JSON.parse(await run(["add", slug, file])) as { samples: number[] })
          .samples[0] as number;
      } finally {
        rmSync(dir, { recursive: true, force: true });
      }
    }
    const element = {
      ...m.where,
      mark: m.id,
      kind: m.kind,
      ...(m.to ? { to: m.to } : {}),
      ...(m.shot ? { shotFile: m.shot } : {}),
    };
    const text = m.note || (m.kind === "layout" ? "Layout sketch" : "Mark");
    // `--` ends the options: a note may start with a dash
    const out = await run([
      "note",
      String(sample),
      "--element",
      JSON.stringify(element),
      "--",
      text,
    ]);
    return (JSON.parse(out) as { id: number }).id;
  };

  /** one story at a time; the first try waits for the shot add */
  function queue(id: string, waitShot: boolean) {
    const slug = subjectOf((rows.get(id) as Row).mark.where);
    const job = async () => {
      if (waitShot)
        await Promise.race([new Promise<void>((done) => waiting.set(id, done)), sleep(shotWait)]);
      waiting.delete(id);
      for (const [i, delay] of [0, ...retries].entries()) {
        if (delay) await sleep(delay);
        try {
          const note = await write(id);
          const { mark } = rows.get(id) as Row;
          save({ mark, note });
          if (mark.to && o.wake)
            await o
              .wake(mark, { note, subject: subjectOf(mark.where) })
              .catch((e) =>
                log(`granule mark ${id}: no wake: ${e instanceof Error ? e.message : String(e)}`),
              );
          return;
        } catch (e) {
          const error = e instanceof Error ? e.message : String(e);
          log(`granule mark ${id} to vireo, try ${i + 1}: ${error}`);
          if (i === retries.length) save({ mark: (rows.get(id) as Row).mark, error });
        }
      }
    };
    const next = (queues.get(slug) ?? Promise.resolve()).then(job);
    queues.set(slug, next);
  }

  const refresh = async () => {
    refreshing = true;
    try {
      const slugs = new Set([...rows.values()].map((r) => subjectOf(r.mark.where)));
      for (const slug of slugs) {
        const f = await show(slug);
        for (const b of f?.batches ?? [])
          for (const s of b.samples)
            for (const n of s.notes) {
              const a = n.anchor;
              if (a?.type !== "element" || !a.mark) continue;
              const { type: _t, mark, kind, to, shot, ...where } = a;
              const last = n.answers.at(-1);
              remote.set(mark, {
                id: mark,
                kind: kind ?? "click",
                note: n.text ?? "",
                by: n.by ?? "",
                at: n.createdAt,
                where,
                ...(to ? { to } : {}),
                ...(shot ? { shot } : {}),
                ...(last ? { answer: { why: last.why, by: last.by ?? "", at: last.at } } : {}),
              });
            }
      }
      refreshed = Date.now();
    } catch (e) {
      log(`granule marks from vireo: ${e instanceof Error ? e.message : String(e)}`);
    } finally {
      refreshing = false;
    }
  };

  return {
    add: async (mark) => {
      load();
      const row = rows.get(mark.id);
      save({ ...row, mark });
      if (!row) queue(mark.id, true);
      else waiting.get(mark.id)?.();
      return mark;
    },
    ...(o.targets ? { targets: o.targets } : {}),
    list: async () => {
      load();
      if (!refreshing && Date.now() - refreshed > stale) void refresh();
      const byId = new Map(remote);
      for (const { mark } of rows.values()) {
        const r = remote.get(mark.id);
        byId.set(mark.id, r?.answer && !mark.answer ? { ...mark, answer: r.answer } : mark);
      }
      return [...byId.values()];
    },
    /** every queued write done (tests, shutdown) */
    idle: async () => {
      // a job may queue another: wait until nothing new came
      let seen: Promise<void>[] = [];
      while (seen.length !== queues.size || [...queues.values()].some((q, i) => q !== seen[i])) {
        seen = [...queues.values()];
        await Promise.all(seen);
      }
    },
  };
}
