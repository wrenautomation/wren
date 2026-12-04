/** Canon › Library: Explorer over the Canon tree (WA-1565: Canon's Explorer is its Library) (`paths/*`), each kind of home in the preview. Fake server: `web/src/mocks/`. */
import type { Meta } from "@storybook/react-vite";
import { expect, userEvent, waitFor, within } from "storybook/test";
import { refuse } from "../../../mocks/api.js";
import { CANON_ROWS } from "../../../mocks/data/canon.js";
import { CANON_HOME } from "../../../mocks/data/canon-library.js";
import { ADMIN } from "../../../mocks/data/me.js";
import { pageAt, tidy } from "../../../mocks/page.js";
import { explorerHref, wholeHref } from "../../../modules/explorer/href.js";

const meta: Meta = { title: "Wren/Explorer/Canon" };
export default meta;

const WAIT = { timeout: 5000 };
const at = (route: string, view?: "list" | "gallery" | "map") => explorerHref(route, view);
const mapBox = (page: HTMLElement, path: string) =>
  page.querySelector<HTMLElement>(`[data-map="b:${path}"]`);
const REF = CANON_ROWS[0]?.id ?? "instagram-Fake1";
const LONG = "writing-tells-and-a-much-longer-topic-name-that-wraps";

/** One record open: an empty Canon holds none, so Empty mode has no state to check here. */
const ONE = { me: ADMIN, empty: false } as const;

/** The root: its four areas, and what needs a look beside them, every link a path in the tree. */
export const Default = tidy(
  pageAt("/canon/library", {
    me: ADMIN,
    check: async (page) => {
      const view = within(page);
      // two stale cites on one guide count once, with the open conflict
      await expect(await view.findByText("Needs a look (3)", {}, WAIT)).toBeVisible();
      await expect(view.getByRole("link", { name: /^Topics/ })).toBeVisible();
      await expect(
        view.getByRole("link", { name: "Two sources disagree on the first cut" }),
      ).toHaveAttribute("href", at("canon/records/conflict/conflict-cut-length-fake"));
      await expect(view.getByRole("link", { name: "Writing tells: Copy" })).toHaveAttribute(
        "href",
        at(`canon/topics/${LONG}/sets/writing-tells-copy`),
      );
      await expect(view.getByRole("link", { name: /^Findings/ })).toHaveAttribute(
        "href",
        at("canon/records/finding"),
      );
      await expect(view.getByText("Personal brand, then licensing")).toBeVisible();
      // the Add box sits over the root only
      await expect(view.getByRole("region", { name: "Add a source" })).toBeVisible();
    },
  }),
);

/** A topic: its layers in the column; its size, posters and the whole page in the preview. */
export const Topic = tidy(
  pageAt(at("canon/topics/video-editing"), {
    ...ONE,
    check: async (page) => {
      const view = within(page);
      await expect(
        await view.findByRole("link", { name: "Open the whole topic" }, WAIT),
      ).toHaveAttribute("href", wholeHref("canon/topics/video-editing"));
      await expect(view.getByText("2 rule sets, 4 lines")).toBeVisible();
      await expect(view.getByText("1 open conflict")).toBeVisible();
      await expect(
        view.getByRole("link", { name: "Cuts on the kick, captions one word at a time" }),
      ).toHaveAttribute("href", at(`canon/references/${REF}`));
    },
  }),
);

/** A set's links in the preview: the chain in one line and the way to its graph. */
export const SetLinks = tidy(
  pageAt(at("canon/topics/video-editing/sets/video-editing-captions"), {
    ...ONE,
    check: async (page) => {
      const view = within(page);
      const links = await view.findByRole("region", { name: "Links" }, WAIT);
      await expect(
        within(links).getByText("1 source → 1 line → this set → 2 guides"),
      ).toBeVisible();
      await expect(
        within(links).getByRole("link", { name: "Open the links graph" }),
      ).toHaveAttribute(
        "href",
        wholeHref("canon/topics/video-editing/sets/video-editing-captions"),
      );
    },
  }),
);

/** A set's Links graph whole: sources → lines → the set → the guides that load it. */
export const SetLinksGraph = tidy(
  pageAt(wholeHref("canon/topics/video-editing/sets/video-editing-cuts"), {
    ...ONE,
    check: async (page) => {
      const view = within(page);
      await expect(
        await view.findByRole("heading", { name: "Video editing: Cuts" }, WAIT),
      ).toBeVisible();
      // the graph chunk loads after the page (slow in dev Storybook)
      await waitFor(
        () => expect(page.querySelector('[data-id="guide:video-editing"]')).not.toBeNull(),
        { timeout: 20000 },
      );
      await expect(view.getByText("VC-1")).toBeVisible();
    },
  }),
);

/** A source's Links graph whole: the source → the lines it backs → their sets → their guides. */
export const SourceLinksGraph = tidy(
  pageAt(wholeHref(`canon/references/${REF}`), {
    ...ONE,
    check: async (page) => {
      const view = within(page);
      await expect(
        await view.findByRole(
          "heading",
          { name: "Cuts on the kick, captions one word at a time" },
          WAIT,
        ),
      ).toBeVisible();
      // the graph chunk loads after the page (slow in dev Storybook)
      await waitFor(
        () => expect(page.querySelector('[data-id="guide:video-editing"]')).not.toBeNull(),
        { timeout: 20000 },
      );
      await expect(view.getByText("video-editing-captions")).toBeVisible();
    },
  }),
);

/** A rule set: its lines as markdown; a cite goes to its record's home in the tree. */
export const RuleSet = tidy(
  pageAt(at("canon/topics/video-editing/sets/video-editing-cuts"), {
    ...ONE,
    check: async (page) => {
      const view = within(page);
      // the body's line, then its row's sub
      const [line] = await view.findAllByText(/Cut on the beat, never between beats\./, {}, WAIT);
      // through the preview's rise-in
      await waitFor(() => expect(line).toBeVisible(), WAIT);
      // checks the href, no click: the shot stays on the set
      const cite = view.getAllByRole("link", { name: "[1]" })[0];
      await expect(decodeURIComponent(cite?.getAttribute("href") ?? "")).toContain(
        "at=canon/records/finding/cuts-land-on-the-kick-fake01",
      );
    },
  }),
);

/** One rule line: its text once, and the agent source behind it. */
export const RuleLine = tidy(
  pageAt(at("canon/topics/video-editing/sets/video-editing-cuts/VC-3"), {
    ...ONE,
    check: async (page) => {
      const view = within(page);
      // once in the preview; at 1280 its column row too
      const shown = await view.findAllByText(
        "Never cut away from the speaker mid-word. [3]",
        {},
        WAIT,
      );
      await expect(shown.length).toBeLessThanOrEqual(2);
      await expect(shown.at(-1)).toBeVisible();
      await expect(view.getAllByText("Agent source").length).toBeGreaterThan(0);
    },
  }),
);

const linkTo = (page: HTMLElement, path: string) => page.querySelector(`a[href="${at(path)}"]`);

/** A base line clients replace: its overridden-by relation lists each client line, "Stale" where the base moved on. */
export const LineOverridden = tidy(
  pageAt(at("canon/topics/video-editing/sets/video-editing-cuts/VC-2"), {
    ...ONE,
    check: async (page) => {
      const view = within(page);
      const [text] = await view.findAllByText(
        "client-a: Hold the first frame for half a second: their viewers read the logo.",
        {},
        WAIT,
      );
      await waitFor(() => expect(text).toBeVisible(), WAIT);
      await expect(
        linkTo(
          page,
          "canon/clients/client-a/topics/video-editing/sets/client-a-video-editing-cuts/CA-1",
        ),
      ).not.toBeNull();
      await expect(view.getAllByText("Stale").length).toBeGreaterThan(0);
    },
  }),
);

const CLIENT_B = "canon/clients/client-b/topics/video-editing/sets/client-b-video-editing";

/** A client's root: its overlay at a glance, stale overrides flagged. */
export const Client = tidy(
  pageAt(at("canon/clients/client-b"), {
    ...ONE,
    check: async (page) => {
      const view = within(page);
      await expect(await view.findByText("2 overrides", {}, WAIT)).toBeVisible();
      await expect(view.getByText("2 stale")).toBeVisible();
    },
  }),
);

const BASE_VC2 = "Hold the first frame for a third of a second.";

/** A client line: its replaces relation lists the base line as the base reads now. */
export const ClientLine = tidy(
  pageAt(at("canon/clients/client-a/topics/video-editing/sets/client-a-video-editing-cuts/CA-1"), {
    ...ONE,
    check: async (page) => {
      const view = within(page);
      const [base] = await view.findAllByText(BASE_VC2, {}, WAIT);
      await waitFor(() => expect(base).toBeVisible(), WAIT);
      await expect(
        linkTo(page, "canon/topics/video-editing/sets/video-editing-cuts/VC-2"),
      ).not.toBeNull();
      await expect(view.queryByText("Stale")).toBeNull();
    },
  }),
);

/** A client line whose base line changed since: "Stale" on the base line's row. */
export const ClientLineStale = tidy(
  pageAt(at(`${CLIENT_B}/CB-2`), {
    ...ONE,
    check: async (page) => {
      const view = within(page);
      const [base] = await view.findAllByText(BASE_VC2, {}, WAIT);
      await waitFor(() => expect(base).toBeVisible(), WAIT);
      await expect(view.getAllByText("Stale").length).toBeGreaterThan(0);
    },
  }),
);

/** A client line whose base line is gone: said plainly, nothing to open. */
export const ClientLineGone = tidy(
  pageAt(at(`${CLIENT_B}/CB-3`), {
    ...ONE,
    check: async (page) => {
      const view = within(page);
      await expect(await view.findByText(/Base line gone/, {}, WAIT)).toBeVisible();
      await expect(view.queryByRole("link", { name: "VC-4" })).toBeNull();
    },
  }),
);

/** A reference: the player and his note; the lines it backs are the preview's links. */
export const Reference = tidy(
  pageAt(at(`canon/references/${REF}`), {
    ...ONE,
    check: async (page) => {
      const view = within(page);
      await expect(await view.findByText("His note", {}, WAIT)).toBeVisible();
      await expect(view.getByText("this source → 2 lines → 2 sets → 1 guide")).toBeVisible();
      await expect(view.queryByRole("heading", { name: "Backs", level: 3 })).toBeNull();
    },
  }),
);

/** A finding: fields whole, a cite not in Canon marked in its links. */
export const Record = tidy(
  pageAt(at("canon/records/finding/cuts-land-on-the-kick-fake01"), {
    ...ONE,
    check: async (page) => {
      const view = within(page);
      await expect(await view.findByText("confidence", {}, WAIT)).toBeVisible();
      await expect(view.getByText("findings/cuts-land-on-the-kick-fake01.md")).toBeVisible();
      await expect(view.getAllByText("Not in Canon").length).toBeGreaterThan(0);
    },
  }),
);

/** A topic's references: shots filed as pictures show their picture on the tile. */
export const TopicShots = tidy(
  pageAt(at("canon/topics/video-editing/references"), {
    ...ONE,
    check: async (page) => {
      const view = within(page);
      await expect(await view.findByRole("link", { name: /^A list app/ }, WAIT)).toBeVisible();
      await waitFor(() =>
        expect(page.querySelector('img[src="/canon/shot-wide.svg"]')).not.toBeNull(),
      );
    },
  }),
);

/** A shot open: the picture whole above its fields. */
export const ShotOpened = tidy(
  pageAt(at("canon/records/source/image-fakeshotwide1"), {
    ...ONE,
    check: async (page) => {
      await expect(
        await within(page).findByRole("img", { name: /^A list app/ }, WAIT),
      ).toBeVisible();
    },
  }),
);

/** A direction doc: frontmatter as code, the rest as markdown. */
export const File = tidy(
  pageAt(at("canon/files/direction/2026-11-12-personal-brand.md"), {
    ...ONE,
    check: async (page) => {
      const view = within(page);
      await expect(await view.findByText("date: 2026-11-12", {}, WAIT)).toBeVisible();
      await expect(view.getByText("each skill climbs to licensing")).toBeVisible();
    },
  }),
);

/** References open on groups: by the topics that cite them, his own saves, by creator, all. */
export const References = tidy(
  pageAt(at("canon/references"), {
    ...ONE,
    check: async (page) => {
      const view = within(page);
      for (const [name, to] of [
        [/^By topic/, "by-topic"],
        [/^Saved by you/, "yours"],
        [/^By creator/, "by-creator"],
        [/^All/, "all"],
      ] as const)
        await expect(await view.findByRole("link", { name }, WAIT)).toHaveAttribute(
          "href",
          at(`canon/references/${to}`),
        );
    },
  }),
);

/** The references a topic cites; each opens inside the group. */
export const ReferencesOfTopic = tidy(
  pageAt(at("canon/references/by-topic/video-editing"), {
    ...ONE,
    check: async (page) => {
      await expect(
        await within(page).findByRole("link", { name: /^Cuts on the kick/ }, WAIT),
      ).toHaveAttribute("href", at(`canon/references/by-topic/video-editing/${REF}`));
    },
  }),
);

/** Every reference as a poster wall. */
export const Gallery = tidy(
  pageAt(at("canon/references/all", "gallery"), {
    me: ADMIN,
    check: async (page) => {
      const view = within(page);
      await expect(
        await view.findByRole("link", { name: /Pricing in one whiteboard/ }, WAIT),
      ).toBeVisible();
    },
  }),
);

/** The root as a map: its areas as boxes, the first level open, the links between them as lines. */
export const MapRoot = tidy(
  pageAt(at("canon", "map"), {
    me: ADMIN,
    check: async (page) => {
      await waitFor(() => expect(page.querySelectorAll("[data-line]").length).toBeGreaterThan(0), {
        timeout: 10_000,
      });
      await expect(mapBox(page, "canon/topics")?.hasAttribute("data-open")).toBe(true);
      await expect(
        within(page).getByRole("button", { name: "Map", pressed: true }),
      ).toBeInTheDocument();
    },
  }),
);

/** A rule line in Map: the boxes on its way open, its box picked, the line beside. */
export const MapAtLine = tidy(
  pageAt(at("canon/topics/video-editing/sets/video-editing-cuts/VC-3", "map"), {
    ...ONE,
    check: async (page) => {
      const box = "canon/topics/video-editing/sets/video-editing-cuts/VC-3";
      await waitFor(() => expect(mapBox(page, box)?.hasAttribute("data-picked")).toBe(true), {
        timeout: 10_000,
      });
      const [shown] = await within(page).findAllByText(
        "Never cut away from the speaker mid-word. [3]",
        {},
        WAIT,
      );
      await waitFor(() => expect(shown).toBeVisible(), WAIT);
    },
  }),
);

/** A line picked: its links by kind beside the map; each end stays in Map. */
export const MapLink = tidy(
  pageAt(at("canon", "map"), {
    me: ADMIN,
    check: async (page) => {
      await waitFor(() => expect(page.querySelector("[data-line]")).not.toBeNull(), {
        timeout: 10_000,
      });
      const hit = page.querySelector("[data-line]")?.nextElementSibling;
      await userEvent.click(hit as unknown as HTMLElement);
      await within(page).findByText(/\d+ links?$/, {}, WAIT);
      await waitFor(() => expect(page.querySelector("article section ul a")).not.toBeNull(), WAIT);
      await expect(page.querySelector("article section ul a")?.getAttribute("href")).toMatch(
        /view=map$/,
      );
    },
  }),
);

/** The map's read fails: what failed and Try again; the view switch stays. */
export const MapFailed = pageAt(at("canon", "map"), {
  me: ADMIN,
  answers: { "paths/map": refuse(500, "The map could not be laid out") },
  check: async (page) => {
    const view = within(page);
    await expect(await view.findByRole("button", { name: /Try again/ }, WAIT)).toBeVisible();
    await expect(view.getByRole("button", { name: "Map", pressed: true })).toBeInTheDocument();
  },
});

/** Before the first sync in Map: one line on how Canon gets here, not a second error for the map. */
export const MapNotIndexed = pageAt(at("canon", "map"), {
  me: ADMIN,
  empty: false,
  answers: {
    "paths/columns": {
      columns: [],
      error: { code: "not-indexed", message: "Canon has no index here yet", route: "canon" },
    },
    "paths/map": refuse(404, "Canon has no index here yet"),
    "canon/home": { ...CANON_HOME, indexed: false, head: null, topics: [] },
  },
  check: async (page) => {
    const view = within(page);
    await expect(await view.findByText(/after its first sync/, {}, WAIT)).toBeVisible();
    await expect(view.queryByText(/This map/)).toBeNull();
  },
});

/** Find under the root: the words matched, each result a link to its home. */
export const Find = tidy(
  pageAt("/canon/library", {
    me: ADMIN,
    check: async (page) => {
      const view = within(page);
      await userEvent.type(await view.findByRole("searchbox", {}, WAIT), "kick");
      const found = await view.findByText(/Found in Canon/, {}, WAIT);
      // through the results' rise-in
      await waitFor(() => expect(found).toBeVisible(), WAIT);
      // checks the href, no click: the shot stays on the results
      const hit = await view.findByRole("link", { name: /Cuts land on the kick drum/ }, WAIT);
      await expect(decodeURIComponent(hit.getAttribute("href") ?? "")).toContain(
        "cuts-land-on-the-kick",
      );
    },
  }),
);

/** Before the first sync: the tree says how Canon gets here. */
export const NotIndexed = pageAt("/canon/library", {
  me: ADMIN,
  // the first-run state already: Canon with no index
  empty: false,
  answers: {
    "paths/columns": {
      columns: [],
      error: { code: "not-indexed", message: "Canon has no index here yet", route: "canon" },
    },
    "canon/home": { ...CANON_HOME, indexed: false, head: null, topics: [] },
  },
  check: async (page) => {
    await expect(await within(page).findByText(/after its first sync/, {}, WAIT)).toBeVisible();
  },
});

export const Loading = pageAt("/canon/library", { me: ADMIN, mode: "pending" });

export const Failed = pageAt("/canon/library", {
  me: ADMIN,
  mode: "fails",
  check: async (page) => {
    await expect(await within(page).findByRole("alert", {}, WAIT)).toBeVisible();
  },
});
