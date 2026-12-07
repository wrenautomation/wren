/** Vireo (Variants) › Batches: a batch, open samples, pages, the hand. Fake server: `web/src/mocks/`. */
import type { Meta, StoryObj } from "@storybook/react-vite";
import type { Row } from "@wren/core/records/serve";
import { expect, userEvent, waitFor, within } from "storybook/test";
import { refuse } from "../../mocks/api.js";
import SETUPS from "../../mocks/data/agent/setups.json";
import { ANSWERS } from "../../mocks/data/index.js";
import { ADMIN } from "../../mocks/data/me.js";
import { ownRows } from "../../mocks/data/records.js";
import { ago } from "../../mocks/data/shell.js";
import { pageAt, storyHref, tidy } from "../../mocks/page.js";
import { fakeRelay } from "../../mocks/relay.js";
import { told } from "../../topic-socket.js";

const meta: Meta = { title: "Vireo/Batches" };
export default meta;

/** cold load */
const LATE = { timeout: 8000 };
/** The dialog's own button: its X is a "Close" too. */
const confirm = (ask: HTMLElement) => {
  const go = ask.querySelector<HTMLButtonElement>("button[type=submit]");
  if (!go) throw new Error("no submit");
  return go;
};
/** The list draws as cards, never the table. */
const cards = async (page: HTMLElement) => {
  await waitFor(
    () => expect(page.querySelectorAll("li[data-row]").length).toBeGreaterThan(0),
    LATE,
  );
  await expect(page.querySelector("table[aria-label]")).toBeNull();
};

/** Cards: waiting batches first under Needs you; each card's Close and ⋯ (WA-1455). */
export const Default = pageAt("/variants/batches", { me: ADMIN, check: (page) => cards(page) });

/** Open batches a newer one replaced: Close is their only way out. */
export const ReplacedTab = pageAt("/variants/batches?view=replaced", {
  me: ADMIN,
  check: (page) => cards(page),
});

/** Closed batches: no Close. */
export const ClosedTab = pageAt("/variants/batches?view=closed", {
  me: ADMIN,
  check: async (page) => {
    await cards(page);
    await expect(within(page).queryByRole("button", { name: "Close" })).toBeNull();
  },
});

/** Close one from its card: the question, then the toast. */
export const CloseOne = pageAt("/variants/batches", {
  me: ADMIN,
  check: async (page) => {
    await cards(page);
    const [close] = await within(page).findAllByRole("button", { name: "Close" });
    if (!close) throw new Error("no Close");
    await userEvent.click(close);
    const ask = await within(document.body).findByRole("dialog");
    await within(ask).findByText(/^Close\?$/);
    await userEvent.click(confirm(ask));
    await within(document.body).findByText("Closed", {}, LATE);
  },
});

/** Two picked: the bulk bar's Close names both. */
export const CloseTwo = pageAt("/variants/batches?view=all", {
  me: ADMIN,
  check: async (page) => {
    await cards(page);
    const boxes = await within(page).findAllByRole("checkbox", { name: /^Select / });
    for (const b of boxes.slice(0, 2)) await userEvent.click(b);
    await userEvent.click(await within(page).findByRole("button", { name: "Close 2" }, LATE));
    const ask = await within(document.body).findByRole("dialog");
    await within(ask).findByText("2 batches.");
  },
});

/** ⋯ then Rename on the first card: its title box. */
async function renameBox(page: HTMLElement) {
  await cards(page);
  const [more] = await within(page).findAllByRole("button", { name: /^More for / });
  if (!more) throw new Error("no ⋯");
  await userEvent.click(more);
  await userEvent.click(await within(document.body).findByRole("button", { name: "Rename" }));
  return within(document.body).findByRole("textbox", { name: "Title" });
}

/** The title box opens in its card, in place of its actions; the cards beside it stay put. */
export const RenameOpen = pageAt("/variants/batches", {
  me: ADMIN,
  check: async (page) => {
    const box = await renameBox(page);
    const card = box.closest("li");
    if (!card?.hasAttribute("data-row")) throw new Error("box is not in its card");
  },
});

/** Rename from ⋯: the title box starts from the shown name. */
export const RenameOne = pageAt("/variants/batches", {
  me: ADMIN,
  check: async (page) => {
    const box = await renameBox(page);
    await userEvent.clear(box);
    await userEvent.type(box, "Openers that name a street");
    // the box opens in its card, in place of its actions
    const form = box.closest("form");
    if (!form) throw new Error("no box");
    await userEvent.click(within(form).getByRole("button", { name: "Rename" }));
    await within(document.body).findByText("Renamed", {}, LATE);
  },
});

/** Vireo refuses the close: its words in the toast, the card stays. */
export const CloseFails = pageAt("/variants/batches", {
  me: ADMIN,
  answers: { "variants/close": () => refuse(409, "batch 7 is already closed") },
  check: async (page) => {
    await cards(page);
    const [close] = await within(page).findAllByRole("button", { name: "Close" });
    if (!close) throw new Error("no Close");
    await userEvent.click(close);
    const ask = await within(document.body).findByRole("dialog");
    await userEvent.click(confirm(ask));
    await within(document.body).findByText(/already closed/, {}, LATE);
  },
});

const LONG =
  "A subject whose name runs well past one line, as a long brief turned into a name does";
/** 120 batches: 120-character titles and subjects, no posters, no rate. Synthetic. */
const WORST: Row[] = Array.from({ length: 120 }, (_, i) => ({
  id: 1000 + i,
  name: `${LONG.slice(0, 60)} batch ${i + 1}, with a title that also wraps onto a second line`,
  n: i + 1,
  subject: `${LONG} ${i % 7}`,
  kind: ["text", "image", "video", "page"][i % 4] ?? "text",
  state: i < 7 ? "waiting" : i < 30 ? "replaced" : "closed",
  marked: `${i % 9} of ${8 + (i % 5)}`,
  goodRate: null,
  kept: 0,
  judges: null,
  folder: null,
  yours: i % 2 ? "yes" : "no",
  created: ago(i * 0.4),
  why: null,
  note: null,
}));
export const WorstCase = pageAt("/variants/batches?view=all", {
  me: ADMIN,
  answers: ownRows("variants.batch", WORST, ANSWERS),
  check: (page) => cards(page),
});

/** No batches yet: the head's Start in the chat. */
export const FirstRun = pageAt("/variants/batches?view=all", {
  me: ADMIN,
  answers: ownRows("variants.batch", [], ANSWERS),
  check: async (page) => {
    await within(page).findByText(/^No batches yet/, {}, LATE);
  },
});

/** A phone: one card across. */
export const Phone: StoryObj = {
  ...Default,
  globals: { viewport: { value: "phone" } },
};

/** A link made before refs (`?batch=<id>`) still opens its batch. */
export const OldLink = pageAt("/variants/batches?batch=6", { me: ADMIN, empty: false });

export const Batch = pageAt("/variants/batches?b=opener:2", { me: ADMIN, empty: false });

/** An open batch, marked here: blind, in queue order. */
export const Open = pageAt("/variants/batches?b=promo-cut:3", { me: ADMIN, empty: false });

/** Open but replaced by a newer batch: view only, still blind. */
export const Replaced = pageAt("/variants/batches?b=promo-cut:2", { me: ADMIN, empty: false });

/** Open a tile full, flag a moment in the video's bar (press, press again), then its note. */
export const Mark = pageAt("/variants/batches?b=promo-cut:3", {
  me: ADMIN,
  empty: false,
  check: async (page) => {
    const p = within(page);
    const late = { timeout: 8000 };
    await userEvent.click(await p.findByRole("button", { name: /^#1 .*open full$/ }, late));
    const [flag] = await p.findAllByRole("button", { name: "Mark a moment" }, late);
    if (!flag) throw new Error("no flag");
    await userEvent.click(flag);
    await userEvent.click(p.getByRole("button", { name: /^End the moment/ }));
    const note = await p.findByRole("group", { name: "New note" });
    await userEvent.click(within(note).getByRole("button", { name: "Works" }));
    await userEvent.type(within(note).getByRole("textbox", { name: "Why" }), "Clear open");
    await userEvent.click(within(note).getByRole("button", { name: "Save" }));
    await p.findByText(/Clear open/, {}, late);
  },
});

/** Rename the subject and the batch title in place: Rename, a new name, Enter; each shows it. */
export const Rename = pageAt("/variants/batches?b=opener:2", {
  me: ADMIN,
  empty: false,
  check: async (page) => {
    const p = within(page);
    await userEvent.click(
      await p.findByRole("button", { name: "Rename subject" }, { timeout: 8000 }),
    );
    const field = p.getByRole("textbox", { name: "Subject name" });
    await userEvent.clear(field);
    await userEvent.type(field, "Spring opener{Enter}");
    await p.findByText("Spring opener");
    await userEvent.click(p.getByRole("button", { name: "Rename batch" }));
    const title = p.getByRole("textbox", { name: "Batch title" });
    await userEvent.clear(title);
    await userEvent.type(title, "Openers that name a street{Enter}");
    await p.findByRole("heading", { name: "Openers that name a street" });
  },
});

/** page samples: lying posters, 4 across at 1280 */
export const Pages = pageAt("/variants/batches?b=hero-background:2", {
  me: ADMIN,
  empty: false,
  check: async (page) => {
    await within(page).findAllByRole("button", { name: /open full$/ }, LATE);
  },
});

/** A page full: it runs at its size, with the Width switch. */
export const PageFull = pageAt("/variants/batches?b=hero-background:2", {
  me: ADMIN,
  empty: false,
  check: async (page) => {
    const p = within(page);
    await userEvent.click(await p.findByRole("button", { name: /^#2 .*open full$/ }, LATE));
    await p.findByText("#2 of 3");
    await p.findByRole("group", { name: "Width" });
  },
});

/** v116's batch (WA-1499): 13 shorts as posters, 6 across at 1280; Marked 3/13 and who leads. */
const STYLES = "/variants/batches?b=edit-styles:2";
const tiles = (page: HTMLElement) =>
  within(page).findAllByRole("button", { name: /open full$/ }, LATE);
export const Grid = pageAt(STYLES, {
  me: ADMIN,
  empty: false,
  check: async (page) => {
    await expect(await tiles(page)).toHaveLength(13);
    await within(page).findByText(/leads at 9$/);
  },
});

/** The grid on a phone: 2 across. */
export const GridPhone: StoryObj = { ...Grid, globals: { viewport: { value: "phone" } } };

/** Show › Marked: only the 3 he called. */
export const GridMarked = pageAt(STYLES, {
  me: ADMIN,
  empty: false,
  check: async (page) => {
    await tiles(page);
    const show = within(page).getByRole("group", { name: "Show" });
    await userEvent.click(within(show).getByRole("button", { name: "Marked" }));
    await waitFor(async () => expect(await tiles(page)).toHaveLength(3));
  },
});

/** Each tile carries its marks, no hover: score, the first note, Keep, Open full (WA-1592). */
export const Marks = pageAt(STYLES, {
  me: ADMIN,
  empty: false,
  check: async (page) => {
    const p = within(page);
    await tiles(page);
    await p.findByRole("button", { name: /^Open #4 .* full$/ }, LATE);
    await p.findByText(/One poster per beat reads at a glance/);
    expect(p.getAllByRole("slider", { name: "Score" }).length).toBeGreaterThan(3);
  },
});

/** A click opens the sample full; → steps, Esc goes back to the grid. */
export const Full = pageAt(STYLES, {
  me: ADMIN,
  empty: false,
  check: async (page) => {
    const p = within(page);
    const [first] = await tiles(page);
    if (!first) throw new Error("no tile");
    await userEvent.click(first);
    await p.findByText("#1 of 13");
    await userEvent.keyboard("{ArrowRight}");
    await p.findByText("#2 of 13");
    await p.findByRole("heading", { name: /^Neon trailer, city at night/ });
    await userEvent.keyboard("{Escape}");
    await expect(await tiles(page)).toHaveLength(13);
  },
});

/** A clip plays in its tile; starting another pauses the first (Apart). */
export const Play = pageAt(STYLES, {
  me: ADMIN,
  empty: false,
  check: async (page) => {
    const p = within(page);
    await tiles(page);
    await userEvent.click(p.getByRole("button", { name: /^Play #1 / }));
    await p.findByRole("button", { name: /^Pause #1 / }, LATE);
    await userEvent.click(p.getByRole("button", { name: /^Play #2 / }));
    await p.findByRole("button", { name: /^Pause #2 / }, LATE);
    await p.findByRole("button", { name: /^Play #1 / }, LATE);
  },
});

/** Play together › Same clock: one press plays every clip; back to Apart, only the one pressed plays. */
export const PlaySameClock = pageAt(STYLES, {
  me: ADMIN,
  empty: false,
  check: async (page) => {
    const p = within(page);
    await tiles(page);
    const sync = p.getByRole("group", { name: "Play together" });
    await userEvent.click(within(sync).getByRole("button", { name: "Same clock" }));
    await userEvent.click(p.getByRole("button", { name: /^Play #1 / }));
    await waitFor(
      () => expect(p.getAllByRole("button", { name: /^Pause #/ }).length).toBeGreaterThan(1),
      LATE,
    );
    await userEvent.click(within(sync).getByRole("button", { name: "Apart" }));
    await waitFor(() => expect(p.getAllByRole("button", { name: /^Pause #/ })).toHaveLength(1));
    await p.findByRole("button", { name: /^Pause #1 / });
  },
});

/** Sound is one switch for the batch: the leader holds it through the per-frame align; followers stay muted. */
export const PlaySound = pageAt(STYLES, {
  me: ADMIN,
  empty: false,
  check: async (page) => {
    const p = within(page);
    await tiles(page);
    const clips = () => [...page.querySelectorAll("video")];
    const sync = p.getByRole("group", { name: "Play together" });
    await userEvent.click(within(sync).getByRole("button", { name: "Same clock" }));
    await userEvent.click(p.getByRole("button", { name: /^Play #1 / }));
    await waitFor(
      () => expect(p.getAllByRole("button", { name: "Mute" }).length).toBeGreaterThan(1),
      LATE,
    );
    const [lead] = p.getAllByRole("button", { name: "Mute" });
    if (!lead) throw new Error("no sound button");
    await userEvent.click(lead);
    // past many align frames: still muted
    await new Promise((r) => setTimeout(r, 500));
    expect(clips()[0]?.muted).toBe(true);
    expect(p.queryAllByRole("button", { name: "Mute" })).toHaveLength(0);
    const [on] = p.getAllByRole("button", { name: "Sound on" });
    if (!on) throw new Error("no sound button");
    await userEvent.click(on);
    await waitFor(() => expect(clips()[0]?.muted).toBe(false));
    expect(
      clips()
        .slice(1)
        .filter((v) => !v.paused)
        .every((v) => v.muted),
    ).toBe(true);
    // apart: the switch holds for the next clip played
    await userEvent.click(within(sync).getByRole("button", { name: "Apart" }));
    const [mute] = p.getAllByRole("button", { name: "Mute" });
    if (!mute) throw new Error("no sound button");
    await userEvent.click(mute);
    await userEvent.click(p.getByRole("button", { name: /^Play #2 / }));
    await p.findByRole("button", { name: /^Pause #2 / });
    expect(clips()[1]?.muted).toBe(true);
  },
});

/** The one switch reaches the full view and back: muted in the grid, the full view opens muted. */
export const PlaySoundFull = pageAt(STYLES, {
  me: ADMIN,
  empty: false,
  check: async (page) => {
    const p = within(page);
    const [first] = await tiles(page);
    if (!first) throw new Error("no tile");
    await userEvent.click(p.getByRole("button", { name: /^Play #1 / }));
    await userEvent.click(await p.findByRole("button", { name: "Mute" }, LATE));
    await userEvent.click(first);
    await p.findByText("#1 of 13");
    const full = () => page.querySelector<HTMLVideoElement>("[data-staged] video");
    await waitFor(() => expect(full()?.muted).toBe(true));
    const on = await p.findByRole("button", { name: "Sound on" });
    await userEvent.click(on);
    await waitFor(() => expect(full()?.muted).toBe(false));
    await userEvent.click(p.getByRole("button", { name: "Mute" }));
    await userEvent.keyboard("{Escape}");
    await tiles(page);
    await userEvent.click(p.getByRole("button", { name: /^Play #2 / }));
    await p.findByRole("button", { name: /^Pause #2 / }, LATE);
    expect(page.querySelectorAll("video")[1]?.muted).toBe(true);
    expect(p.getByRole("button", { name: "Sound on" })).toBeTruthy();
  },
});

/** Cuts of one footage: Same moment shows each cut's lanes. */
export const PlaySameMoment = pageAt("/variants/batches?b=promo-cut:3", {
  me: ADMIN,
  empty: false,
  check: async (page) => {
    const p = within(page);
    const sync = await p.findByRole("group", { name: "Play together" }, LATE);
    await userEvent.click(within(sync).getByRole("button", { name: "Same moment" }));
    await p.findByRole("button", { name: "Go to this moment in every cut" });
  },
});

/** K or Enter on a focused tile plays its clip; K again pauses (WA-1592). */
export const KeyPlay = pageAt(STYLES, {
  me: ADMIN,
  empty: false,
  check: async (page) => {
    const p = within(page);
    const [first] = await tiles(page);
    if (!first) throw new Error("no tile");
    first.focus();
    await userEvent.keyboard("{Enter}");
    await p.findByRole("button", { name: /^Pause #1 / }, LATE);
    await userEvent.keyboard("k");
    await p.findByRole("button", { name: /^Play #1 / }, LATE);
  },
});

/** A started clip seeks in its tile: End, then Home. */
export const Scrub = pageAt(STYLES, {
  me: ADMIN,
  empty: false,
  check: async (page) => {
    const p = within(page);
    await tiles(page);
    await userEvent.click(p.getByRole("button", { name: /^Play #1 / }));
    const seek = await p.findByRole("slider", { name: /^Seek #1 / }, LATE);
    await waitFor(
      () => expect(Number(seek.getAttribute("aria-valuemax"))).toBeGreaterThan(0),
      LATE,
    );
    seek.focus();
    await userEvent.keyboard("{End}");
    await waitFor(() =>
      expect(seek.getAttribute("aria-valuenow")).toBe(seek.getAttribute("aria-valuemax")),
    );
    await userEvent.keyboard("{Home}");
    await waitFor(() => expect(seek.getAttribute("aria-valuenow")).toBe("0"));
  },
});

/** A playing tile opens full at its place, still playing. */
export const PlayIntoFull = pageAt(STYLES, {
  me: ADMIN,
  empty: false,
  check: async (page) => {
    const p = within(page);
    await tiles(page);
    await userEvent.click(p.getByRole("button", { name: /^Play #1 / }));
    const seek = await p.findByRole("slider", { name: /^Seek #1 / }, LATE);
    seek.focus();
    await userEvent.keyboard("{ArrowRight}{ArrowRight}{ArrowRight}");
    await waitFor(() =>
      expect(Number(seek.getAttribute("aria-valuenow"))).toBeGreaterThanOrEqual(3),
    );
    await userEvent.click(p.getByRole("button", { name: /^#1 .*open full$/ }));
    await p.findByText("#1 of 13", {}, LATE);
    await p.findByRole("button", { name: "Pause" }, LATE);
    const full = p.getByRole("slider", { name: "Seek" });
    await waitFor(
      () => expect(Number(full.getAttribute("aria-valuenow"))).toBeGreaterThanOrEqual(3),
      LATE,
    );
  },
});

/** Worst case: names past two lines, an unbroken token, no posters. Synthetic. */
const LONG_NAME =
  "A cut whose name runs well past two lines because the agent wrote its whole idea into it, as agents do";
const worst = (o: { samples: Record<string, unknown>[] }) => ({
  ...o,
  samples: o.samples.map((x, i) => ({
    ...x,
    name: i % 3 === 0 ? LONG_NAME : i % 3 === 1 ? "x".repeat(80) : x.name,
    posterUrl: i % 4 === 0 ? null : x.posterUrl,
  })),
});
export const GridWorst = pageAt(STYLES, {
  me: ADMIN,
  empty: false,
  answers: {
    "variants/queue": () =>
      (ANSWERS["variants/queue"] as { samples: Record<string, unknown>[] }[]).map(worst),
    "variants/batch": (b: Record<string, unknown>) =>
      worst(
        (
          ANSWERS["variants/batch"] as (b: Record<string, unknown>) => {
            samples: Record<string, unknown>[];
          }
        )(b),
      ),
  },
  check: async (page) => {
    await expect(await tiles(page)).toHaveLength(13);
  },
});
export const GridWorstPhone: StoryObj = { ...GridWorst, globals: { viewport: { value: "phone" } } };

/** Close and send to Anton: the batch closes, Anton opens and holds the turn that points at it. */
export const Hand: StoryObj = tidy(
  (() => {
    const base = pageAt("/variants/batches?b=promo-cut:3", {
      me: ADMIN,
      empty: false,
      check: async (page) => {
        const p = within(page);
        const late = { timeout: 8000 };
        await userEvent.click(
          await p.findByRole("button", { name: "Close and send to Anton" }, late),
        );
        const chat = await p.findByRole("complementary", { name: "Agent" }, late);
        await within(chat).findAllByText(/^Batch 3 of promo-cut/, {}, late);
      },
    });
    const relay = fakeRelay({ tape: [], setups: SETUPS });
    return {
      ...base,
      parameters: { ...base.parameters, msw: [...relay, ...(base.parameters?.msw ?? [])] },
    };
  })(),
);

/** The next batch, made by a session while he reads this one: the page reads it live. */
let made = false;
const nextBatch = (go: boolean) =>
  pageAt("/variants/batches?b=opener:2", {
    me: ADMIN,
    empty: false,
    answers: {
      "variants/batch": (b: Record<string, unknown>) => {
        const whole = (ANSWERS["variants/batch"] as (b: Record<string, unknown>) => object)(b);
        return { ...whole, newer: made ? { n: 4, ref: "opener:4" } : null };
      },
    },
    check: async (page) => {
      made = false;
      const p = within(page);
      await p.findByText(/^Batch 2 ·/, {}, LATE);
      // a story before may leave its answer kept on the device: wait for this read
      await waitFor(() => expect(p.queryByText(/waits on you/)).toBeNull(), LATE);
      made = true;
      told(["variants"]);
      await p.findByText(/^Batch 4 waits on you/, {}, LATE);
      const body = within(document.body);
      await body.findByText("Batch 4 is ready", {}, LATE);
      // the next story's first read is before its play
      made = false;
      if (!go) return;
      await userEvent.click(body.getByRole("button", { name: "Open batch 4" }));
      await waitFor(() => expect(storyHref()).toMatch(/b=opener(%3A|:)4/));
    },
  });
/** It lands: a toast with the way there, and a line on the page. */
export const NextBatch = nextBatch(false);
/** Its toast's button opens it. */
export const NextBatchOpen = nextBatch(true);

/** The switcher (WA-1476): ‹ "i / n" › by place in the subject's list; opener has 1, 2, 4. */
const whole = (b: Record<string, unknown>) =>
  (ANSWERS["variants/batch"] as (b: Record<string, unknown>) => Record<string, unknown>)(b);
const switcher = async (page: HTMLElement, label: string) =>
  within(page).findByRole("button", { name: label }, LATE);

/** In the middle: both steps live; the count is by place, so n 4 is "3 / 3". */
export const SwitchMiddle = pageAt("/variants/batches?b=opener:2", {
  me: ADMIN,
  empty: false,
  check: async (page) => {
    await switcher(page, "All batches, 2 / 3");
    await expect(within(page).getByRole("button", { name: "Batch 1 (K)" })).toBeEnabled();
    await expect(within(page).getByRole("button", { name: /^Batch 4/ })).toBeEnabled();
  },
});

/** The first batch: K has nowhere to go. */
export const SwitchFirst = pageAt("/variants/batches?b=opener:1", {
  me: ADMIN,
  empty: false,
  check: async (page) => {
    await switcher(page, "All batches, 1 / 3");
    await expect(within(page).getByRole("button", { name: "No earlier batch" })).toBeDisabled();
  },
});

/** The menu: every batch of the subject, this one marked. */
export const SwitchMenu = pageAt("/variants/batches?b=opener:2", {
  me: ADMIN,
  empty: false,
  check: async (page) => {
    await userEvent.click(await switcher(page, "All batches, 2 / 3"));
    const body = within(document.body);
    const here = await body.findByRole("link", { name: /Openers that name a place/ }, LATE);
    await expect(here).toHaveAttribute("aria-current", "true");
    // the menu's own rows: the phone dock's badge is a "4" too
    const menu = within(here.parentElement as HTMLElement);
    await expect(menu.getByRole("link", { name: /^4/ })).not.toHaveAttribute("aria-current");
  },
});

/** A subject with one batch: no steps, no count; Tree stays. */
export const SwitchOne = pageAt("/variants/batches?b=opener:2", {
  me: ADMIN,
  empty: false,
  answers: {
    "variants/batch": (b: Record<string, unknown>) => {
      const w = whole(b);
      return { ...w, batches: [{ n: 2, title: null, state: "closed", ref: "opener:2" }] };
    },
  },
  check: async (page) => {
    await within(page).findByText(/^Batch 2 ·/, {}, LATE);
    await expect(within(page).queryByRole("button", { name: /^All batches/ })).toBeNull();
  },
});

/** J, then K: the batch swaps in place and the link follows. */
export const SwitchKeys = pageAt("/variants/batches?b=opener:2", {
  me: ADMIN,
  empty: false,
  check: async (page) => {
    await switcher(page, "All batches, 2 / 3");
    await userEvent.keyboard("j");
    await waitFor(() => expect(storyHref()).toMatch(/b=opener(%3A|:)4/), LATE);
    await switcher(page, "All batches, 3 / 3");
    await userEvent.keyboard("k");
    await waitFor(() => expect(storyHref()).toMatch(/b=opener(%3A|:)2/), LATE);
    await switcher(page, "All batches, 2 / 3");
  },
});

/** A step that fails: the batch on screen stays, with a bar to read again. */
export const SwitchFailed = pageAt("/variants/batches?b=opener:2", {
  me: ADMIN,
  empty: false,
  answers: {
    "variants/batch": (b: Record<string, unknown>) =>
      b.ref === "opener:1" ? refuse(500, "the store did not answer") : whole(b),
  },
  check: async (page) => {
    await switcher(page, "All batches, 2 / 3");
    await userEvent.keyboard("k");
    const bar = await within(page).findByRole("alert", {}, LATE);
    await expect(bar).toHaveTextContent(/^Batch 1 did not load/);
    await within(page).findByText(/^Batch 2 ·/);
  },
});

/** WA-1606: his marks the agent answered: the reply under each, where it landed, Compare. */
export const Answered = pageAt("/variants/batches?b=opener:1", {
  me: ADMIN,
  empty: false,
  check: async (page) => {
    const p = within(page);
    await p.findByText(/Named the hour and the place/, {}, LATE);
    await expect(p.getAllByRole("link", { name: "opener:2 #1" }).length).toBeGreaterThan(0);
    // a mark answered twice: both replies; a mark with none: no reply
    await expect(p.getByRole("link", { name: "opener:2 #3" })).toBeVisible();
  },
});

/** The version that answers: each mark it answers, from where, with the agent's why. */
export const AnswersOnChild = pageAt("/variants/batches?b=opener:2", {
  me: ADMIN,
  empty: false,
  check: async (page) => {
    const p = within(page);
    await p.findAllByText("Answers 1 mark", {}, LATE);
    await expect(p.getAllByRole("link", { name: "opener:1 #4" }).length).toBe(2);
  },
});

/** Compare: the marked version beside the one that answers it, the mark drawn on the first. */
const compareOpen = async (page: HTMLElement) => {
  const [go] = await within(page).findAllByRole("button", { name: "Compare" }, LATE);
  if (!go) throw new Error("no Compare");
  await userEvent.click(go);
  const box = await within(document.body).findByRole("dialog", {}, LATE);
  await within(box).findByText("Before");
  await within(box).findByText("After");
  return within(box);
};
export const CompareText = pageAt("/variants/batches?b=opener:2", {
  me: ADMIN,
  empty: false,
  check: async (page) => {
    const box = await compareOpen(page);
    await box.findByText("This version");
    await box.findByText(/When exactly\?/);
  },
});
export const CompareTextPhone: StoryObj = {
  ...CompareText,
  globals: { viewport: { value: "phone" } },
};

/** A page: open #1 full, Compare its box mark: both scenes, the box drawn on the first. */
export const ComparePage = pageAt("/variants/batches?b=hero-background:1", {
  me: ADMIN,
  empty: false,
  check: async (page) => {
    const p = within(page);
    await userEvent.click(await p.findByRole("button", { name: /^#1 .*open full$/ }, LATE));
    await p.findByText(/Lifted the top third/, {}, LATE);
    const box = await compareOpen(page);
    await box.findByText("hero-background:2 #1");
    // keys stay in the dialog: → and j move nothing, Escape closes Compare only
    await userEvent.keyboard("{ArrowRight}j");
    await box.findByText("hero-background:2 #1");
    await userEvent.keyboard("{Escape}");
    await waitFor(() => expect(within(document.body).queryByRole("dialog")).toBeNull(), LATE);
    await p.findByText(/Lifted the top third/);
  },
});
export const ComparePagePhone: StoryObj = {
  ...ComparePage,
  globals: { viewport: { value: "phone" } },
};

/** A spot mark's Compare: the dot on the scene where he put it. */
export const CompareSpot = pageAt("/variants/batches?b=hero-background:1", {
  me: ADMIN,
  empty: false,
  check: async (page) => {
    const p = within(page);
    await userEvent.click(await p.findByRole("button", { name: /^#1 .*open full$/ }, LATE));
    await p.findByText(/Pinned the light layer/, {}, LATE);
    const all = await p.findAllByRole("button", { name: "Compare" });
    await userEvent.click(all[1] as HTMLElement);
    const box = within(await within(document.body).findByRole("dialog", {}, LATE));
    await box.findByText(/This spot flickers/);
  },
});
