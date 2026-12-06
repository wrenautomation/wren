/**
 * The portal Storybook's preview: `@wren/ui`'s frame over the app's stylesheet, and a fake server
 * (MSW) started before each story. A story's answers are `parameters.msw` (`web/src/mocks/`).
 * The `data` toolbar: Messy answers every call as prod looks, Empty with no records (`setData`,
 * mocks/api.ts).
 * The sidebar follows the portal's: Wren's places and their groups, Weaver, Vireo, then a
 * client's; the ui parts follow in ui's own groups (dev server only, main.ts). A story's id comes
 * from its title (`stories/<place>/<group>/<file>`), so it moves when the file does.
 * In kestrel's frame (`?kestrel`), Alt+click posts the element's source (`data-insp-path`,
 * main.ts) and its tagged ancestors' to kestrel, which opens the screen's own file.
 */
import "../web/src/app.css";
import type { Decorator, Preview } from "@storybook/react-vite";
import { preview } from "@wren/ui/storybook/frame";
import { mswLoader } from "msw-storybook-addon/csf3";
import { keep } from "../web/src/local.js";
import { THEME_KEY } from "../web/src/look-pref.js";
import { type DataLook, setData } from "../web/src/mocks/api.js";

if (window.parent !== window && new URLSearchParams(location.search).has("kestrel"))
  window.addEventListener(
    "click",
    (e) => {
      if (!e.altKey || e.shiftKey || !(e.target instanceof Element)) return;
      // every tagged ancestor, innermost first: the shared part and the screen that holds it
      const chain: string[] = [];
      for (let el = e.target.closest("[data-insp-path]"); el; ) {
        chain.push(el.getAttribute("data-insp-path") as string);
        el = el.parentElement?.closest("[data-insp-path]") ?? null;
      }
      if (!chain.length) return;
      e.preventDefault();
      e.stopPropagation();
      window.parent.postMessage({ kestrel: "source", at: chain[0], chain }, "*");
    },
    true,
  );

const data: Decorator = (Story, ctx) => {
  // the Empty pass wins over a story's own `data: "tidy"` (story-tests.ts)
  const pass = import.meta.env.STORY_PASS_DATA as string | undefined;
  setData(pass === "empty" ? "empty" : ((ctx.globals.data as DataLook | undefined) ?? "messy"));
  // the theme toolbar as the app's own `?theme=` try: the app's look then wins whole, never over the frame's
  keep(THEME_KEY, ctx.globals.theme === "dark" ? "night" : "");
  return <Story />;
};

export default {
  ...preview,
  decorators: [data, ...(preview.decorators as Decorator[])],
  globalTypes: {
    ...preview.globalTypes,
    data: {
      description: "The fake server's data: tidy, as messy as prod, or no records",
      toolbar: {
        title: "Data",
        items: [
          { value: "tidy", title: "Tidy" },
          { value: "messy", title: "Messy" },
          { value: "empty", title: "Empty" },
        ],
        dynamicTitle: true,
      },
    },
  },
  initialGlobals: { ...preview.initialGlobals, data: "messy" },
  loaders: [mswLoader()],
  parameters: {
    ...preview.parameters,
    options: {
      storySort: {
        // Redesign first (WA-1456); App: the portal's sidebar order (modules/places.ts); then the kit's
        order: [
          "Redesign",
          ["Intro", "Shell", "Anton", "Aerie", "Today", "Variants", "*"],
          "App",
          [
            "Intro",
            "Wren",
            [
              "Shell",
              "Agent chat",
              "Map",
              [
                "Overview",
                "Loading and empty",
                "Panels",
                "Focus",
                "Layers",
                "History",
                "Drafts",
                "Import and export",
                "Offer shapes",
                "Offers",
              ],
              "Today",
              ["Overview", "Approve and messages", "Mail", "Calendar"],
              "Campaigns",
              ["Overview", "Content", "Outreach", "Cold email"],
              "People",
              "Back office",
              ["Money", "Team", "Workspace"],
            ],
            "Weaver",
            "Vireo",
            ["Batches", "Projects"],
            "Client",
            [
              "Today",
              "Project",
              "Campaigns",
              ["Reactivation", "Content"],
              "People",
              ["Lists", "Journeys"],
              "Back office",
              ["Account", "Contract", "Money", "Accounts", "Team"],
              "States",
            ],
          ],
          // the kit's order, as in packages/ui/.storybook/preview.tsx (Storybook reads it statically)
          "Foundations",
          ["Palette", "Motion", "*"],
          "Templates",
          ["Intro", "*"],
          "Components",
          [
            "Intro",
            "Shell and nav",
            "Lists",
            "Forms",
            "Controls and feedback",
            "Charts and graphs",
            ["All charts", "Dashboard", "*"],
            "Agent chat",
            "Map",
          ],
          "Lab",
          ["Intro", "*"],
        ],
      },
    },
  },
} satisfies Preview;
