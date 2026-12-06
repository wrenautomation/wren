/**
 * The demo films (WA-1590, WA-1609): one whole turn each, one pane. The picks show over the box as
 * the words come in and ride the message on Enter (designs/2026-12-06-agent-chat-tune.md,
 * Decision 5). Synthetic data only.
 */
import type { PeekPlanData } from "../agent-peeks.js";
import {
  add,
  all,
  byText,
  choice,
  done,
  drafts,
  edit,
  type Flow,
  type FlowBeat,
  field,
  INBOX,
  LAYOUTS,
  mark,
  option,
  plan,
  ran,
  reads,
  say,
  send,
  WINBACK,
} from "./peeks.js";

/** The read lags the words: once typing stops, skeleton rows, then the reading, then each row resolves. */
const readIn = (p: PeekPlanData, at: number, says: string): FlowBeat[] => {
  const step = Math.min(400, 1_600 / p.items.length);
  return [
    { at, do: drafts(p, 1, 0) },
    { at: at + 300, do: drafts(p, undefined, 0) },
    { at: at + 800, do: reads(says) },
    ...p.items.map((_, i) => ({ at: at + 1_300 + i * step, do: drafts(p, undefined, i + 1) })),
  ];
};

/** A film has one side: the other stays empty. */
const NO_TODAY: Flow["today"] = { tally: [], beats: [] };

/** A part's button inside a call's row before Enter (a chip, a tile, a stepper's +). */
const inRow = (peek: string, text: string) => (root: HTMLElement) =>
  [...root.querySelectorAll(`[data-peek="${peek}"] button`)].find(
    (b) => b.textContent?.includes(text) || b.getAttribute("aria-label")?.startsWith(text),
  ) ?? null;

/** A button in a call's popover, by its label or its words. */
const inPop = (peek: string, text: string) => () =>
  [...document.querySelectorAll(`[data-peek-pop="${peek}"] button`)].find(
    (b) => b.getAttribute("aria-label") === text || b.textContent?.includes(text),
  ) ?? null;

const SITE_PLAN: PeekPlanData = {
  goal: "A one-page site for the pottery studio.",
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
      why: "Photos lead a studio site.",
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
      why: "Prices change: say if they go on the page.",
    },
    {
      kind: "choice",
      id: "tone",
      question: "Colours",
      options: [{ label: "earthy" }, { label: "bright" }, { label: "plain" }],
      value: "earthy",
      state: "picked",
      why: "Clay tones suit a pottery studio.",
    },
  ],
};

/** 1. A quick site: the layout as wireframes before Enter; the colours switched mid-turn. */
const SITE: Flow = {
  title: "A quick website",
  length: 23_400,
  captions: [],
  redo: { tone: "Swapped the palette for plain greys." },
  today: NO_TODAY,
  peeks: {
    tally: [],
    beats: [
      { at: 400, type: "Make me a quick website for my pottery studio.", ms: 2_600 },
      ...readIn(SITE_PLAN, 3_500, "A one-page site for a pottery studio."),
      { at: 6_800, click: inRow("layout", "split hero") },
      { at: 8_200, do: send },
      {
        at: 9_200,
        do: add(ran("t1", "ls studio/", "Read the studio folder", "12 photos, prices.txt")),
      },
      { at: 10_400, do: add(edit("t2", "site/index.html")) },
      { at: 11_600, do: add(edit("t3", "site/styles.css")) },
      { at: 13_200, click: mark("tone") },
      { at: 14_200, click: option("tone", "plain") },
      { at: 16_800, do: add(ran("t4", "npx serve site", "Start the preview", "localhost:4321")) },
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

/** The win-back picks the words give; the offer is a blank the agent leaves for later. */
const WINBACK_ASK: PeekPlanData = {
  goal: WINBACK.goal,
  // before Enter each is the agent's guess from the words: nothing is done yet
  items: WINBACK.items.flatMap((it) =>
    it.kind === "choice" ? [{ ...it, state: "picked" as const, redo: undefined }] : [],
  ),
};

/** 2. Win-back: seven picks before Enter; mid-turn the agent waits on the inbox and leaves a blank. */
const WINBACK_FLOW: Flow = {
  title: "Win-back emails",
  length: 26_000,
  captions: [],
  redo: { offer: "Put the offer in all 500 drafts." },
  today: NO_TODAY,
  peeks: {
    tally: [],
    beats: [
      { at: 400, type: "Draft the win-back emails for the lapsed patients list.", ms: 2_800 },
      ...readIn(WINBACK_ASK, 3_700, "Win-back drafts for the lapsed patients list."),
      { at: 7_600, click: mark("since") },
      { at: 8_600, click: option("since", "6 months") },
      { at: 10_000, do: send },
      {
        at: 11_000,
        do: add(ran("t1", "wren crm status --list lapsed", "Read the list", "3,410 patients")),
      },
      {
        at: 12_200,
        do: add(
          plan("p1", {
            goal: "The offer each draft is built around.",
            say: "Each draft is built around {offer}.",
            items: WINBACK.items.filter((it) => it.kind === "blank"),
          }),
          choice(INBOX),
        ),
      },
      { at: 14_200, click: byText("frontdesk@") },
      {
        at: 15_600,
        do: add(ran("t2", "wren crm emails --list lapsed", "Draft the emails", "500 drafts")),
      },
      { at: 17_000, click: mark("offer") },
      { at: 18_000, fill: { field: field("offer"), text: "a $99 cleaning" } },
      {
        at: 20_600,
        do: all(
          add(say("500 drafts ready, sent from frontdesk@. The first send waits for your yes.")),
          done,
        ),
      },
    ],
  },
};

const EXPORT_PLAN: PeekPlanData = {
  goal: "A button on the people list that downloads the rows you see.",
  items: [
    {
      kind: "choice",
      id: "fmt",
      question: "File type",
      options: [{ label: "CSV" }, { label: "Excel (.xlsx)" }],
      value: "CSV",
      state: "picked",
      why: "Opens anywhere.",
    },
    {
      kind: "choice",
      id: "style",
      question: "Button style",
      options: [
        { label: "Solid", face: { tone: "primary", icon: "download", text: "Export" } },
        { label: "Outlined", face: { tone: "secondary", icon: "download", text: "Export" } },
        { label: "Text only", face: { tone: "quiet", text: "Export" } },
      ],
      value: "Outlined",
      state: "picked",
      card: true,
      why: "The list's bar already has one solid button.",
    },
  ],
};

/** 3. Export: the file type and the button style before Enter; the style switched mid-turn. */
const EXPORT: Flow = {
  title: "Export the people list",
  length: 26_000,
  captions: [],
  redo: {
    style: "Swapped the button for the solid style.",
    drop: "Dropped the column from the export and its test.",
  },
  today: NO_TODAY,
  peeks: {
    tally: [],
    beats: [
      { at: 400, type: "Add an export button to the people list.", ms: 2_200 },
      ...readIn(EXPORT_PLAN, 3_100, "Adds a download of the people list. Keeps the list as it is."),
      { at: 6_000, click: inRow("fmt", "Excel") },
      { at: 7_400, do: send },
      { at: 8_400, do: add(ran("t1", "rg -l PeopleList apps/", "Find the list")) },
      {
        at: 9_600,
        do: add(
          plan("p1", {
            goal: "Columns to leave out of the file.",
            say: "I'll leave out {drop}.",
            items: [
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
        ),
      },
      { at: 10_800, do: add(edit("t2", "apps/portal/web/src/people/export.ts")) },
      { at: 12_400, click: mark("style") },
      { at: 13_400, click: inPop("style", "Solid") },
      { at: 16_000, click: mark("drop") },
      { at: 17_000, fill: { field: field("drop"), text: "internal notes" } },
      { at: 20_000, do: add(ran("t3", "pnpm vitest run export", "Test the export", "4 passed")) },
      {
        at: 21_200,
        do: all(
          add(say("Done. A solid **Export** button downloads an .xlsx, without internal notes.")),
          done,
        ),
      },
    ],
  },
};

const PLACES = [
  { label: "Lake Tahoe", hint: "3 h 40 min drive · snow", icon: "pin" },
  { label: "San Diego", hint: "1 h 30 min flight · beach, zoo", icon: "pin" },
  { label: "Yosemite", hint: "4 h drive · snow, short hikes", icon: "pin" },
  { label: "Maui", hint: "5 h 40 min flight · beach", icon: "pin" },
  { label: "Palm Springs", hint: "2 h flight · pools, sun", icon: "pin" },
] as const;

const TRIP_PLAN: PeekPlanData = {
  goal: "A family trip over the winter break.",
  items: [
    {
      kind: "choice",
      id: "adults",
      question: "Adults",
      options: [],
      schema: { type: "integer", minimum: 1, maximum: 8 },
      value: 2,
      state: "picked",
      why: "Two, from 'my family'.",
    },
    {
      kind: "choice",
      id: "kids",
      question: "Children",
      options: [],
      schema: { type: "integer", minimum: 0, maximum: 8 },
      value: 0,
      state: "picked",
      why: "Say how many and I look for family rooms.",
    },
    {
      kind: "choice",
      id: "dates",
      question: "Dates",
      options: [],
      schema: { type: "array", format: "date-range" },
      value: ["2026-12-20", "2026-12-27"],
      state: "picked",
      why: "Most schools are out from Dec 19.",
    },
    {
      kind: "choice",
      id: "where",
      question: "Where",
      options: PLACES,
      value: "Lake Tahoe",
      state: "picked",
      why: "The nearest snow.",
    },
    {
      kind: "choice",
      id: "budget",
      question: "Budget",
      options: [],
      schema: {
        type: "integer",
        minimum: 1_000,
        maximum: 10_000,
        multipleOf: 500,
        "x-prefix": "$",
      },
      value: 4_000,
      state: "picked",
      why: "Seven nights and travel for four.",
    },
  ],
};

/** 4. A family trip: travellers, dates and the place set before Enter; the agent waits on a hotel. */
const TRIP: Flow = {
  title: "A family trip",
  length: 27_900,
  captions: [],
  redo: { hotel: "Held 2 family rooms, Dec 22 to 29." },
  today: NO_TODAY,
  peeks: {
    tally: [],
    beats: [
      { at: 400, type: "Plan a trip for my family over the winter break.", ms: 2_600 },
      ...readIn(TRIP_PLAN, 3_500, "A family trip over the winter break."),
      { at: 7_300, click: inRow("kids", "More") },
      { at: 7_900, click: inRow("kids", "More") },
      { at: 9_100, click: mark("dates") },
      { at: 10_100, click: inPop("dates", "December 22, 2026") },
      { at: 10_900, click: inPop("dates", "December 29, 2026") },
      { at: 11_800, click: inPop("dates", "Apply") },
      { at: 13_100, click: mark("where") },
      { at: 14_100, click: option("where", "San Diego") },
      { at: 15_500, do: send },
      {
        at: 16_500,
        do: add(
          ran(
            "t1",
            "trip search --to SAN --dates 2026-12-22..29 --party 2+2",
            "Search flights and family rooms",
            "6 flights, 14 hotels",
          ),
        ),
      },
      {
        at: 17_900,
        do: add(
          choice({
            id: "hotel",
            question: "Which hotel?",
            say: "I'll hold rooms at {}.",
            options: [
              { label: "Hotel del Coronado", hint: "Beach, kids' club · $410 a night" },
              { label: "Paradise Point", hint: "Bay, five pools · $330 a night" },
              { label: "Catamaran", hint: "Bay, near the zoo · $290 a night" },
            ],
            value: "Paradise Point",
            waits: true,
            state: "open",
            why: "In budget, with a kids' pool. I stop here: a hold uses your card.",
          }),
        ),
      },
      { at: 20_300, click: inRow("hotel", "Hotel del Coronado") },
      {
        at: 22_700,
        do: all(
          add(
            say(
              "Held 2 family rooms at **Hotel del Coronado**, Dec 22 – 29, with flights from SFO. Nothing is paid until you say.",
            ),
          ),
          done,
        ),
      },
    ],
  },
};

export const FILMS = { SITE, WINBACK: WINBACK_FLOW, EXPORT, TRIP } as const;
