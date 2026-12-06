/**
 * Turn peek flows: one job played twice, as turns go today and with peeks, on a fixed clock.
 * Synthetic data only. The stories in `agent-peeks.stories.tsx` play them; films come from those.
 */
import type { PeekChoiceData, PeekName, PeekPlanData } from "../agent-peeks.js";
import type { AgentMessage, AgentPart } from "../agent-thread.js";

export interface FlowFrame {
  messages: AgentMessage[];
  running: boolean;
  /** Words in the box, not sent. */
  typed: string;
  reading?: string | undefined;
  /** A name the code lacks; `picked` once chosen. */
  missing?: PeekName | undefined;
  /** A picked name after its card closed; sent with the words. */
  named?: PeekName | undefined;
}

export type FlowOp = (f: FlowFrame) => FlowFrame;

export interface FlowBeat {
  /** ms from the start. */
  at: number;
  do?: FlowOp;
  /** Typed into the box, a key at a time, over `ms`. */
  type?: string;
  ms?: number;
  /** The cursor moves here, then clicks. */
  click?: (root: HTMLElement) => Element | null;
  /** The cursor clicks this field, types the words and presses Enter. */
  fill?: { field: (root: HTMLElement) => HTMLInputElement | null; text: string };
}

export interface FlowSide {
  beats: FlowBeat[];
  /** The side's cost, shown when the flow ends. */
  tally: readonly { text: string; tone: "bad" | "good" | "neutral" }[];
}

export interface Flow {
  title: string;
  /** One line over both sides, by time. */
  captions: readonly { at: number; text: string }[];
  today: FlowSide;
  peeks: FlowSide;
  /** What the agent redid once a switch or a fill landed, by call id. */
  redo: Readonly<Record<string, string>>;
  /** ms to the end. */
  length: number;
}

export const EMPTY_FRAME: FlowFrame = {
  messages: [],
  running: false,
  typed: "",
};

let n = 0;
const last = (f: FlowFrame) => f.messages.length - 1;

/** The box's words go out, with a name picked before Enter; an empty reply starts. */
export const send: FlowOp = (f) => {
  n += 1;
  const name = f.missing?.picked ? f.missing : f.named;
  const pick = name ? [{ type: "view" as const, id: `n${n}`, name: "peek.name", data: name }] : [];
  return {
    ...f,
    messages: [
      ...f.messages,
      { id: `u${n}`, role: "user", parts: [{ type: "text", text: f.typed }, ...pick] },
      { id: `a${n}`, role: "assistant", parts: [], state: "live" },
    ],
    running: true,
    typed: "",
    reading: undefined,
    missing: undefined,
    named: undefined,
  };
};

export const add =
  (...parts: AgentPart[]): FlowOp =>
  (f) => ({
    ...f,
    messages: f.messages.map((m, i) =>
      i === last(f) ? { ...m, parts: [...m.parts, ...parts] } : m,
    ),
  });

export const done: FlowOp = (f) => ({
  ...f,
  running: false,
  messages: f.messages.map((m, i) =>
    i === last(f) ? { ...m, state: "done", foot: { ms: 0, model: "claude-sonnet-5-5" } } : m,
  ),
});

/** A tool call that already returned. */
export const ran = (
  id: string,
  command: string,
  description: string,
  result = "ok",
  ms = 2_400,
): AgentPart => ({
  type: "tool",
  id,
  name: "Bash",
  input: { command, description },
  result,
  startedAt: 1,
  completedAt: 1 + ms,
});

export const edit = (id: string, file: string): AgentPart => ({
  type: "tool",
  id,
  name: "Edit",
  input: { file_path: file, old_string: "", new_string: "" },
  result: "ok",
  startedAt: 1,
  completedAt: 1_100,
});

export const say = (text: string): AgentPart => ({ type: "text", text });

export const choice = (d: PeekChoiceData): AgentPart => ({
  type: "view",
  id: d.id,
  name: "peek.choice",
  data: d,
});

export const plan = (id: string, d: PeekPlanData): AgentPart => ({
  type: "view",
  id,
  name: "peek.plan",
  data: d,
});

/** AskUserQuestion: the one question the agent waits on. */
export const wait = (
  id: string,
  question: string,
  options: readonly { label: string; description?: string }[],
): AgentPart => ({
  type: "tool",
  id,
  name: "AskUserQuestion",
  input: { questions: [{ header: "Needed first", question, multiSelect: false, options }] },
  ask: {},
});

export const reads =
  (reading?: string, missing?: PeekName): FlowOp =>
  (f) => ({ ...f, reading, missing, named: f.missing?.picked ? f.missing : f.named });

/** Ops in order. */
export const all =
  (...ops: FlowOp[]): FlowOp =>
  (f) =>
    ops.reduce((x, op) => op(x), f);

const byText = (text: string) => (root: HTMLElement) =>
  [...root.querySelectorAll("button")].findLast((b) => b.textContent?.includes(text)) ?? null;

/** A call's word in the log: a click opens its popover. */
const mark = (peek: string) => (root: HTMLElement) =>
  root.querySelector(`[data-peek="${peek}"][role="button"]`);

// the popover sits in a portal, out of the pane
const option = (peek: string, label: string) => () =>
  [...document.querySelectorAll(`[data-peek-pop="${peek}"] button`)].find((b) =>
    b.textContent?.includes(label),
  ) ?? null;

const field = (peek: string) => () =>
  document.querySelector<HTMLInputElement>(`[data-peek-pop="${peek}"] input`);

/** 1. Dev: a person knows who the file is for; the agent cannot. */
const EXPORT: Flow = {
  title: "Export the people list",
  length: 30_000,
  captions: [
    { at: 0, text: "A dev job. Only the person knows who opens the file." },
    {
      at: 6_500,
      text: "Today: the agent guesses and builds. With peeks: it asks the one thing it can't guess.",
    },
    { at: 14_000, text: "A call you switch lands at the agent's next step, in the same turn." },
    { at: 21_000, text: "A blank you fill goes in too. Nothing waits for a new turn." },
    { at: 26_500, text: "Today: a second turn redoes the export. With peeks: one turn." },
  ],
  redo: {
    fmt: "Swapped the CSV writer for .xlsx: 1 file, 1 test.",
    drop: "Dropped the column from the export and its test.",
  },
  today: {
    tally: [
      { text: "2 turns", tone: "bad" },
      { text: "Export built twice", tone: "bad" },
    ],
    beats: [
      { at: 400, type: "Add an export button to the people list.", ms: 1_600 },
      { at: 2_300, do: send },
      { at: 3_300, do: add(ran("t1", "rg -l PeopleList apps/", "Find the list")) },
      { at: 4_800, do: add(edit("t2", "apps/portal/web/src/people/export.ts")) },
      { at: 6_500, do: add(ran("t3", "pnpm vitest run export", "Test the export", "4 passed")) },
      { at: 8_000, do: all(add(say("Done. **Export** writes every column to a CSV.")), done) },
      {
        at: 11_000,
        type: "It's for clients in Excel. And leave out the internal notes.",
        ms: 2_200,
      },
      { at: 13_600, do: send },
      { at: 15_000, do: add(edit("t4", "apps/portal/web/src/people/export.ts")) },
      { at: 17_500, do: add(edit("t5", "apps/portal/web/src/people/export.test.ts")) },
      { at: 20_000, do: add(ran("t6", "pnpm vitest run export", "Test the export", "4 passed")) },
      { at: 22_000, do: all(add(say("Now .xlsx, without the notes column.")), done) },
    ],
  },
  peeks: {
    tally: [
      { text: "1 turn", tone: "good" },
      { text: "Built once", tone: "good" },
    ],
    beats: [
      { at: 400, type: "Add an export button to the people list.", ms: 1_600 },
      {
        at: 1_400,
        do: reads("Adds a download of the people list. Keeps the list as it is."),
      },
      { at: 2_300, do: send },
      {
        at: 3_300,
        do: add(
          plan("p1", {
            goal: "A button on the people list that downloads the rows you see.",
            say: "I'll add a button to the people list that downloads the rows you see as {fmt}, leaving out {drop}.",
            items: [
              {
                kind: "choice",
                id: "fmt",
                question: "File type",
                options: [{ label: "CSV" }, { label: "Excel (.xlsx)" }],
                value: "CSV",
                state: "picked",
                why: "Opens anywhere. Switch it if people open it in Excel.",
              },
              {
                kind: "blank",
                id: "drop",
                question: "Columns to leave out",
                slot: "which columns",
                hint: "Say if any column is internal",
                note: "I export every column until you say.",
              },
            ],
          }),
          wait("w1", "Who opens the file?", [
            { label: "Clients, in a spreadsheet", description: "Plain headers, no ids." },
            { label: "Our import job", description: "Ids and raw values." },
          ]),
        ),
      },
      { at: 6_200, click: byText("Clients, in a spreadsheet") },
      {
        at: 7_600,
        do: all(add(ran("t1", "rg -l PeopleList apps/", "Find the list"))),
      },
      { at: 9_200, do: add(edit("t2", "apps/portal/web/src/people/export.ts")) },
      { at: 11_000, click: mark("fmt") },
      { at: 12_000, click: option("fmt", "Excel") },
      { at: 15_000, do: add(ran("t3", "pnpm vitest run export", "Test the export", "4 passed")) },
      { at: 16_800, click: mark("drop") },
      { at: 17_800, fill: { field: field("drop"), text: "internal notes" } },
      {
        at: 23_500,
        do: all(
          add(say("Done. **Export** downloads an .xlsx for clients, without internal notes.")),
          done,
        ),
      },
    ],
  },
};

/** 2. Dev: a name that is not in the code. */
const NAME: Flow = {
  title: "A name that is not in the code",
  length: 24_000,
  captions: [
    { at: 0, text: "A dev job with a name the code doesn't have." },
    {
      at: 4_200,
      text: "With peeks, the name check runs as you type. No model, just the code's index.",
    },
    { at: 9_000, text: "Today: the agent builds a second copy of a thing that exists." },
    { at: 17_000, text: "With peeks: settled before Enter. One turn, the right part." },
  ],
  redo: {},
  today: {
    tally: [
      { text: "2 turns", tone: "bad" },
      { text: "1 table thrown away", tone: "bad" },
    ],
    beats: [
      { at: 400, type: "Show the `AuditTrail` on each account page.", ms: 2_000 },
      { at: 3_000, do: send },
      {
        at: 4_200,
        do: add(
          ran("t1", "rg -il 'audit.?trail' apps packages", "Look for an audit trail", "no matches"),
        ),
      },
      { at: 6_000, do: add(edit("t2", "apps/worker/src/schema/audit-trail.ts")) },
      { at: 7_800, do: add(edit("t3", "apps/portal/web/src/accounts/audit-trail.tsx")) },
      {
        at: 9_400,
        do: all(add(say("Added an **audit_trail** table and a panel on the account page.")), done),
      },
      { at: 12_000, type: "We already log that in the activity log. Use it.", ms: 2_000 },
      { at: 14_600, do: send },
      {
        at: 16_000,
        do: add(ran("t4", "git checkout -- apps/worker/src/schema", "Drop the new table")),
      },
      { at: 18_000, do: add(edit("t5", "apps/portal/web/src/accounts/activity.tsx")) },
      {
        at: 20_000,
        do: all(add(say("Removed the table. The panel reads the activity log.")), done),
      },
    ],
  },
  peeks: {
    tally: [
      { text: "1 turn", tone: "good" },
      { text: "Settled before Enter", tone: "good" },
    ],
    beats: [
      { at: 400, type: "Show the `AuditTrail` on each account page.", ms: 2_000 },
      {
        at: 2_600,
        do: reads(undefined, {
          typed: "AuditTrail",
          near: [
            { name: "ActivityLog", where: "packages/ui/src/activity.tsx" },
            { name: "activity_events", where: "a table in the worker" },
          ],
        }),
      },
      { at: 4_600, click: byText("ActivityLog") },
      {
        at: 5_600,
        do: reads("Shows each account's ActivityLog on its page. No new table."),
      },
      { at: 8_400, do: send },
      {
        at: 9_600,
        do: add(ran("t1", "rg -l ActivityLog apps packages", "Find the log", "3 files")),
      },
      { at: 11_000, do: add(edit("t2", "apps/portal/web/src/accounts/activity.tsx")) },
      {
        at: 12_400,
        do: all(
          add(
            choice({
              id: "rows",
              question: "Rows shown",
              options: [{ label: "Last 20" }, { label: "Last 50" }, { label: "All, paged" }],
              value: "Last 20",
              state: "picked",
              why: "Matches the people list.",
            }),
          ),
        ),
      },
      { at: 14_000, do: add(ran("t3", "pnpm vitest run activity", "Test the panel", "6 passed")) },
      {
        at: 16_000,
        do: all(add(say("The account page shows its **ActivityLog**, last 20 rows.")), done),
      },
    ],
  },
};

/** 3. Wren: a batch of links; the agent proposes keep or drop for each. */
const REVIEW: Flow = {
  title: "Reviewing a batch of links",
  length: 26_000,
  captions: [
    { at: 0, text: "A review job. The agent reads each link and proposes keep or drop." },
    {
      at: 7_000,
      text: "Today: a list of verdicts, then questions at the end. You answer in a paragraph.",
    },
    {
      at: 13_000,
      text: "With peeks: each verdict is a call you switch with one click, while it reads on.",
    },
    { at: 21_000, text: "One turn. Each call stays in the log where it was made." },
  ],
  redo: {
    l2: "Kept it and tagged it: reference.",
  },
  today: {
    tally: [
      { text: "2 turns", tone: "bad" },
      { text: "4 questions to answer", tone: "bad" },
    ],
    beats: [
      { at: 400, type: "Three new links. Thoughts?", ms: 1_200 },
      { at: 2_000, do: send },
      { at: 3_200, do: add(ran("t1", "wren source add <3 links>", "File the links", "3 filed")) },
      {
        at: 5_000,
        do: add(
          ran("t2", "knowledge find 'onboarding questions'", "Look for the same idea", "2 hits"),
        ),
      },
      {
        at: 7_400,
        do: all(
          add(
            say(
              "Verdicts: keep, drop, keep.\n\n**Your calls:** 1. agree? 2. tag the guide as a reference? 3. the second one repeats a rule we hold. Drop it? 4. which topic for the third?",
            ),
          ),
          done,
        ),
      },
      {
        at: 11_000,
        type: "Agree, but keep the second as a reference. Third goes in content.",
        ms: 2_600,
      },
      { at: 14_200, do: send },
      {
        at: 15_400,
        do: add(ran("t3", "knowledge edit <2nd> --tag reference", "Keep as reference")),
      },
      { at: 17_200, do: add(ran("t4", "knowledge edit <3rd> --topic content", "Set the topic")) },
      { at: 19_000, do: all(add(say("Done.")), done) },
    ],
  },
  peeks: {
    tally: [
      { text: "1 turn", tone: "good" },
      { text: "1 click", tone: "good" },
    ],
    beats: [
      { at: 400, type: "Three new links. Thoughts?", ms: 1_200 },
      { at: 2_000, do: send },
      { at: 3_200, do: add(ran("t1", "wren source add <3 links>", "File the links", "3 filed")) },
      {
        at: 4_800,
        do: all(
          add(
            choice({
              id: "l1",
              question: "Onboarding teardown (video)",
              say: "{} the onboarding teardown (video).",
              options: [{ label: "Keep" }, { label: "Drop" }],
              value: "Keep",
              state: "picked",
              why: "New: three screens we don't cover yet.",
            }),
          ),
        ),
      },
      {
        at: 6_200,
        do: add(
          ran("t2", "knowledge find 'onboarding questions'", "Look for the same idea", "2 hits"),
        ),
      },
      {
        at: 7_600,
        do: all(
          add(
            choice({
              id: "l2",
              question: "Ad formats guide (page)",
              say: "{} the ad formats guide (page).",
              options: [{ label: "Keep" }, { label: "Drop" }],
              value: "Drop",
              state: "picked",
              why: "Repeats a rule we hold.",
            }),
          ),
        ),
      },
      { at: 9_600, click: mark("l2") },
      { at: 10_600, click: option("l2", "Keep") },
      {
        at: 12_400,
        do: all(
          add(
            choice({
              id: "l3",
              question: "Topic for the hooks thread",
              say: "The hooks thread goes in {}.",
              options: [{ label: "Content" }, { label: "Sales" }],
              value: "Content",
              state: "picked",
              why: "It's about openers in posts.",
            }),
          ),
        ),
      },
      {
        at: 15_600,
        do: add(ran("t3", "knowledge edit <2nd> --tag reference", "Keep as reference")),
      },
      {
        at: 18_400,
        do: all(add(say("Filed all three. Two kept, one kept as a reference.")), done),
      },
    ],
  },
};

/** 4. Wren: a client's email batch; the send is always your yes. */
const EMAILS: Flow = {
  title: "A client email batch",
  length: 28_000,
  captions: [
    { at: 0, text: "A client job: win back past patients. The clinic is an example." },
    {
      at: 4_600,
      text: "Who gets mail is costly to get wrong, so the agent waits on it. The offer it leaves blank.",
    },
    { at: 13_000, text: "A subject style you switch rewrites the subjects only, mid-turn." },
    { at: 21_000, text: "The send is never a default. It waits for your yes in both." },
  ],
  redo: {
    subj: "Rewrote 34 subjects. Bodies unchanged.",
    offer: "Put the offer in all 34 drafts.",
  },
  today: {
    tally: [
      { text: "2 turns", tone: "bad" },
      { text: "40 drafts written twice", tone: "bad" },
    ],
    beats: [
      { at: 400, type: "Draft win-back emails for patients not seen in 18 months.", ms: 2_000 },
      { at: 3_000, do: send },
      {
        at: 4_200,
        do: add(
          ran("t1", "wren crm run --client example-dental", "Find past patients", "40 people"),
        ),
      },
      {
        at: 6_400,
        do: add(
          ran("t2", "wren crm emails --client example-dental", "Draft the emails", "40 drafts"),
        ),
      },
      {
        at: 8_600,
        do: all(add(say("40 drafts ready. Offer: free whitening with a cleaning.")), done),
      },
      { at: 11_000, type: "The offer is the $99 cleaning. Skip anyone with a balance.", ms: 2_400 },
      { at: 14_000, do: send },
      {
        at: 15_400,
        do: add(
          ran("t3", "wren crm redraft --all --skip balance", "Redraft every email", "34 drafts"),
        ),
      },
      { at: 18_400, do: all(add(say("34 drafts, $99 cleaning, balances skipped.")), done) },
    ],
  },
  peeks: {
    tally: [
      { text: "1 turn", tone: "good" },
      { text: "Drafted once", tone: "good" },
    ],
    beats: [
      { at: 400, type: "Draft win-back emails for patients not seen in 18 months.", ms: 2_000 },
      { at: 1_800, do: reads("Drafts emails to past patients. Sends nothing.") },
      { at: 3_000, do: send },
      {
        at: 4_200,
        do: add(
          plan("p1", {
            goal: "Win-back emails for patients last seen 18+ months ago: 40 people.",
            say: "I'll draft win-back emails for the 40 patients last seen 18+ months ago, with {subj} in the subject line, built around {offer}.",
            items: [
              {
                kind: "blank",
                id: "offer",
                question: "The offer",
                slot: "which offer",
                hint: "For example, a cleaning at a set price",
                note: "I draft around it and put it in when you say.",
              },
              {
                kind: "choice",
                id: "subj",
                question: "Subject line",
                options: [{ label: "a question" }, { label: "a plain reminder" }],
                value: "a question",
                state: "picked",
                why: "Questions got the most replies in past batches.",
              },
            ],
          }),
          wait("w1", "Skip patients with an open balance?", [
            { label: "Skip them", description: "34 left." },
            { label: "Include them" },
          ]),
        ),
      },
      { at: 6_800, click: byText("Skip them") },
      {
        at: 8_000,
        do: all(
          add(
            ran(
              "t1",
              "wren crm run --client example-dental --skip balance",
              "Find past patients",
              "34 people",
            ),
          ),
        ),
      },
      { at: 9_000, click: mark("offer") },
      { at: 10_000, fill: { field: field("offer"), text: "a $99 cleaning" } },
      {
        at: 11_400,
        do: add(
          ran("t2", "wren crm emails --client example-dental", "Draft the emails", "34 drafts"),
        ),
      },
      { at: 13_000, click: mark("subj") },
      { at: 14_000, click: option("subj", "a plain reminder") },
      {
        at: 18_400,
        do: all(add(say("34 drafts ready. The send waits for your yes in **To approve**.")), done),
      },
    ],
  },
};

export const FLOWS = { EXPORT, NAME, REVIEW, EMAILS } as const;

/** Every state of a choice, for the parts sheet. */
export const PEEK_CHOICE: PeekChoiceData = {
  id: "sort",
  question: "Sort",
  options: [{ label: "Newest" }, { label: "Name" }, { label: "Last reply" }],
  value: "Newest",
  state: "picked",
  why: "Matches the inbox.",
};

const user = (id: string, text: string): AgentMessage => ({
  id,
  role: "user",
  parts: [{ type: "text", text }],
});

/** The win-back turn's plan: every part once (TURN_ALL, the Win-back film). */
const WINBACK: PeekPlanData = {
  goal: "Win-back drafts for the lapsed patients list.",
  say: "I'll draft {count} for patients not seen in {since}, each with {fups}, in a {tone} tone with {fields}. I'll {dupes} and queue the first send for {day}. Each draft is built around {offer}.",
  items: [
    {
      kind: "choice",
      id: "count",
      question: "How many drafts",
      options: [],
      schema: {
        type: "integer",
        minimum: 0,
        maximum: 2_000,
        multipleOf: 50,
        "x-unit": "drafts",
        "x-all": "every patient",
      },
      value: 500,
      state: "picked",
      why: "A first batch you can read through. The rest follow once you like these.",
    },
    {
      kind: "choice",
      id: "since",
      question: "Last seen more than",
      options: [
        { label: "3 months" },
        { label: "6 months" },
        { label: "a year", hint: "Most lapsed patients" },
        { label: "2 years" },
        { label: "5 years", hint: "Low reply rate" },
      ],
      value: "a year",
      state: "picked",
      why: "Past a year most patients have not booked anywhere else yet.",
    },
    {
      kind: "choice",
      id: "fups",
      question: "Follow-ups",
      options: [],
      schema: { type: "integer", minimum: 0, maximum: 4, "x-unit": "follow-ups" },
      value: 2,
      state: "set",
    },
    {
      kind: "choice",
      id: "tone",
      question: "Tone",
      options: [{ label: "warm" }, { label: "plain" }, { label: "short" }],
      value: "warm",
      state: "picked",
      why: "Matches the clinic's last newsletter.",
    },
    {
      kind: "choice",
      id: "fields",
      question: "Merge fields",
      options: [
        { label: "First name" },
        { label: "Last visit" },
        { label: "Dentist" },
        { label: "City" },
      ],
      schema: { type: "array" },
      value: ["First name", "Last visit"],
      state: "picked",
      why: "Dentist is blank on 30% of rows.",
    },
    {
      kind: "choice",
      id: "dupes",
      question: "Duplicate addresses",
      options: [],
      schema: {
        type: "boolean",
        "x-words": ["skip duplicate addresses", "keep duplicate addresses"],
      },
      value: true,
      state: "applied",
      redo: "Dropped 86 rows that share an address.",
    },
    {
      kind: "choice",
      id: "day",
      question: "First send",
      options: [],
      schema: { type: "string", format: "date", "x-from": "2026-12-07" },
      value: "2026-12-11",
      state: "picked",
      why: "Fridays had the most replies on the last batch.",
    },
    {
      kind: "blank",
      id: "offer",
      question: "The offer",
      slot: "which offer",
      hint: "For example, a cleaning at a set price",
      note: "I draft around it and put it in when you say.",
    },
  ],
};

/** The call the agent waits on: in the box (D3). */
const INBOX: PeekChoiceData = {
  id: "inbox",
  question: "Which inbox sends?",
  say: "I'll send from {}.",
  options: [
    { label: "hello@", hint: "Warmed, 40 a day" },
    { label: "frontdesk@", hint: "Warmed, 25 a day" },
    { label: "dr.lee@", hint: "New, not warmed" },
  ],
  value: "hello@",
  waits: true,
  state: "open",
  why: "The most warmed inbox. I stop here: a send goes out as a person.",
};

/** Page wireframes for layout calls, top to bottom. */
const LAYOUTS = {
  centered: [["nav"], ["hero"], ["image", "image", "image"], ["footer"]],
  split: [["nav"], ["hero", "image"], ["text", "text"], ["footer"]],
  gallery: [["nav"], ["image", "image"], ["image", "image"], ["form"], ["footer"]],
} as const;

/**
 * One whole live turn with every part (designs/2026-12-06-agent-chat-tune.md): a range, a stepper,
 * chips, a list, pick-any, a switch, days, a blank, and a call that waits. Days count from a fixed
 * Monday so shots stay the same.
 */
export const TURN_ALL: AgentMessage[] = [
  user("u1", "Draft the win-back emails for the lapsed patients list."),
  {
    id: "a1",
    role: "assistant",
    state: "live",
    parts: [
      ran("t1", "wren crm status --list lapsed", "Read the list", "2,140 patients"),
      plan("p1", WINBACK),
      choice(INBOX),
    ],
  },
];

/** One layout call per state: picked with its reason, yours pending, applied, open (LayoutStates). */
export const TURN_LAYOUTS: AgentMessage[] = [
  user("u1", "Make me a quick website for my pottery studio."),
  {
    id: "a1",
    role: "assistant",
    state: "live",
    parts: (
      [
        ["picked", "centered hero", "Your photos are the strongest thing you have, so they lead."],
        ["pending", "split hero", undefined],
        ["applied", "gallery first", undefined],
        [
          "open",
          "centered hero",
          "Say which one and I build it; until then I go on with the copy.",
        ],
      ] as const
    ).map(([state, value, why], i) =>
      plan(`p${i}`, {
        goal: "A one-page site.",
        say: `${state}: a {layout${i}} layout.`,
        items: [
          {
            kind: "choice",
            id: `layout${i}`,
            question: "Layout",
            options: [
              { label: "centered hero", wire: LAYOUTS.centered },
              { label: "split hero", wire: LAYOUTS.split },
              { label: "gallery first", wire: LAYOUTS.gallery },
            ],
            value,
            state,
            card: true,
            ...(why ? { why } : {}),
          },
        ],
      }),
    ),
  },
];

/** The same turn at the limits: long words, many options, the top of a range, all picked. */
export const TURN_WORST: AgentMessage[] = [
  user(
    "u1",
    "Pull every account that churned after the price change and write each one a personal note that names what they used most.",
  ),
  {
    id: "a1",
    role: "assistant",
    state: "live",
    parts: [
      plan("p1", {
        goal: "Notes to every churned account.",
        say: "I'll write {count}, mentioning {fields}, and sort them by {sort}. I'll {dupes}.",
        items: [
          {
            kind: "choice",
            id: "count",
            question: "How many accounts, counting the ones that came back and left again",
            options: [],
            schema: {
              type: "integer",
              minimum: 0,
              maximum: 1_000_000,
              multipleOf: 1_000,
              "x-unit": "notes",
              "x-all": "every account",
            },
            value: 1_000_000,
            state: "picked",
            why: "Every account that churned after the change, including 41,200 that came back and left again within the same billing period.",
          },
          {
            kind: "choice",
            id: "fields",
            question: "What each note names",
            card: true,
            options: [
              { label: "Most-used feature" },
              { label: "Seats" },
              { label: "Plan" },
              { label: "Account manager" },
              { label: "Signup date" },
              { label: "Last login" },
              { label: "Support tickets in the last 90 days" },
            ],
            schema: { type: "array" },
            value: [
              "Most-used feature",
              "Seats",
              "Plan",
              "Account manager",
              "Signup date",
              "Last login",
              "Support tickets in the last 90 days",
            ],
            state: "set",
          },
          {
            kind: "choice",
            id: "sort",
            question: "Order",
            options: [
              { label: "Revenue lost" },
              { label: "Seats" },
              { label: "Churn date" },
              { label: "Account age" },
              { label: "Industry" },
              { label: "Region" },
              { label: "Account manager" },
              { label: "Plan" },
              { label: "Support tickets" },
              { label: "Most-used feature, then by revenue lost within each feature" },
              { label: "Name" },
              { label: "Domain" },
            ],
            value: "Most-used feature, then by revenue lost within each feature",
            state: "pending",
          },
          {
            kind: "choice",
            id: "dupes",
            question: "Accounts on more than one workspace",
            options: [],
            schema: {
              type: "boolean",
              "x-words": ["write one note per company", "write one note per workspace"],
            },
            value: false,
            state: "missed",
          },
          {
            kind: "choice",
            id: "page",
            question: "The landing page each note links to, and how its sections are laid out",
            card: true,
            options: [
              { label: "centered hero", wire: LAYOUTS.centered },
              {
                label: "a full-bleed photo carousel with the booking form pinned under it",
                wire: LAYOUTS.gallery,
              },
              { label: "split hero", wire: LAYOUTS.split },
              { label: "Ünïcödé-länding-päge-wïth-nö-späcës-at-äll", wire: LAYOUTS.centered },
            ],
            value: "split hero",
            state: "open",
            why: "A page per account would take 1,000,000 builds; one shared page with the account's name in the hero takes one, and nothing in the notes needs more.",
          },
        ],
      }),
      choice({
        id: "inbox",
        question: "Which of the eleven connected inboxes should the notes come from",
        options: [
          { label: "success@" },
          { label: "founders@" },
          { label: "support@" },
          { label: "billing@" },
          { label: "a.very.long.mailbox.name.for.the.enterprise.team@" },
          { label: "renewals@" },
        ],
        value: "success@",
        waits: true,
        state: "open",
      }),
    ],
  },
];

/** Film: a quick site. The layout call shows its options as wireframes, in a card in the turn (D2). */
const SITE: Flow = {
  title: "A quick website",
  length: 23_000,
  captions: [],
  redo: {
    layout: "Rebuilt the hero as a split: photo on the right.",
    tone: "Swapped the palette for plain greys.",
  },
  today: {
    tally: [],
    beats: [
      { at: 400, type: "Make me a quick website for my pottery studio.", ms: 1_800 },
      { at: 2_600, do: send },
    ],
  },
  peeks: {
    tally: [],
    beats: [
      { at: 400, type: "Make me a quick website for my pottery studio.", ms: 1_800 },
      { at: 2_600, do: send },
      {
        at: 3_600,
        do: add(ran("t1", "ls studio/", "Read the studio folder", "12 photos, prices.txt")),
      },
      {
        at: 5_000,
        do: add(
          plan("p1", {
            goal: "A one-page site for the pottery studio.",
            say: "I'll build a one-page site in a {layout} layout with {sections}, in {tone} colours.",
            items: [
              {
                kind: "choice",
                id: "layout",
                question: "Layout",
                options: [
                  { label: "centered hero", wire: LAYOUTS.centered },
                  { label: "split hero", wire: LAYOUTS.split },
                  { label: "gallery first", wire: LAYOUTS.gallery },
                ],
                value: "centered hero",
                state: "picked",
                card: true,
                why: "Your photos are the strongest thing you have, so they lead.",
              },
              {
                kind: "choice",
                id: "sections",
                question: "Sections",
                options: [
                  { label: "the gallery" },
                  { label: "classes" },
                  { label: "a booking form" },
                  { label: "prices" },
                ],
                schema: { type: "array" },
                value: ["the gallery", "classes", "a booking form"],
                state: "picked",
                why: "prices.txt is from 2023, so I left prices out.",
              },
              {
                kind: "choice",
                id: "tone",
                question: "Colours",
                options: [{ label: "earthy" }, { label: "bright" }, { label: "plain" }],
                value: "earthy",
                state: "picked",
                why: "Matches the clay in your photos.",
              },
            ],
          }),
        ),
      },
      { at: 7_400, do: add(edit("t2", "site/index.html")) },
      { at: 8_600, do: add(edit("t3", "site/styles.css")) },
      {
        at: 10_400,
        click: (root) =>
          [...root.querySelectorAll('[data-peek="layout"] button')].find((b) =>
            b.textContent?.includes("split hero"),
          ) ?? null,
      },
      { at: 12_600, do: add(edit("t4", "site/index.html")) },
      { at: 14_000, click: mark("tone") },
      { at: 15_000, click: option("tone", "plain") },
      { at: 16_800, do: add(ran("t5", "npx serve site", "Start the preview", "localhost:4321")) },
      {
        at: 18_200,
        do: all(
          add(
            say(
              "Done. The site runs at **localhost:4321**: a split hero, the gallery, classes and a booking form.",
            ),
          ),
          done,
        ),
      },
    ],
  },
};

/** Film: the win-back turn, live. The agent waits on the inbox in the box (D3); the rest are words. */
const WINBACK_FLOW: Flow = {
  title: "Win-back emails",
  length: 22_000,
  captions: [],
  redo: {
    since: "Widened the list to 3,410 patients.",
    offer: "Put the offer in all 500 drafts.",
  },
  today: {
    tally: [],
    beats: [
      { at: 400, type: "Draft the win-back emails for the lapsed patients list.", ms: 1_800 },
      { at: 2_600, do: send },
    ],
  },
  peeks: {
    tally: [],
    beats: [
      { at: 400, type: "Draft the win-back emails for the lapsed patients list.", ms: 1_800 },
      { at: 2_600, do: send },
      {
        at: 3_600,
        do: add(ran("t1", "wren crm status --list lapsed", "Read the list", "2,140 patients")),
      },
      { at: 5_000, do: all(add(plan("p1", WINBACK)), add(choice(INBOX))) },
      { at: 8_000, click: mark("since") },
      { at: 9_000, click: option("since", "6 months") },
      { at: 11_000, click: byText("frontdesk@") },
      {
        at: 12_400,
        do: add(ran("t2", "wren crm emails --list lapsed", "Draft the emails", "500 drafts")),
      },
      { at: 13_800, click: mark("offer") },
      { at: 14_800, fill: { field: field("offer"), text: "a $99 cleaning" } },
      {
        at: 17_400,
        do: all(
          add(say("500 drafts ready, sent from frontdesk@. The first send waits for your yes.")),
          done,
        ),
      },
    ],
  },
};

/** The demo films (WA-1590): one whole turn each, one pane. */
export const FILMS = { SITE, WINBACK: WINBACK_FLOW, EXPORT, NAME } as const;
