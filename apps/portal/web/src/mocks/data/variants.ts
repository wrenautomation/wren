/** Variants' fake answers: a video batch and a copy batch to pick, a subject, the catalog. Synthetic. */

import { TAP, type Verdict } from "@william_jin/vireo/calls";
import { type Answers, refuse } from "../api.js";
import { ago } from "./shell.js";
import { BOARD_ANSWERS } from "./variants-board.js";
import { NOTES_ONLY, TREE_SUBJECT } from "./variants-tree.js";

/** A call as vireo stores it: the score and its zone. */
const call = (v: Verdict | null) => ({ score: v ? TAP[v] : null, verdict: v });

/** Three cuts of one 12 s test footage (its counter shows the footage second); spans match the files. */
const SPANS = [
  [
    { s: 0, e: 4 },
    { s: 6, e: 10 },
  ],
  [{ s: 2, e: 8 }],
  [
    { s: 9, e: 10.5 },
    { s: 0, e: 5 },
  ],
];
const CUT_NAMES = [
  "Result first, then the before",
  "Cold open on the client's own words, no music under the first line",
  "Before and after in one split frame",
];
const clip = (i: number) => ({
  name: CUT_NAMES[i - 1] ?? null,
  mediaUrl: `/variants/cut-${i}.mp4`,
  posterUrl: `/variants/cut-${i}.jpg`,
  source: { ref: "studio:9", spans: SPANS[i - 1] },
});
const base = { media: null, poster: null, keptAt: null, notes: [] as unknown[] };

const VIDEO = {
  batch: { id: 7, n: 3, title: "Result-first cuts, three takes", createdAt: ago(0.1), note: null },
  subject: {
    id: 2,
    slug: "promo-cut",
    name: "Promo cut, 30s",
    kind: "video",
    brief: "Open on the result, not the setup. Captions on every line.",
  },
  samples: [
    {
      ...base,
      id: 31,
      body: null,
      ...clip(1),
      ...call("good"),
      notes: [
        {
          id: 1,
          anchor: { type: "time", start: 1.2, end: 2.4 },
          tone: "good",
          text: "This pace works",
        },
      ],
    },
    { ...base, id: 32, body: null, ...clip(2), ...call(null) },
    {
      ...base,
      id: 33,
      body: null,
      ...clip(3),
      ...call("bad"),
      notes: [
        {
          id: 2,
          anchor: { type: "time", start: 0.4, box: { x: 0.1, y: 0.15, w: 0.4, h: 0.35 } },
          tone: "bad",
          text: "Caption covers the face",
        },
      ],
    },
    // a 9:16 short: the frame takes its ratio, no side bars
    {
      ...base,
      id: 34,
      body: null,
      name: "Vertical cut for Shorts",
      mediaUrl: "/outliers/reel.mp4",
      posterUrl: null,
      source: { ref: "studio:9", spans: [] },
      ...call(null),
    },
  ],
};

/** Three scenes that run code, each a link (same origin here; a preview deploy in prod). */
const SCENE_NAMES = [
  "Panel with code paint behind the headline",
  "Soft grid, no motion",
  "Star field",
];
const scene = (i: number) => ({
  name: SCENE_NAMES[i - 1] ?? null,
  body: null,
  mediaUrl: `/variants/scene-${i}.html`,
  posterUrl: `/variants/scene-${i}.svg`,
});
const PAGE = {
  batch: {
    id: 9,
    n: 2,
    title: "Hero backgrounds, motion vs still",
    createdAt: ago(0.05),
    note: null,
  },
  subject: {
    id: 3,
    slug: "hero-background",
    name: "Hero background",
    kind: "page",
    brief: "A scene that moves with scroll. Calm at rest.",
  },
  samples: [
    {
      ...base,
      id: 51,
      ...scene(1),
      ...call("good"),
      notes: [
        {
          id: 4,
          anchor: { type: "box", x: 0.3, y: 0.25, w: 0.4, h: 0.4 },
          tone: "good",
          text: "The centre reads well",
        },
      ],
    },
    { ...base, id: 52, ...scene(2), ...call(null) },
    { ...base, id: 53, ...scene(3), ...call(null) },
  ],
};

/** a 9:16 still drawn inline (no network in a story): two tints, a head, a caption bar */
const still = (a: string, b: string) =>
  `data:image/svg+xml,${encodeURIComponent(
    `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 360 640"><defs><linearGradient id="g" x2="1" y2="1"><stop offset="0" stop-color="${a}"/><stop offset="1" stop-color="${b}"/></linearGradient></defs><rect width="360" height="640" fill="url(#g)"/><circle cx="180" cy="250" r="78" fill="#fff" fill-opacity=".38"/><rect x="40" y="470" width="280" height="44" rx="8" fill="#000" fill-opacity=".45"/></svg>`,
  )}`;
const STYLE_NAMES = [
  "Comic panels, halftone dots, 35 s",
  "Neon trailer, city at night, 35 s",
  "Camcorder tape, tracking lines",
  "Swiss poster, one flat poster per beat",
  "Paper collage, cut letters",
  "Map doc: globe, satellite, an old subway map",
  "Stencil, two inks",
  "Sunburst risograph",
  "Woodcut print",
  "Badge title card",
  "Talking head, money captions",
  "Pencil sketch over the take",
  "Kinetic type only, no face",
];
const TINTS = [
  ["#f4e3b0", "#e2564c"],
  ["#1d2340", "#3fd5c7"],
  ["#6b5a4a", "#c9b08a"],
  ["#e9e3d3", "#c0175d"],
  ["#d9cbb0", "#4a6b3a"],
  ["#2e3a2a", "#b3412f"],
  ["#f1ead8", "#111111"],
  ["#e86a1c", "#f6c74a"],
  ["#d8d3c7", "#3b3b3b"],
  ["#1c2a6b", "#f2c94c"],
  ["#2f3e2f", "#bfe3a8"],
  ["#eeeeea", "#6f7580"],
  ["#111318", "#7c5cff"],
] as const;
/** 13 cuts of one take: the batch v116 draws (posters, a few calls and notes). */
const STYLES = {
  batch: { id: 12, n: 2, title: "One take, many edit styles", createdAt: ago(0.02), note: null },
  subject: {
    id: 11,
    slug: "edit-styles",
    name: "Edit styles for the first short",
    kind: "video",
    brief: "One subway take. Each cut tries one look from start to end.",
  },
  samples: STYLE_NAMES.map((name, i) => ({
    ...base,
    id: 300 + i,
    body: null,
    name,
    // a standing clip, like the posters: the full view must stand it tall
    mediaUrl: "/outliers/reel.mp4",
    posterUrl: still(TINTS[i]?.[0] ?? "#888", TINTS[i]?.[1] ?? "#444"),
    source: null,
    ...call(i === 0 ? "good" : i === 1 ? "okay" : i === 3 ? "amazing" : null),
    score: i === 0 ? 8 : i === 1 ? 5 : i === 3 ? 9 : null,
    notes:
      i === 0
        ? [
            {
              id: 30,
              anchor: { type: "time", start: 3.1 },
              tone: "good",
              text: "The pop on the title",
            },
          ]
        : i === 3
          ? [
              { id: 31, anchor: null, tone: "good", text: "One poster per beat reads at a glance" },
              {
                id: 32,
                anchor: { type: "time", start: 12 },
                tone: "bad",
                text: "Too long on the price",
              },
            ]
          : [],
  })),
};

const COPY = {
  batch: { id: 8, n: 4, title: "Openers with a next step", createdAt: ago(0.3), note: null },
  subject: {
    id: 1,
    slug: "opener",
    name: "Opener email, small bakeries",
    kind: "text",
    brief: null,
  },
  samples: [
    {
      ...base,
      id: 41,
      ...call(null),
      mediaUrl: null,
      posterUrl: null,
      body: "Saw your sourdough at the Saturday market.\n\nOne idea: a standing order for two cafes near you.\n\nWorth a look?",
    },
    {
      ...base,
      id: 42,
      ...call("amazing"),
      mediaUrl: null,
      posterUrl: null,
      body: "Two cafes on Main Street buy pastries from outside bakers.\n\nI can introduce you this week.",
      notes: [
        {
          id: 3,
          anchor: { type: "quote", exact: "I can introduce you this week." },
          tone: "good",
          text: "Concrete",
        },
      ],
    },
    {
      ...base,
      id: 43,
      ...call("bad"),
      mediaUrl: null,
      posterUrl: null,
      body: "Hi there,\n\nHope you're well. Quick question about your wholesale plans?",
    },
    {
      ...base,
      id: 44,
      ...call(null),
      mediaUrl: null,
      posterUrl: null,
      body: "Your croissants sold out by ten last week.\n\nWant more buyers like that, every week?",
    },
  ],
};

/** Email live rows: one sample's rates per segment, Wilson range and P(best) as the server sends them. */
const rate = (wins: number, of: number, lo: number, hi: number, pBest: number | null) => ({
  wins,
  of,
  rate: of ? wins / of : null,
  lo,
  hi,
  pBest,
});
const mail = (
  sample: number,
  segment: string,
  sends: number,
  replies: [number, number, number, number],
  booked: [number, number, number, number],
) => ({
  sample,
  channel: "email",
  segment,
  ships: 1,
  totals: { sends, replies: replies[0], booked: booked[0] },
  means: {},
  rates: {
    replies: rate(replies[0], sends, replies[1], replies[2], replies[3]),
    booked: rate(booked[0], sends, booked[1], booked[2], booked[3]),
  },
});
const LIVE = {
  segments: ["all", "niche:bakeries", "niche:cafes"],
  rows: [
    mail(22, "all", 420, [19, 0.029, 0.07, 0.81], [4, 0.0037, 0.024, 0.62]),
    mail(24, "all", 410, [11, 0.015, 0.047, 0.17], [2, 0.0013, 0.017, 0.31]),
    mail(26, "all", 380, [6, 0.0073, 0.034, 0.02], [1, 0.0005, 0.015, 0.07]),
    mail(22, "niche:bakeries", 210, [13, 0.036, 0.1, 0.88], [3, 0.0049, 0.041, 0.6]),
    mail(24, "niche:bakeries", 200, [5, 0.011, 0.057, 0.1], [1, 0.0009, 0.028, 0.3]),
    mail(26, "niche:bakeries", 190, [3, 0.0054, 0.045, 0.02], [0, 0, 0.02, 0.1]),
    mail(22, "niche:cafes", 210, [6, 0.013, 0.061, 0.52], [1, 0.0008, 0.026, 0.4]),
    mail(24, "niche:cafes", 210, [6, 0.013, 0.061, 0.44], [1, 0.0008, 0.026, 0.4]),
    mail(26, "niche:cafes", 190, [3, 0.0054, 0.045, 0.04], [1, 0.0009, 0.029, 0.2]),
  ],
  rates: {
    post: [{ name: "engaged", wins: "engaged", of: "views" }],
    site: [{ name: "forms", wins: "form", of: "view" }],
    email: [
      { name: "replies", wins: "replies", of: "sends" },
      { name: "booked", wins: "booked", of: "sends" },
    ],
  },
};

const SUBJECT = {
  subject: { ...COPY.subject, state: "open", samples: 12, kept: 1, toPick: 4 },
  leaders: [
    { sample: 22, strength: 2.4, se: 0.6 },
    { sample: 24, strength: 1.1, se: 0.5 },
  ],
  live: LIVE,
  guides: [
    {
      id: 1,
      text: "Name a real place in line one",
      source: "william",
      state: "testing",
      subjectId: 1,
      kind: null,
      effect: { with: { good: 5, n: 7 }, without: { good: 2, n: 9 }, diff: 0.49, early: true },
    },
    {
      id: 2,
      text: "No greetings",
      source: "sop",
      state: "locked",
      subjectId: null,
      kind: "text",
      effect: { with: { good: 0, n: 0 }, without: { good: 7, n: 16 }, diff: null, early: true },
    },
  ],
  batches: [
    {
      id: 5,
      n: 1,
      why: "Six openers: question vs claim",
      note: "Claims win. Shorter.",
      state: "closed",
      createdAt: ago(30),
      goodRate: 0.33,
      samples: [21, 22, 23, 24, 25, 26].map((id, i) => ({
        ...base,
        id,
        body: "",
        mediaUrl: null,
        posterUrl: null,
        change: "claim",
        ...call(i === 1 ? "amazing" : i === 3 ? "good" : i === 4 ? "okay" : i === 5 ? "bad" : null),
      })),
    },
    {
      id: 6,
      n: 2,
      why: "Claims only, named places",
      note: null,
      state: "closed",
      createdAt: ago(5),
      goodRate: 0.5,
      samples: [27, 28, 29, 30].map((id, i) => ({
        ...base,
        id,
        body: "",
        mediaUrl: null,
        posterUrl: null,
        change: "place",
        ...call(i < 2 ? "good" : null),
      })),
    },
    {
      ...COPY.batch,
      why: "Named places plus a next step",
      state: "open",
      goodRate: null,
      samples: [],
    },
  ],
};

/** Every batch, newest first: the three open ones blind, one replaced before he marked it, then closed ones. */
const openRow = (o: typeof VIDEO | typeof PAGE | typeof COPY | typeof STYLES) => ({
  id: o.batch.id,
  title: o.batch.title as string | null,
  why: null,
  note: null,
  n: o.batch.n,
  state: "open",
  createdAt: o.batch.createdAt,
  goodRate: null,
  subject: o.subject,
  samples: o.samples.map((x) => ({ ...x, ...call(null), notes: [], change: null })),
});
const BATCHES = [
  openRow(STYLES),
  openRow(PAGE),
  openRow(VIDEO),
  openRow(COPY),
  // replaced: batch 3 came before he marked it, so it no longer waits on him
  {
    ...openRow(VIDEO),
    id: 10,
    n: 2,
    title: "Result-first cuts",
    createdAt: ago(3),
    samples: VIDEO.samples.map((x, i) => ({
      ...x,
      id: 60 + i,
      ...call(i === 0 ? "good" : null),
      notes: [],
      change: null,
    })),
  },
  {
    id: 6,
    n: 2,
    title: "Openers that name a place",
    why: "Claims only, each opener names a real place",
    note: "The place works. Cut the question at the end.",
    state: "closed",
    createdAt: ago(5),
    goodRate: 0.5,
    subject: COPY.subject,
    samples: COPY.samples.map((x, i) => ({
      ...x,
      id: 27 + i,
      change:
        ["Market stall in line one", "Two named cafes", "Greeting first", "A sold-out fact"][i] ??
        null,
    })),
  },
  {
    id: 4,
    n: 1,
    why: "Three scenes: depth, grain, slow light",
    note: "Calm at rest is right. More contrast at night.",
    state: "closed",
    createdAt: ago(9),
    goodRate: 0.67,
    subject: PAGE.subject,
    // more than a row holds: the list counts the rest
    samples: [...PAGE.samples, ...PAGE.samples, ...PAGE.samples, ...PAGE.samples].map((x, i) => ({
      ...x,
      id: 200 + i,
      ...call((["amazing", "good", "okay", "bad"] as const)[i % 4] ?? null),
      keptAt: i === 0 ? ago(9) : null,
      change:
        ["Parallax depth on scroll", "Film grain over a flat field", "A slow light sweep"][i % 3] ??
        null,
    })),
  },
  {
    id: 3,
    n: 1,
    title: "Result vs setup openings",
    why: "Open on the result vs the setup",
    note: "Result first. Captions too low.",
    state: "closed",
    createdAt: ago(14),
    goodRate: 0.33,
    subject: VIDEO.subject,
    samples: VIDEO.samples.map((x, i) => ({
      ...x,
      id: 34 + i,
      change: ["Result in the first second", "Setup first", "Result, then a fast recap"][i] ?? null,
    })),
  },
  {
    id: 5,
    n: 1,
    why: "Six openers: question vs claim",
    note: "Claims win. Shorter.",
    state: "closed",
    createdAt: ago(30),
    goodRate: 0.33,
    subject: COPY.subject,
    samples: [
      "Do you sell to cafes yet?",
      "Your rye sells out by noon.",
      "Want more wholesale buyers?",
      "Three cafes near you buy outside pastries.",
      "Ever thought about wholesale?",
      "Hi, quick question for you.",
    ].map((body, i) => ({
      ...base,
      id: 21 + i,
      body,
      mediaUrl: null,
      posterUrl: null,
      change: i % 2 ? "claim" : "question",
      ...call(i === 1 ? "amazing" : i === 3 ? "good" : i === 4 ? "okay" : i === 5 ? "bad" : null),
    })),
  },
].sort((a, b) => +new Date(b.createdAt) - +new Date(a.createdAt));

/** D11 shapes: a batch whole by ref (`slug:n`) or id, and a page of list rows. */
type Mock = (typeof BATCHES)[number];
const refOf = (r: Mock) => `${r.subject.slug}:${r.n}`;
const newestOf = (r: Mock) =>
  BATCHES.filter((x) => x.subject.id === r.subject.id).sort((x, y) => y.n - x.n)[0];
const wholeOf = (r: Mock) => {
  const top = newestOf(r);
  const open = r.state === "open";
  return {
    ...r,
    ref: refOf(r),
    judges: open ? null : ["person@example.com"],
    newer: top && top.id !== r.id ? { n: top.n, ref: refOf(top) } : null,
    batches: BATCHES.filter((x) => x.subject.id === r.subject.id)
      .sort((x, y) => x.n - y.n)
      .map((x) => ({ n: x.n, title: x.title ?? null, state: x.state, ref: refOf(x) })),
  };
};
/** WA-1606: the agent's answers to his marks, both ends (vireo 0.24): opener 1 → 2, a page's box and spot. */
type Held = { id: number; notes: unknown[]; answers?: unknown[] } & Record<string, unknown>;
const batchOf = (ref: string) => BATCHES.find((b) => refOf(b) === ref) as Mock;
const versionOf = (ref: string, at: number) => {
  const x = batchOf(ref).samples[at - 1] as unknown as Held;
  const str = (k: string) => (x[k] as string | null | undefined) ?? null;
  return {
    id: x.id,
    ref,
    at,
    name: str("name"),
    body: str("body"),
    mediaUrl: str("mediaUrl"),
    posterUrl: str("posterUrl"),
  };
};
const answer = (
  parent: [string, number],
  mark: { id: number; anchor: unknown; tone: "good" | "bad" | null; text: string },
  children: [string, number, string][],
) => {
  const on = batchOf(parent[0]).samples[parent[1] - 1] as unknown as Held;
  on.notes = [
    ...on.notes,
    { ...mark, answers: children.map(([ref, at, why]) => ({ why, child: versionOf(ref, at) })) },
  ];
  for (const [ref, at, why] of children) {
    const got = batchOf(ref).samples[at - 1] as unknown as Held | undefined;
    // closed child: the mark shows there too; open: none, he judges blind (D11)
    if (got && batchOf(ref).state === "closed")
      got.answers = [...(got.answers ?? []), { why, note: mark, parent: versionOf(...parent) }];
  }
};
answer(
  ["opener:1", 2],
  { id: 901, anchor: { type: "quote", exact: "by noon" }, tone: "bad", text: "When exactly?" },
  [["opener:2", 1, "Named the hour and the place: the market stall sells out by 11."]],
);
answer(
  ["opener:1", 4],
  { id: 902, anchor: null, tone: "good", text: "Specific. Keep the number." },
  [
    ["opener:2", 2, "Kept three and named two of the cafes, so the number reads as checked."],
    [
      "opener:2",
      3,
      "Kept the number but moved it to the second line, after a greeting, to test whether a warmer start costs the specific claim anything; the first line now reads like a person wrote it and the claim still lands before the reader decides to stop, which the last batch said was the point of an opener.",
    ],
  ],
);
answer(["opener:1", 6], { id: 903, anchor: null, tone: "bad", text: "Generic. Says nothing." }, []);
answer(
  ["hero-background:1", 1],
  {
    id: 905,
    anchor: { type: "box", x: 0.08, y: 0.06, w: 0.5, h: 0.26 },
    tone: "bad",
    text: "Too dark at the top",
  },
  [["hero-background:2", 1, "Lifted the top third two stops and kept the bottom as it was."]],
);
answer(
  ["hero-background:1", 1],
  { id: 906, anchor: { type: "point", x: 0.72, y: 0.62 }, tone: null, text: "This spot flickers" },
  [["hero-background:2", 1, "Pinned the light layer; it no longer redraws on scroll."]],
);

const VERDICTS = ["amazing", "good", "okay", "bad"] as const;
const rowOf = (r: Mock) => {
  const open = r.state === "open";
  const marked = r.samples.filter((x) => x.verdict).length;
  return {
    ref: refOf(r),
    id: r.id,
    n: r.n,
    title: r.title ?? null,
    why: open ? null : r.why,
    note: r.note,
    state: r.state,
    createdAt: r.createdAt,
    subject: r.subject,
    waits: open && newestOf(r)?.id === r.id,
    samples: r.samples.length,
    kept: r.samples.filter((x) => x.keptAt).length,
    marked,
    judges: open ? null : 1,
    goodRate: r.goodRate,
    tally: open
      ? null
      : {
          ...Object.fromEntries(
            VERDICTS.map((v) => [v, r.samples.filter((x) => x.verdict === v).length]),
          ),
          unmarked: r.samples.length - marked,
        },
    thumbs: r.samples.map((x) => ({ id: x.id, posterUrl: x.posterUrl, verdict: x.verdict })),
  };
};
const listOf = (q: Record<string, unknown>) => {
  const sort = String(q.sort ?? "waiting");
  const rows = BATCHES.map(rowOf)
    .filter(
      (r) =>
        (!q.subject || r.subject.slug === q.subject) &&
        (!q.kind || r.subject.kind === q.kind) &&
        (!q.subjects || (q.subjects as number[]).includes(r.subject.id)) &&
        (!q.state || (q.state === "waits" ? r.waits : r.state === q.state)) &&
        (!q.who || r.marked > 0),
    )
    .sort((a, b) =>
      sort === "oldest"
        ? +new Date(a.createdAt) - +new Date(b.createdAt)
        : sort === "subject"
          ? a.subject.name.localeCompare(b.subject.name) || b.n - a.n
          : sort === "good"
            ? (b.goodRate ?? -1) - (a.goodRate ?? -1)
            : sort === "waiting"
              ? Number(b.waits) - Number(a.waits) || +new Date(b.createdAt) - +new Date(a.createdAt)
              : +new Date(b.createdAt) - +new Date(a.createdAt),
    );
  const limit = Number(q.limit ?? 30);
  const at = Number(q.after ?? 0);
  return {
    rows: rows.slice(at, at + limit),
    next: at + limit < rows.length ? at + limit : null,
    waiting: rows.filter((r) => r.waits).length,
  };
};

/** The list's rows as `variants.batch` serves them (packages/variants/src/records.ts `rowOf`). */
export const BATCH_ROWS = BATCHES.map(rowOf).map((r) => ({
  id: r.id,
  name: r.title ?? `Batch ${r.n}`,
  n: r.n,
  subject: r.subject.name,
  kind: r.subject.kind,
  state: r.waits ? "waiting" : r.state === "open" ? "replaced" : "closed",
  marked: `${r.marked} of ${r.samples}`,
  goodRate: r.goodRate,
  kept: r.kept,
  judges: r.judges,
  folder: r.subject.kind === "video" ? "Spring launch" : null,
  yours: r.marked > 0 ? "yes" : "no",
  created: r.createdAt,
  why: r.why,
  note: r.note,
}));
/** Each card's strip, as packages/variants records.ts sends it: the first 8 stills, null where none. */
export const BATCH_THUMBS = Object.fromEntries(
  BATCHES.flatMap((b) => {
    const stills = b.samples.slice(0, 8).map((x) => x.posterUrl ?? null);
    const url = stills.find((x) => x !== null);
    return url
      ? [[String(b.id), { url, kind: "image" as const, stills, total: b.samples.length }]]
      : [];
  }),
);

export const VARIANTS_ANSWERS: Answers = {
  ...BOARD_ANSWERS,
  "variants/batches": (b: Record<string, unknown>) => listOf(b),
  "variants/batch": (b: Record<string, unknown>) => {
    const r = BATCHES.find((x) => refOf(x) === b.ref || String(x.id) === String(b.ref));
    if (!r) return refuse(404, `no batch ${String(b.ref)}`);
    return wholeOf(r);
  },
  "variants/queue": [STYLES, VIDEO, PAGE, COPY],
  "variants/subjects": [
    TREE_SUBJECT.subject,
    NOTES_ONLY.subject,
    SUBJECT.subject,
    { ...VIDEO.subject, state: "open", samples: 3, kept: 0, toPick: 3 },
  ],
  "variants/subject": (b: Record<string, unknown>) =>
    b.id === TREE_SUBJECT.subject.id
      ? TREE_SUBJECT
      : b.id === NOTES_ONLY.subject.id
        ? NOTES_ONLY
        : SUBJECT,
  "variants/judge": (b: Record<string, unknown>) => ({
    id: b.sample,
    by: "person@example.com",
    score: b.score,
    verdict: b.verdict,
  }),
  "variants/note": (b: Record<string, unknown>) => ({ id: Math.floor(Math.random() * 1e6), ...b }),
  "variants/unnote": { done: [] },
  "variants/keep": { id: 0, keptAt: null },
  "variants/close": { id: 7, subjectId: 2 },
  "variants/steer": (b: Record<string, unknown>) => ({ id: Math.floor(Math.random() * 1e6), ...b }),
  "variants/unsteer": { id: 0 },
  "variants/rename": (b: Record<string, unknown>) => ({
    id: b.subject ?? b.batch ?? b.sample,
    name: b.name ?? null,
  }),
};
