import { mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { PGlite } from "@electric-sql/pglite";
import type { Mark } from "@william_jin/granule";
import { type RunVireo, subjectOf, vireoMarks } from "@william_jin/granule/vireo";
import { Vireo } from "@william_jin/vireo";
import { registerCommands } from "@william_jin/vireo/cli";
import { MIGRATIONS } from "@william_jin/vireo/migrations";
import { Command } from "commander";
import { drizzle } from "drizzle-orm/pglite";
import { migrate } from "drizzle-orm/pglite/migrator";
import { afterAll, beforeAll, expect, it, vi } from "vitest";

// vireo's own CLI on PGlite: the argv, the batch file and the stdout parse are the seam under test
const pg = new PGlite();
const db = drizzle(pg);
const dir = mkdtempSync(join(tmpdir(), "mark-store-"));
let puts = 0;
const bucket = {
  put: async (_b: Uint8Array, ext: string) => `s3://test/media/${++puts}${ext}`,
  url: async (uri: string) => uri,
  get: async () => new Uint8Array(),
};
let lock = Promise.resolve();
let calls: string[][] = [];
let fail: RegExp | null = null;
const run: RunVireo = (args) => {
  const next = lock.then(async () => {
    calls.push(args);
    if (fail?.test(args[0] as string)) throw new Error(`${args[0]} failed`);
    const out: string[] = [];
    const spy = vi
      .spyOn(console, "log")
      .mockImplementation((s: unknown) => void out.push(String(s)));
    try {
      const program = new Command().exitOverride();
      registerCommands(program, {
        by: "william",
        contentTypes: ["product-ui"],
        bucket,
        withVireo: (fn) => fn(new Vireo({ db: db as never }), db as never),
      });
      await program.parseAsync(args, { from: "user" });
    } finally {
      spy.mockRestore();
    }
    return out.join("\n");
  });
  lock = next.then(
    () => {},
    () => {},
  );
  return next;
};

beforeAll(async () => {
  await migrate(db, MIGRATIONS);
});
afterAll(() => pg.close());

const file = (name: string) => {
  const p = join(dir, name);
  writeFileSync(p, "png");
  return p;
};
const mark = (id: string, story: string | undefined, note = "bigger"): Mark => ({
  id,
  kind: "click",
  note,
  by: "william",
  at: "2026-12-08T00:00:00Z",
  where: {
    url: `http://localhost:61030/iframe.html?id=${story ?? "none"}`,
    ...(story ? { story } : {}),
    selector: ".btn",
    component: "Button",
    box: { x: 10, y: 10, w: 100, h: 40 },
    viewport: { w: 1280, h: 800 },
  },
});
const sql = async <T>(q: string) => (await pg.query<T>(q)).rows;
const store = (journal: string, extra: Partial<Parameters<typeof vireoMarks>[0]> = {}) =>
  vireoMarks({
    // no tune.json here: a version with no knob values unless a test gives some
    tune: join(dir, "tune.json"),
    version: async () => ({}),
    run,
    journal,
    shotWait: 2_000,
    retries: [10, 10],
    log: () => {},
    ...extra,
  });

it("a story's first mark: the add answers at once; after the shot, a subject, v1 from the still, the note with its shot", async () => {
  const journal = join(dir, "a.jsonl");
  const s = store(journal, {
    version: async () => ({ params: { "radius.card": 12 }, change: "abc123" }),
  });
  const m = mark("m1", "pages-orders--default");
  const t = Date.now();
  await s.add(m);
  expect(Date.now() - t).toBeLessThan(100);
  expect(calls).toEqual([]);
  expect((await s.list()).map((x) => x.id)).toEqual(["m1"]);
  await s.add({ ...m, shot: file("m1.png"), still: file("m1.still.png") });
  await s.idle();

  const [subject] = await sql<{
    slug: string;
    kind: string;
    content_type: string;
    seeds: string[];
  }>("select slug, kind, content_type, seeds from vireo.subjects");
  expect(subject).toEqual({
    slug: "ui-pages-orders-default",
    kind: "image",
    content_type: "product-ui",
    seeds: [m.where.url],
  });
  const samples = await sql<{ media: string; params: unknown; change: string }>(
    "select media, params, change from vireo.samples",
  );
  expect(samples).toEqual([
    { media: "s3://test/media/1.png", params: { "radius.card": 12 }, change: "abc123" },
  ]);
  const [note] = await sql<{ text: string; anchor: Record<string, unknown> }>(
    "select text, anchor from vireo.notes",
  );
  expect(note?.text).toBe("bigger");
  expect(note?.anchor).toMatchObject({
    type: "element",
    mark: "m1",
    kind: "click",
    shot: "s3://test/media/2.png",
    selector: ".btn",
  });
  expect(note?.anchor).not.toHaveProperty("shotFile");
  const rows = readFileSync(journal, "utf8")
    .trim()
    .split("\n")
    .map((l) => JSON.parse(l));
  expect(rows.at(-1)).toMatchObject({ mark: { id: "m1" }, note: expect.any(Number) });

  // a second mark on the story hangs on the same version; a note may start with a dash
  calls = [];
  await s.add(mark("m2", "pages-orders--default", "-2px gap"));
  await s.add(mark("m2", "pages-orders--default", "-2px gap"));
  await s.idle();
  expect(calls.map((c) => c[0])).toEqual(["show", "note"]);
  expect((await sql<{ n: number }>("select count(*)::int n from vireo.samples"))[0]?.n).toBe(1);
  expect((await sql<{ text: string }>("select text from vireo.notes order by id"))[1]?.text).toBe(
    "-2px gap",
  );
}, 30_000);

it("a mark with a session wakes it once its note is written; one with none wakes no one", async () => {
  const woke: [string, { note: number; subject: string } | undefined][] = [];
  const s = store(join(dir, "e.jsonl"), {
    targets: async () => ["wren-ui"],
    wake: async (m, at) => void woke.push([m.id, at]),
  });
  expect(await s.targets?.()).toEqual(["wren-ui"]);
  const m = { ...mark("m9", "pages-e--one"), to: "wren-ui" };
  await s.add(m);
  expect(woke).toEqual([]);
  await s.add(m);
  await s.add(mark("m10", "pages-e--one"));
  await s.add(mark("m10", "pages-e--one"));
  await s.idle();
  const [n] = await sql<{ id: number; to: string }>(
    `select id, anchor->>'to' "to" from vireo.notes where anchor->>'mark' = 'm9'`,
  );
  expect(n?.to).toBe("wren-ui");
  expect(woke).toEqual([["m9", { note: n?.id, subject: "ui-pages-e-one" }]]);
}, 30_000);

it("a failed shot still writes: no shot, the version from the story url; a closed batch gets a new one", async () => {
  const s = store(join(dir, "b.jsonl"));
  const m = mark("m3", "pages-team--empty");
  await s.add(m);
  await s.add(m);
  await s.idle();
  const [v1] = await sql<{ body: string; id: number }>(
    "select sa.body, sa.id from vireo.samples sa join vireo.subjects su on su.id = sa.subject_id where su.slug = 'ui-pages-team-empty'",
  );
  expect(v1?.body).toBe(m.where.url);
  const [n] = await sql<{ anchor: Record<string, unknown> }>(
    `select anchor from vireo.notes where anchor->>'mark' = 'm3'`,
  );
  expect(n?.anchor).not.toHaveProperty("shot");

  await run(["close", "ui-pages-team-empty:1"]);
  await s.add(mark("m4", "pages-team--empty"));
  await s.add(mark("m4", "pages-team--empty"));
  await s.idle();
  const [b] = await sql<{ n: number }>(
    `select b.n from vireo.notes no join vireo.samples sa on sa.id = no.sample_id join vireo.batches b on b.id = sa.batch_id where no.anchor->>'mark' = 'm4'`,
  );
  expect(b?.n).toBe(2);
}, 30_000);

it("a restart writes what the journal holds unwritten, once; a mark prod has already is not written again", async () => {
  const journal = join(dir, "c.jsonl");
  const a = mark("m5", "pages-c--one");
  const b = mark("m6", "pages-c--one");
  writeFileSync(
    journal,
    `${JSON.stringify({ mark: a })}\n${JSON.stringify({ mark: b, error: "offline" })}\n`,
  );
  const s = store(journal);
  await s.list();
  await s.idle();
  // the journal lost m5's note id: a second restart finds it by its mark id
  writeFileSync(journal, `${JSON.stringify({ mark: a })}\n`);
  const again = store(journal);
  await again.list();
  await again.idle();
  const [n] = await sql<{ n: number }>(
    `select count(*)::int n from vireo.notes where anchor->>'mark' in ('m5','m6')`,
  );
  expect(n?.n).toBe(2);
}, 30_000);

it("list brings the agent's answer and marks made elsewhere; a write that keeps failing stays with its error", async () => {
  const journal = join(dir, "d.jsonl");
  const s = store(journal, { stale: 0 });
  await s.add(mark("m7", "pages-d--one"));
  await s.add(mark("m7", "pages-d--one"));
  await s.idle();
  const [{ id, sample } = { id: 0, sample: 0 }] = await sql<{ id: number; sample: number }>(
    `select id, sample_id sample from vireo.notes where anchor->>'mark' = 'm7'`,
  );
  // another machine's mark on the same story, and the agent's next version answering m7
  await run([
    "note",
    String(sample),
    "--element",
    JSON.stringify({ ...mark("x9", "pages-d--one").where, mark: "x9", kind: "area" }),
    "--",
    "far",
  ]);
  const answer = join(dir, "v2.json");
  writeFileSync(
    answer,
    JSON.stringify({
      title: "v2",
      why: "w",
      samples: [{ body: "v2", answers: [{ note: id, why: "radius 12 to 8" }] }],
    }),
  );
  await run(["add", "ui-pages-d-one", answer]);
  await s.list();
  await vi.waitFor(async () => {
    const list = await s.list();
    expect(list.find((m) => m.id === "m7")?.answer?.why).toBe("radius 12 to 8");
  });
  expect((await s.list()).find((m) => m.id === "x9")).toMatchObject({ kind: "area", note: "far" });

  fail = /^note$/;
  await s.add(mark("m8", "pages-d--one"));
  await s.add(mark("m8", "pages-d--one"));
  await s.idle();
  fail = null;
  const rows = readFileSync(journal, "utf8")
    .trim()
    .split("\n")
    .map((l) => JSON.parse(l));
  expect(rows.at(-1)).toMatchObject({ mark: { id: "m8" }, error: "note failed" });
  expect((await s.list()).some((m) => m.id === "m8")).toBe(true);
}, 30_000);

it("a subject key fits 60 chars; a long one keeps a hash of the whole", () => {
  expect(subjectOf({ story: "pages-orders--default", url: "" })).toBe("ui-pages-orders-default");
  expect(subjectOf({ url: "http://localhost:5173/clients/x" })).toBe("ui-localhost-5173-clients-x");
  const long = subjectOf({ story: `pages-${"a".repeat(80)}--one`, url: "" });
  const other = subjectOf({ story: `pages-${"a".repeat(80)}--two`, url: "" });
  expect(long).toHaveLength(60);
  expect(long).not.toBe(other);
});
