/**
 * Record types (console standard, S1). A product declares each kind of row it shows once, as
 * plain data: the server builds every query from it (`./records-serve.ts`) and the web draws
 * from the server's `recordsTypes` answer plus `KINDS` here. No React, no database at runtime.
 *
 * A field reads one column of the record's SQL view, cast once by its kind, so a filter, a sort
 * and a page cursor compare the same values.
 */
import type { Queryable } from "@wren/db";
import type { ZodType } from "zod";
import { APPS, type App, isChannel, type Permission } from "./access.js";
import { type Words, wordsOf } from "./model-labels.js";
import { accountChoices, recordAccount } from "./record-accounts.js";
import { codeLabel } from "./template-labels.js";

/** good green, warn amber, bad red, neutral gray. */
export type Tone = "good" | "warn" | "bad" | "neutral";
export type Op = "eq" | "in" | "contains" | "gte" | "lte" | "empty";
export interface State {
  label: string;
  tone: Tone;
  /** It names a platform or channel: the shell draws this mark in place of the tone's dot. */
  mark?: Mark;
  /** It names a kind of thing: a swatch in this of the kit's 8 tints (0 to 7), in place of the dot. */
  tint?: number;
  /**
   * A lane colour, 0 to 7 (`--ui-line-N`, the Map's lines): a stage drawn as a square before its
   * label. `-1` is a square in ink-3 (no lane: the Map's outreach grey). It wins over `tint`.
   */
  line?: number;
  /** What the state means and what moves a row on from it: the hover on its chip. */
  about?: string;
}

/**
 * The platforms and channels the kit draws a mark for (`PlatformMark` in `@wren/ui`): one rule
 * for every screen (designs/2026-10-07-visual-cues.md). A platform, site or channel shows its
 * mark; a kind of thing (campaign, stage, type) a tint; a state keeps its tone's dot.
 */
export const MARKS = [
  "youtube",
  "linkedin",
  "instagram",
  "threads",
  "x",
  "tiktok",
  "reddit",
  "facebook",
  "meta",
  "discord",
  "google",
  "whatsapp",
  "podcast",
  "email",
  "text",
  "call",
  "dm",
  "web",
] as const;
export type Mark = (typeof MARKS)[number];
/** Other keys records use for the same platform or channel. */
const MARK_ALIASES: Readonly<Record<string, Mark>> = {
  twitter: "x",
  ig: "instagram",
  fb: "facebook",
  gmail: "google",
  google_ads: "google",
  google_business: "google",
  linkedin_page: "linkedin",
  mail: "email",
  newsletter: "email",
  sms: "text",
  texts: "text",
  phone: "call",
  voice: "call",
  calls: "call",
  dms: "dm",
  site: "web",
  lander: "web",
  website: "web",
  podcasts: "podcast",
};
/** The mark a key names ("youtube", "sms" as text), or none. */
export function markOf(key: string): Mark | undefined {
  const k = key.toLowerCase();
  return (MARKS as readonly string[]).includes(k) ? (k as Mark) : MARK_ALIASES[k];
}
/** Hosts of the platforms we mark, by their registrable name. */
const HOSTS: Readonly<Record<string, Mark>> = {
  "youtube.com": "youtube",
  "youtu.be": "youtube",
  "linkedin.com": "linkedin",
  "instagram.com": "instagram",
  "threads.net": "threads",
  "threads.com": "threads",
  "x.com": "x",
  "twitter.com": "x",
  "tiktok.com": "tiktok",
  "reddit.com": "reddit",
  "facebook.com": "facebook",
  "fb.com": "facebook",
  "meta.com": "meta",
  "discord.com": "discord",
  "discord.gg": "discord",
  "google.com": "google",
  "whatsapp.com": "whatsapp",
  "wa.me": "whatsapp",
  "podcasts.apple.com": "podcast",
};
/** A host's mark ("www.reddit.com/r/x" is Reddit; a bare site key like "youtube" too), or none. */
export function markOfHost(site: string): Mark | undefined {
  const host = (site.replace(/^[a-z]+:\/\//i, "").split("/")[0] ?? "").toLowerCase();
  const parts = host.split(".");
  if (parts.length === 1) return markOf(host);
  for (let i = 0; i < parts.length - 1; i++) {
    const m = HOSTS[parts.slice(i).join(".")];
    if (m) return m;
  }
  return undefined;
}
/** A key's tint, 0 to 7: the same key always gets the same one. */
export function tintOf(key: string): number {
  let h = 0;
  for (const ch of key) h = (h * 31 + (ch.codePointAt(0) ?? 0)) >>> 0;
  return h % 8;
}
/**
 * States that name platforms, channels or kinds of things, with their cue: a known platform or
 * channel gets its mark (or the one `marks` names), any other key a stable tint. Tones stay, so
 * a filter and a CSV read the same.
 */
export function cued<K extends string>(
  states: Readonly<Record<K, State>>,
  marks?: Readonly<Partial<Record<K, Mark>>>,
): Record<K, State> {
  return Object.fromEntries(
    (Object.entries(states) as Array<[K, State]>).map(([k, s]) => {
      const mark = marks?.[k] ?? markOf(k);
      return [k, mark ? { ...s, mark } : { ...s, tint: tintOf(k) }];
    }),
  ) as Record<K, State>;
}
/** What a cell holds once it leaves the server. */
export type Cell =
  | string
  | number
  | null
  | { name: string; domain: string | null }
  | { amount: number; currency: string }
  | { n: number; of: number };

interface KindFacts {
  /** How the column is cast: states sort in their declared order. */
  sql: "text" | "numeric" | "timestamptz" | "state";
  ops: readonly Op[];
  sortable: boolean;
  /** `q` matches it. */
  searchable: boolean;
  /** It names someone or a firm: the demo never filters, sorts or searches it (`allowed`). */
  masked: boolean;
  /** Its list column; null keeps it to the record's detail. */
  column: Column | null;
  /** Its CSV cell. */
  csv(cell: Cell, field: Field): string | number | null;
}

const NUMBERS = ["eq", "gte", "lte", "empty"] as const;
const plain = (c: Cell) => (c === null || typeof c === "object" ? null : c);
const label = (c: Cell, f: Field) => (typeof c === "string" ? (f.states?.[c]?.label ?? c) : null);
const pct = (x: number) => `${Math.round(x * 1000) / 10}%`;
/**
 * A list column: `width` is its preset when there are no rows; with rows it fits its head and
 * widest cell, never past `max` px. A column cut at its max takes a share of the spare room.
 */
export interface Column {
  align: "start" | "end";
  width: "s" | "m" | "l";
  max: number;
}
/** Words: a name or a firm stays whole up to here; longer text yields to the room left. */
const left = { align: "start", width: "m", max: 280 } as const;
/** Numbers and dates: their widest cell, never wide. */
const right = { align: "end", width: "s", max: 160 } as const;
/** A state: its labels are short, and each one shows whole (the preset fits the longest). */
const state = { align: "start", width: "s", max: 200 } as const;

export const KINDS = {
  text: {
    sql: "text",
    ops: ["eq", "in", "contains", "empty"],
    sortable: true,
    searchable: true,
    masked: false,
    column: left,
    csv: (c, f) => (f.words && typeof c === "string" ? wordsOf(f.words, c) : plain(c)),
  },
  name: {
    sql: "text",
    ops: ["contains", "empty"],
    sortable: true,
    searchable: true,
    masked: true,
    column: left,
    csv: plain,
  },
  company: {
    sql: "text",
    ops: ["eq", "in", "contains", "empty"],
    sortable: true,
    searchable: true,
    masked: true,
    column: left,
    csv: (c) => (c && typeof c === "object" && "name" in c ? c.name : null),
  },
  status: {
    sql: "state",
    ops: ["in"],
    sortable: true,
    searchable: false,
    masked: false,
    column: state,
    csv: label,
  },
  number: {
    sql: "numeric",
    ops: NUMBERS,
    sortable: true,
    searchable: false,
    masked: false,
    column: right,
    csv: plain,
  },
  money: {
    sql: "numeric",
    ops: NUMBERS,
    sortable: true,
    searchable: false,
    masked: false,
    column: right,
    csv: (c) =>
      c && typeof c === "object" && "amount" in c ? `${c.amount.toFixed(2)} ${c.currency}` : null,
  },
  /**
   * One of a set that can grow (a niche): the cell keeps its key ("sec_ria"), so filters and
   * sorts compare keys, and shows its label ("SEC RIA") from the field's `choices`, else the
   * key as words ("EmailOpenerFill" reads "Compose scheduler").
   */
  choice: {
    sql: "text",
    ops: ["eq", "in", "empty"],
    sortable: true,
    // Search matches its key or its label ("SEC RIA" finds "sec_ria").
    searchable: true,
    masked: false,
    column: left,
    csv: (c, f) => (typeof c === "string" ? (f.choices?.()[c] ?? codeLabel(c)) : null),
  },
  /** A share from 0 to 1. */
  percent: {
    sql: "numeric",
    ops: NUMBERS,
    sortable: true,
    searchable: false,
    masked: false,
    column: right,
    csv: (c) => (typeof c === "number" ? pct(c) : null),
  },
  /** n of m: filters and sorts by n / m. */
  rate: {
    sql: "numeric",
    ops: ["gte", "lte"],
    sortable: true,
    searchable: false,
    masked: false,
    column: right,
    csv: (c) => (c && typeof c === "object" && "n" in c ? `${c.n} of ${c.of}` : null),
  },
  /** Seconds: how long something took ("38s", "2m 5s" on screen); a CSV cell keeps the seconds. */
  duration: {
    sql: "numeric",
    ops: NUMBERS,
    sortable: true,
    searchable: false,
    masked: false,
    column: right,
    csv: plain,
  },
  /** ISO; a CSV cell keeps the exact time. */
  date: {
    sql: "timestamptz",
    ops: ["gte", "lte", "empty"],
    sortable: true,
    searchable: false,
    masked: false,
    column: right,
    csv: plain,
  },
  /**
   * Several of its `states` at once ("email,text"): a filter matches a row with any picked one.
   * ponytail: kept as comma-joined text, so a state can't hold a comma; a text[] column if one must.
   */
  tags: {
    sql: "state",
    ops: ["in"],
    sortable: false,
    searchable: false,
    masked: false,
    column: left,
    csv: (c, f) =>
      typeof c === "string" && c
        ? c
            .split(",")
            .map((s) => f.states?.[s]?.label ?? s)
            .join(", ")
        : null,
  },
  /** An email check: valid, risky, catch_all, invalid. */
  verdict: {
    sql: "state",
    ops: ["in", "empty"],
    sortable: false,
    searchable: false,
    masked: false,
    column: state,
    csv: label,
  },
  score: {
    sql: "numeric",
    ops: NUMBERS,
    sortable: true,
    searchable: false,
    masked: false,
    column: right,
    csv: plain,
  },
  link: {
    sql: "text",
    ops: ["empty"],
    sortable: false,
    searchable: false,
    masked: false,
    // A link reads as its host ("northwind.example") or "Open".
    column: { align: "start", width: "s", max: 220 },
    csv: plain,
  },
  /**
   * Who or what made a row: a person's email ("ana@firm.example"), or a machine as "<what>:<which>"
   * ("pipeline:compose", "import:leads.csv", "form:lander"). It can name someone: masked.
   */
  actor: {
    sql: "text",
    ops: ["eq", "in", "contains", "empty"],
    sortable: true,
    searchable: true,
    masked: true,
    column: left,
    csv: plain,
  },
  /** Long text with its line breaks (an email's copy): its own section on the page, never a column. */
  prose: {
    sql: "text",
    ops: ["contains", "empty"],
    sortable: false,
    searchable: true,
    masked: false,
    column: null,
    csv: plain,
  },
  /** Text with source marks (`[f12]`); the record's `load` answers the sources they name. */
  cited: {
    sql: "text",
    ops: ["contains", "empty"],
    sortable: false,
    searchable: true,
    masked: false,
    column: null,
    csv: plain,
  },
} as const satisfies Record<string, KindFacts>;
export type Kind = keyof typeof KINDS;

export const VERDICTS: Readonly<Record<string, State>> = {
  valid: { label: "Valid", tone: "good", about: "The mailbox answered and takes mail." },
  catch_all: {
    label: "Catch-all",
    tone: "warn",
    about: "The domain accepts every address, so this one cannot be confirmed.",
  },
  risky: {
    label: "Risky",
    tone: "warn",
    about: "The check could not say for sure. A send may bounce.",
  },
  invalid: {
    label: "Invalid",
    tone: "bad",
    about: "The mailbox does not exist. It is not sent to.",
  },
};

export interface Field {
  kind: Kind;
  label: string;
  /** The view's column; the key in snake_case when absent. */
  from?: string;
  /** status, verdict: each state, in the order they sort. */
  states?: Readonly<Record<string, State>>;
  /**
   * choice: each key's label, read when asked, so a set registered after import (the niches,
   * through `nameParts`) is in it.
   */
  choices?: () => Readonly<Record<string, string>>;
  /** An account field: only accounts on these platforms (a Reddit-only list offers no LinkedIn). */
  platforms?: readonly string[];
  /** company: the column with its domain. */
  domain?: string;
  /** money: the column with each row's currency code. */
  currency?: string;
  /** rate: the column with the count it is out of. */
  of?: string;
  /** score: its top. */
  max?: number;
  /** false: no footer total, for a column too costly to compute over every row. */
  total?: false;
  /** text: a name from code, read as words on screen and in a CSV (`named`), or a model's label. */
  words?: Words;
  /** date: a month's row reads "Oct 2026", not "6 days ago". */
  grain?: "month";
  /**
   * text: the `{slot}`s its value may hold, each with the words shown in its place ("{name}" as
   * "Recruiter's name"). The value itself, and an edit of it, keep the braces.
   */
  slots?: Readonly<Record<string, string>>;
  /** false: no list column, only the record's page and search ("mail:104" behind its title). */
  listed?: false;
  /**
   * Its heading on a record's page; ungrouped fields come first. An actor and the created and
   * updated dates default to "System", drawn last and folded.
   */
  group?: string;
}
type Opts = Partial<Omit<Field, "kind" | "label">>;
type Draft = Omit<Field, "label"> & { label?: string };
const kind =
  (k: Kind) =>
  (label?: string, opts: Opts = {}): Draft => ({ kind: k, ...opts, ...(label ? { label } : {}) });

export const text = kind("text");
export const name = kind("name");
export const company = kind("company");
export const number = kind("number");
export const money = (label?: string, opts: Opts = {}) =>
  kind("money")(label, { currency: "currency", ...opts });
export const percent = kind("percent");
export const date = kind("date");
export const duration = kind("duration");
export const link = kind("link");
export const cited = kind("cited");
export const prose = kind("prose");
export const actor = kind("actor");
export const score = (label?: string, opts: Opts = {}) =>
  kind("score")(label, { max: 100, ...opts });
export const status = (states: Record<string, State>, label?: string, opts: Opts = {}) =>
  kind("status")(label, { states, ...opts });
export const choice = (
  choices: () => Readonly<Record<string, string>>,
  label?: string,
  opts: Opts = {},
) => kind("choice")(label, { choices, ...opts });
/**
 * The account a row is on (the login it was sent from or reached): its key, shown as the
 * account's label ("u/<handle>"). A record names this field in `account`.
 */
export const accountField = (label = "Account", opts: Opts = {}) =>
  choice(accountChoices, label, opts);
/**
 * Text that names something in code (a service, a stage, a niche key): shown and exported as
 * words ("EmailOpenerFill" reads "Compose scheduler"), searched and filtered as stored.
 */
export const named = (label?: string, opts: Opts = {}) => text(label, { words: true, ...opts });
/** A model's id ("cohere:command-a-03-2025"), shown as its label ("Command A"), the id on hover. */
export const modelName = (label?: string, opts: Opts = {}) =>
  text(label ?? "Model", { words: "model", ...opts });
export const tags = (states: Record<string, State>, label?: string, opts: Opts = {}) =>
  kind("tags")(label, { states, ...opts });
export const verdict = (label?: string, opts: Opts = {}) =>
  kind("verdict")(label, { states: VERDICTS, ...opts });
export const rate = (of: string, label?: string, opts: Opts = {}) =>
  kind("rate")(label, { of, ...opts });

/**
 * A field's filter: a value (eq, or in for a status), a list (in), or ops (`{gte: 3}`,
 * `{empty: true}`). Every clause must hold.
 */
export type Filter = string | number | readonly (string | number)[] | Partial<Record<Op, unknown>>;
export type Where = Readonly<Record<string, Filter>>;
export interface SavedView {
  id: string;
  label: string;
  where?: Where;
  /** A sortable field, "-" first for descending: "-score". */
  sort?: string;
  /** The date field its stats count by (`recordsStats`): "received". */
  at?: string;
  /**
   * What the tab says on hover, in plain words. Absent, it is read from `where` and `sort`
   * ("Type: comment or dm · Sort: newest first"); write one when that reads worse than a sentence.
   */
  hint?: string;
  /**
   * Kept to the signed-in person: the text or actor field holding their address ("owner"). The
   * view's rows, counts and stats are theirs only; with nobody signed in, it has none.
   */
  mine?: string;
}

/**
 * Who reads a list, for what is theirs: a view's `mine`, a type's `mine`, a type's `rows`. Their
 * address, lowercased, and whether they're on Wren's team. Null for the demo, View as, the CLI.
 */
export interface Me {
  email: string;
  team: boolean;
}

/** The kinds a `mine` field may be: they hold an address as text. */
const MINE_KINDS: ReadonlySet<Kind> = new Set<Kind>(["text", "actor"]);

/** A patch or a record's editable values, by field key. */
export type Values = Record<string, unknown>;

/**
 * What may change on a record, and how (`./edits.ts`, designs/2026-10-06-edits-claude-templates.md).
 * The records layer serves edit, history, undo and Ask Claude from it; the store only reads and
 * writes. Every edit is checked against `patch` then `check`, compare-and-swaps on the values'
 * version, and leaves a `changes` row.
 */
export interface RecordEdits {
  /** The fields a person changes in place, each a field of the record, in the form's order. */
  fields: readonly string[];
  /** Every key a patch may set (Claude's may set more than the form shows): partial and strict. */
  patch: ZodType<Values>;
  /** What the schema can't say (a slot's rules, a range past the end): what's wrong, or null. */
  check?: (
    patch: Values,
    now: Values,
    db: Queryable,
    id: string,
  ) => Promise<string | null> | string | null;
  /** The values a patch may set, as they are now; null when there's no such record. */
  read: (db: Queryable, id: string) => Promise<Values | null>;
  /** Write a checked patch, inside the edit's transaction; `by` is who pressed Save or Accept. */
  write: (db: Queryable, id: string, patch: Values, by: string) => Promise<void>;
  /** What Ask Claude reads past the record: the lead, the playbook or SOP, the numbers. */
  context?: (db: Queryable, id: string) => Promise<string | null>;
  /** What Claude is told the record is for, one line: "A cold text's words; it must say STOP." */
  about?: string;
  /** What editing needs at Wren; `run` when left out. Settings need `manage`. */
  needs?: "run" | "manage";
}

/** The kinds a person edits in place: one input each. */
export const EDITABLE: ReadonlySet<Kind> = new Set<Kind>([
  "text",
  "prose",
  "number",
  "money",
  "status",
  // A pick list: an account field's reassign (a place to another of our accounts).
  "choice",
  "tags",
  "link",
  "date",
]);

interface RecordDecl<F extends Record<string, Draft>> {
  /** "<product>.<thing>": "reactivation.person". */
  id: string;
  name: { one: string; many: string };
  /** The SQL view behind it, one row per record. */
  view?: string;
  /**
   * Or its rows from outside the database (Restate's state, the roster), keyed by column like a
   * view's. They are read once per request and queried as a table, so every filter, sort, page
   * and count is the same SQL. For a few hundred rows, not thousands.
   */
  rows?: (db: Queryable, me?: Me | null) => Promise<Record<string, unknown>[]>;
  /**
   * Every row is one person's: the text or actor field holding their address ("who"). Each read
   * keeps the signed-in person's rows only, as a fence does: lists, counts, stats and get.
   */
  mine?: string;
  /** The view's unique column. */
  key: string;
  title: keyof F & string;
  subtitle?: keyof F & string;
  fields: F;
  /** Tabs, the first opened by default. */
  views: readonly SavedView[];
  /**
   * The field the list's "By" button folds its rows on (Table | By Type). Absent: the platform,
   * else the first status, else the first choice. It must hold states.
   */
  by?: keyof F & string;
  /**
   * The filters always on the bar, one click each (`quickFilters` in @wren/ui). Absent: the
   * platform field first, then a few short pick lists.
   */
  quick?: readonly string[];
  /**
   * The field holding the account each row is on (`accountField`): the bar's Account filter,
   * its column and Group by account. Every record that has an account declares it here.
   */
  account?: keyof F & string;
  /** Records that point at this one: `by` is their view's column holding this key. */
  related?: readonly { record: string; by: string }[];
  /**
   * A view of (`by`, at, what) lines about one record, newest first; `seq`, a column that breaks
   * a tie in `at`, the higher written later. `label` names its tab ("Touches"; else "Activity"),
   * `empty` says what shows there when nothing has yet. `link` and `context` name columns of
   * the line's own page and the place it sits: a line then opens its page in a new tab, or says
   * it has none and shows the place.
   */
  activity?: {
    view: string;
    by: string;
    seq?: string;
    label?: string;
    empty?: string;
    link?: string;
    context?: string;
  };
  /** Action ids the web offers on it. */
  actions?: readonly string[];
  /** What opening it needs past `read` (`@wren/core/access`): Wren's Money records need `money`. */
  needs?: Permission;
  /**
   * The draft record items behind a row (`draft:<id>`, designs/2026-10-07-training-record.md): a
   * JSONL export carries their training records, and the list offers it.
   */
  drafts?: (id: string) => readonly string[];
  /** What the detail adds past the row (a brief's sources); null when there's none. */
  load?: (db: Queryable, id: string) => Promise<object | null>;
  /**
   * A picture per row for a list's cards (a draft's image or poster, a video's cover): a link
   * for each of the page's rows that has one, by id. Read only when a card view asks
   * (`ListAsk.thumbs`), never for the demo.
   */
  thumbs?: (db: Queryable, ids: readonly string[]) => Promise<Record<string, Thumb>>;
  /**
   * Rows that belong together shown as one (`foldRows`): one person's messages in one thread.
   * `rows` types only; filters, counts and sorts read the folded rows.
   */
  fold?: RecordFold;
  /** What a person or Claude may change on it; absent, it's read only. */
  edits?: RecordEdits;
  /** The app it belongs to (`APPS` in `./access.ts`): what a grant's `apps` names. */
  app: App;
  /**
   * Its channel (`ACCESS_CHANNELS`): one for every row, a field holding it per row, or null when
   * it has none. A login limited to channels sees only rows on theirs.
   */
  channel: RecordChannel;
  /**
   * The handlers its actions call ("Service/handler"), each with the input key that names the
   * row. A login limited to some apps or channels may call these on a row it may act on, and
   * no other handler.
   */
  calls?: Readonly<Record<string, string>>;
  /**
   * It takes custom fields (designs/2026-10-09-custom-fields.md): the owner whose fields it
   * shows, in the database its rows sit in. `keys` is filled per request (`withCustomFields`),
   * each a field `x_<key>` on the type.
   */
  custom?: {
    owner: string | null;
    /** Is `id` a row of this type (the owner's)? A type without `edits` must say. */
    exists?: (db: Queryable, id: string) => Promise<boolean>;
    keys?: readonly string[];
  };
}
/** The column, and field key, of a custom field on a record type. */
export const customColumn = (key: string) => `x_${key}`;
/** The currency column a custom money field reads. */
export const CUSTOM_CURRENCY = "x__currency";
/** A row's picture on its card: a link the browser opens, and whether it plays. */
export interface Thumb {
  url: string;
  kind: "image" | "video";
  /** Every part's still, in shown order (a batch's samples); null = none yet. Card media "strip". */
  stills?: (string | null)[];
  /** how many parts in all, when `stills` holds only the first few */
  total?: number;
}

/** A record type's channel: one, a field holding it, or none. */
type RecordChannel = string | { field: string } | null;
/**
 * How a type folds its rows (designs/2026-10-15-engage-threads.md). Rows with one `by` key show
 * as one: the latest still-open one stands for the group (else its latest), so acting on the row
 * answers that one. The group's newest time goes in `at`, its oldest open one in `due`, and every
 * row of it, newest first, in the `into` field as `FoldMessage`s.
 */
export interface RecordFold {
  /** The group a raw row is in; null: a row of its own. */
  by: (row: Readonly<Record<string, unknown>>) => string | null;
  /** Each row's time column (ISO text). */
  at: string;
  /** Whether a row still waits on us. */
  open: (row: Readonly<Record<string, unknown>>) => boolean;
  /** Each row's words, and its state column. */
  text: string;
  state: string;
  /** The column the earliest open row's time goes in: the group's due. */
  due?: string;
  /** The field (a text field, unlisted) the group's messages are written to, as JSON. */
  into: string;
}

/** One message in a folded row's stack. */
export interface FoldMessage {
  id: string;
  text: string;
  at: string;
  state: string;
  open: boolean;
}

const timeOf = (v: unknown) =>
  (typeof v === "string" ? Date.parse(v) : v instanceof Date ? v.getTime() : 0) || 0;

/**
 * Rows folded by `fold.by`: one per group, in the first member's place. A group of one keeps its
 * row and gets its one message too, so every row reads the same.
 */
export function foldRows<R extends Record<string, unknown>>(
  rows: readonly R[],
  fold: RecordFold,
  key: string,
): R[] {
  const groups = new Map<string, R[]>();
  const order: Array<R | string> = [];
  for (const r of rows) {
    const g = fold.by(r);
    if (g === null) {
      order.push(r);
      continue;
    }
    const got = groups.get(g);
    if (got) got.push(r);
    else {
      groups.set(g, [r]);
      order.push(g);
    }
  }
  const newest = (a: R, b: R) =>
    timeOf(b[fold.at]) - timeOf(a[fold.at]) || String(b[key]).localeCompare(String(a[key]));
  return order.map((o) => {
    if (typeof o !== "string") return o;
    const all = [...(groups.get(o) ?? [])].sort(newest);
    const open = all.filter((r) => fold.open(r));
    const lead = open[0] ?? all[0];
    if (!lead) throw new Error("foldRows: an empty group");
    const messages: FoldMessage[] = all.map((r) => ({
      id: String(r[key]),
      text: String(r[fold.text] ?? ""),
      at: String(r[fold.at] ?? ""),
      state: String(r[fold.state] ?? ""),
      open: fold.open(r),
    }));
    const first = open[open.length - 1];
    return {
      ...lead,
      [fold.at]: all[0]?.[fold.at] ?? lead[fold.at],
      ...(fold.due && first ? { [fold.due]: first[fold.at] } : {}),
      [fold.into]: messages,
    };
  });
}

export type RecordType = Omit<RecordDecl<Record<string, Draft>>, "fields"> & {
  fields: Readonly<Record<string, Field>>;
};

/** A browser asked for something the declaration doesn't allow; the server answers 400. */
export class BadAsk extends Error {}

/** One checked clause: the field, its op, a value fit to bind. */
export interface Clause {
  field: string;
  op: Op;
  value: string | number | boolean | (string | number)[];
}

const MAX_TEXT = 200;
const MAX_IN = 100;

function checked(f: Field, v: unknown): string | number {
  const facts = KINDS[f.kind];
  if (facts.sql === "numeric") {
    const n =
      typeof v === "number" ? v : typeof v === "string" && v.trim() ? Number(v) : Number.NaN;
    if (!Number.isFinite(n)) throw new BadAsk(`${f.label} takes a number`);
    return n;
  }
  if (typeof v !== "string" || v.length > MAX_TEXT) throw new BadAsk(`${f.label} takes text`);
  if (facts.sql === "state" && !Object.hasOwn(f.states ?? {}, v))
    throw new BadAsk(`${f.label} has no such state`);
  if (facts.sql === "timestamptz" && Number.isNaN(Date.parse(v)))
    throw new BadAsk(`${f.label} takes a date`);
  return v;
}

function clause(f: Field, field: string, op: Op, v: unknown): Clause {
  if (!(KINDS[f.kind].ops as readonly Op[]).includes(op))
    throw new BadAsk(`${f.label} can't be filtered that way`);
  if (op === "empty") {
    if (typeof v !== "boolean") throw new BadAsk("empty takes true or false");
    return { field, op, value: v };
  }
  if (op === "in") {
    if (!Array.isArray(v) || v.length === 0 || v.length > MAX_IN)
      throw new BadAsk(`${f.label} takes a list of 1 to ${MAX_IN}`);
    return { field, op, value: v.map((x) => checked(f, x)) };
  }
  return { field, op, value: checked(f, v) };
}

/** A `where` from a declaration or a browser, checked field by field. */
export function clausesOf(type: RecordType, where: unknown): Clause[] {
  if (where === undefined || where === null) return [];
  if (typeof where !== "object" || Array.isArray(where)) throw new BadAsk("where takes an object");
  const out: Clause[] = [];
  for (const [key, filter] of Object.entries(where)) {
    const f = Object.hasOwn(type.fields, key) ? type.fields[key] : undefined;
    if (!f) throw new BadAsk(`no such field on ${type.name.many}`);
    const ops = KINDS[f.kind].ops as readonly Op[];
    if (Array.isArray(filter)) out.push(clause(f, key, "in", filter));
    else if (filter !== null && typeof filter === "object") {
      const entries = Object.entries(filter);
      if (!entries.length) throw new BadAsk(`${f.label} takes an op`);
      for (const [op, v] of entries) out.push(clause(f, key, op as Op, v));
    } else
      out.push(
        clause(f, key, ops.includes("eq") ? "eq" : "in", ops.includes("eq") ? filter : [filter]),
      );
  }
  return out;
}

/** "-score" as the field and direction; it must be a sortable field. */
export function sortOf(type: RecordType, sort: unknown): { field: string; desc: boolean } {
  if (typeof sort !== "string") throw new BadAsk("sort takes a field name");
  const desc = sort.startsWith("-");
  const field = desc ? sort.slice(1) : sort;
  const f = Object.hasOwn(type.fields, field) ? type.fields[field] : undefined;
  if (!f || !KINDS[f.kind].sortable) throw new BadAsk(`${type.name.many} don't sort that way`);
  return { field, desc };
}

const snake = (s: string) => s.replace(/[A-Z]/g, (c) => `_${c.toLowerCase()}`);
const words = (s: string) => {
  const w = snake(s).replaceAll("_", " ");
  return w.charAt(0).toUpperCase() + w.slice(1);
};
const IDENT = /^[a-z_][a-z0-9_]*(\.[a-z_][a-z0-9_]*)?$/;
/** The group that folds last on a record's page. */
export const SYSTEM = "System";
const SYSTEM_KEYS = new Set(["created", "updated", "createdAt", "updatedAt"]);
const groupOf = (key: string, d: Draft) =>
  d.group ??
  (d.kind === "actor" || (d.kind === "date" && SYSTEM_KEYS.has(key)) ? SYSTEM : undefined);

/**
 * A record type from its declaration: labels filled from keys, columns named, and every name,
 * view and filter checked now, so a typo fails at import, not on a page.
 */
export function defineRecord<F extends Record<string, Draft>>(decl: RecordDecl<F>): RecordType {
  const fields: Record<string, Field> = {};
  for (const [key, d] of Object.entries(decl.fields)) {
    if (key === "id") throw new Error(`${decl.id}: "id" is the key; name the field otherwise`);
    const group = groupOf(key, d);
    fields[key] = {
      ...d,
      label: d.label ?? words(key),
      from: d.from ?? snake(key),
      ...(group ? { group } : {}),
    };
  }
  const type: RecordType = { ...decl, fields };
  if (!decl.view === !decl.rows) throw new Error(`${decl.id}: needs a view or rows, not both`);
  const columns = [
    decl.view,
    decl.key,
    ...(decl.related ?? []).map((r) => r.by),
    ...(decl.activity
      ? [
          decl.activity.view,
          decl.activity.by,
          decl.activity.seq,
          decl.activity.link,
          decl.activity.context,
        ]
      : []),
    ...Object.values(fields).flatMap((f) => [f.from, f.domain, f.currency, f.of]),
  ];
  for (const c of columns)
    if (c !== undefined && !IDENT.test(c)) throw new Error(`${decl.id}: bad column ${c}`);
  for (const f of Object.values(fields)) {
    if (KINDS[f.kind].sql === "state" && !Object.keys(f.states ?? {}).length)
      throw new Error(`${decl.id}: ${f.label} needs states`);
    if (f.kind === "rate" && !f.of) throw new Error(`${decl.id}: ${f.label} needs of`);
    if (f.kind === "choice" && !f.choices) throw new Error(`${decl.id}: ${f.label} needs choices`);
  }
  for (const k of [decl.title, decl.subtitle])
    if (k !== undefined && !Object.hasOwn(fields, k)) throw new Error(`${decl.id}: no field ${k}`);
  if (decl.account !== undefined) {
    const f = Object.hasOwn(fields, decl.account) ? fields[decl.account] : undefined;
    if (f?.kind !== "choice" || f.choices !== accountChoices)
      throw new Error(`${decl.id}: its account ${decl.account} must be an accountField`);
  }
  if (decl.fold) {
    if (!decl.rows) throw new Error(`${decl.id}: a fold folds rows, not a view`);
    const into = fields[decl.fold.into];
    if (into?.kind !== "text" || into.from !== decl.fold.into)
      throw new Error(
        `${decl.id}: its fold writes to ${decl.fold.into}, which must be a text field`,
      );
  }
  if (!decl.views.length) throw new Error(`${decl.id}: needs a view`);
  if (new Set(decl.views.map((v) => v.id)).size !== decl.views.length)
    throw new Error(`${decl.id}: view ids repeat`);
  const mineOk = (key: string | undefined, what: string) => {
    if (key === undefined) return;
    const f = Object.hasOwn(fields, key) ? fields[key] : undefined;
    if (!f || !MINE_KINDS.has(f.kind))
      throw new Error(`${decl.id}: ${what} is mine by ${key}, not a text or actor field`);
  };
  mineOk(decl.mine, "it");
  for (const v of decl.views) {
    mineOk(v.mine, v.id);
    clausesOf(type, v.where);
    if (v.sort) sortOf(type, v.sort);
    if (v.at !== undefined && fields[v.at]?.kind !== "date")
      throw new Error(`${decl.id}: ${v.id} counts by ${v.at}, not a date field`);
  }
  if (decl.edits) checkEdits(type, decl.edits);
  checkAttributes(type);
  DECLARED.set(type.id, { app: type.app, channel: type.channel });
  if (decl.custom) CUSTOM_RECORDS.set(type.id, type.name);
  return type;
}

/** The record types that take custom fields, by id, with their names: Settings → Fields lists them. */
export const CUSTOM_RECORDS = new Map<string, { one: string; many: string }>();

/**
 * Every record type declared in this process, by id, with its app and channel: the inventory
 * test reads it after the worker is built, and Access review lists what each app holds.
 */
export const DECLARED = new Map<string, { app: string; channel: RecordChannel }>();

/** Its app is one of `APPS`; its channel one of `ACCESS_CHANNELS`, a field it has, or null. */
function checkAttributes(type: Pick<RecordType, "id" | "app" | "channel" | "fields">) {
  if (!Object.hasOwn(APPS, type.app)) throw new Error(`${type.id}: no such app ${type.app}`);
  const c = type.channel;
  if (c === null) return;
  if (typeof c === "string") {
    if (!isChannel(c)) throw new Error(`${type.id}: no such channel ${c}`);
  } else if (!Object.hasOwn(type.fields, c.field))
    throw new Error(`${type.id}: its channel is in a field it doesn't have: ${c.field}`);
}

function checkEdits(type: RecordType, edits: RecordEdits) {
  if (!edits.fields.length) throw new Error(`${type.id}: edits name no field`);
  if (!edits.patch.safeParse({}).success) throw new Error(`${type.id}: its patch must be partial`);
  for (const k of edits.fields) {
    const f = Object.hasOwn(type.fields, k) ? type.fields[k] : undefined;
    if (!f) throw new Error(`${type.id}: edits a field it doesn't have: ${k}`);
    if (!EDITABLE.has(f.kind)) throw new Error(`${type.id}: ${f.label} can't be edited in place`);
  }
}

/**
 * A record type someone else declared, made editable where its store is wired (the worker):
 * the declaring package keeps reading, the wiring adds the write.
 */
export function withEdits(type: RecordType, edits: RecordEdits): RecordType {
  const out = { ...type, edits };
  checkEdits(out, edits);
  return out;
}

/** What the web gets for a field: its kind's facts as this viewer may use them. */
export interface FieldMeta {
  key: string;
  kind: Kind;
  label: string;
  states?: Readonly<Record<string, State>>;
  max?: number;
  words?: Words;
  grain?: "month";
  slots?: Readonly<Record<string, string>>;
  ops: readonly Op[];
  sortable: boolean;
  searchable: boolean;
  column: KindFacts["column"];
  group?: string;
  /** The record's declared account field: drawn as an account badge, filtered first. */
  account?: true;
}
export interface RecordMeta {
  id: string;
  name: { one: string; many: string };
  title: string;
  subtitle: string | null;
  fields: FieldMeta[];
  views: readonly SavedView[];
  related: readonly { record: string }[];
  actions: readonly string[];
  activity: boolean;
  /** The activity tab's name and empty words, when the type gives its own. */
  activityLabel?: string;
  activityEmpty?: string;
  /** The activity lines carry an item link and a place (see `activity.link`). */
  activityLinks?: boolean;
  detail: boolean;
  /** Its rows are drafts: the list offers Export JSONL with their training records. */
  drafts?: boolean;
  /** Its rows may carry a picture (`thumbs`): a card view asks for them. */
  thumbs?: boolean;
  /** The fields a person edits in place; absent or null when it's read only. Ask Claude comes with it. */
  edits?: readonly string[] | null;
  /** What editing needs, when it isn't `run`. */
  editNeeds?: "manage";
  /** The filters always on the bar; absent = picked by the web. */
  quick?: readonly string[];
  /** The field "By" folds the rows on first; absent = the web picks (platform, status, choice). */
  by?: string;
  /** The field holding each row's account, when it has one: filter, column, group by. */
  account?: string;
  /** Its rows fold (`RecordFold`): the field holding each row's messages, as JSON. */
  fold?: string;
  /** Where its rows sit, for access checks on the web: the app, and the channel or its field. */
  app: string;
  channel: RecordChannel;
}

/**
 * What this viewer may do with a field. The demo never filters, sorts or searches a masked one,
 * never matches part of any text (substring hits would spell a hidden surname out letter by
 * letter), and sorts only by numbers, dates and states (a page marker carries the raw value).
 */
export function allowed(f: Field, demo: boolean) {
  const k = KINDS[f.kind];
  const ops = k.ops as readonly Op[];
  if (!demo) return { ops, sortable: k.sortable, searchable: k.searchable };
  if (k.masked) return { ops: [] as Op[], sortable: false, searchable: false };
  return {
    ops: ops.filter((o) => o !== "contains"),
    sortable: k.sortable && k.sql !== "text",
    searchable: false,
  };
}

/**
 * A choice's labels as states the web already draws: a picklist, a title's words. A choice names
 * a kind of thing (a campaign), so each gets its cue: a mark when it names a platform, else a tint.
 */
const statesOf = (labels: Readonly<Record<string, string>>): Record<string, State> =>
  cued(
    Object.fromEntries(
      Object.entries(labels).map(([k, label]) => [k, { label, tone: "neutral" as const }]),
    ),
  );

/** An account field's labels, each with its platform's mark. */
const accountStates = (
  labels: Readonly<Record<string, string>>,
  platforms?: readonly string[],
): Record<string, State> =>
  Object.fromEntries(
    Object.entries(labels)
      .filter(([k]) => !platforms || platforms.includes(recordAccount(k)?.platform ?? ""))
      .map(([k, label]) => {
        const mark = markOf(recordAccount(k)?.platform ?? "");
        const s: State = { label, tone: "neutral" };
        return [k, mark ? { ...s, mark } : { ...s, tint: tintOf(k) }];
      }),
  );

export function metaOf(type: RecordType, demo: boolean): RecordMeta {
  return {
    id: type.id,
    name: type.name,
    title: type.title,
    subtitle: type.subtitle ?? null,
    fields: Object.entries(type.fields).map(([key, f]) => {
      const may = allowed(f, demo);
      const states = f.choices
        ? key === type.account
          ? accountStates(f.choices(), f.platforms)
          : statesOf(f.choices())
        : f.states;
      return {
        key,
        kind: f.kind,
        label: f.label,
        ...(states ? { states } : {}),
        ...(f.max !== undefined ? { max: f.max } : {}),
        ...(f.words ? { words: f.words } : {}),
        ...(f.grain ? { grain: f.grain } : {}),
        ...(f.slots ? { slots: f.slots } : {}),
        ...may,
        column: f.listed === false ? null : KINDS[f.kind].column,
        ...(f.group ? { group: f.group } : {}),
        ...(key === type.account ? { account: true as const } : {}),
      };
    }),
    views: type.views,
    ...(type.quick ? { quick: type.quick } : {}),
    ...(type.by ? { by: type.by } : {}),
    ...(type.account ? { account: type.account } : {}),
    ...(type.fold ? { fold: type.fold.into } : {}),
    related: (type.related ?? []).map((r) => ({ record: r.record })),
    actions: type.actions ?? [],
    activity: !!type.activity,
    ...(type.activity?.label ? { activityLabel: type.activity.label } : {}),
    ...(type.activity?.empty ? { activityEmpty: type.activity.empty } : {}),
    ...(type.activity?.link ? { activityLinks: true } : {}),
    ...(type.drafts ? { drafts: true } : {}),
    ...(type.thumbs && !demo ? { thumbs: true } : {}),
    detail: !!type.load,
    // The demo reads only: its edits would land nowhere.
    edits: type.edits && !demo ? type.edits.fields : null,
    ...(type.edits?.needs === "manage" && !demo ? { editNeeds: "manage" as const } : {}),
    app: type.app,
    channel: type.channel,
  };
}

/** The CSV row of a record: its id, then each field's cell, in declaration order. */
export const csvRow = (type: RecordType, row: Record<string, Cell>): (string | number | null)[] => [
  (row.id as string | number | undefined) ?? null,
  ...Object.entries(type.fields).map(([k, f]) => KINDS[f.kind].csv(row[k] ?? null, f)),
];
