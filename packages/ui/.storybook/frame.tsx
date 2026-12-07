import type { Decorator, Preview } from "@storybook/react-vite";
import { QueryClientProvider } from "@tanstack/react-query";
import { type ReactNode, useRef } from "react";
import { QUERIES } from "../src/data/query.js";
import { GranuleOverlay } from "../src/granule.js";
import { HintLayer } from "../src/hint-layer.js";
import { PRESETS, type Theme, usePageTheme, withGlass } from "../src/theme.js";
import { Feedback } from "./feedback.js";

/**
 * The frame every story renders in, shared by each Storybook (`@wren/ui/storybook/frame`): the
 * portal's look (the `look` toolbar picks Wren's workspace or a client's, the `theme` toolbar light or dark), the one query
 * client and the hover-text layer. Each Storybook's preview adds its own stylesheet. The cache is
 * cleared on each story, so one story's answer never shows in the next.
 */
/** Each workspace in the toolbar, light and dark: Wren's wears the glass, a client's none. */
const LOOKS = {
  glass: { light: withGlass(PRESETS.wren), dark: withGlass(PRESETS.night) },
  plain: { light: PRESETS.wren, dark: PRESETS.night },
} satisfies Record<string, { light: Theme; dark: Theme }>;
type LookName = keyof typeof LOOKS;
// old links: wren was a client's look, raycast Wren's
const lookName = (v: unknown): LookName => (v === "plain" || v === "wren" ? "plain" : "glass");

function Frame({
  id,
  look,
  dark,
  bare,
  children,
}: {
  id: string;
  look: LookName;
  dark: boolean;
  bare: boolean;
  children: ReactNode;
}) {
  usePageTheme(LOOKS[look][dark ? "dark" : "light"]);
  // Cleared before the story's first render, so its reads never see the last story's answers.
  const shown = useRef("");
  if (shown.current !== id) {
    shown.current = id;
    QUERIES.clear();
  }
  return (
    <QueryClientProvider client={QUERIES}>
      <div
        // parts outside the shell size off the story, as pages off #main
        className="@container/main"
        style={{
          backgroundColor: "var(--ui-canvas)",
          backgroundImage: "var(--ui-backdrop)",
          backgroundAttachment: "fixed",
          color: "var(--ui-ink)",
          fontFamily: "var(--ui-font)",
          minHeight: "100vh",
          padding: bare ? 0 : 24,
        }}
      >
        {children}
      </div>
      <HintLayer />
      {/* Dev only: a build, a shot or a story test never draws it. */}
      {/* webdriver: shoot.mjs and probes run dev Storybook; the toolbar sits on the agent circle */}
      {import.meta.env.MODE === "development" && !navigator.webdriver ? (
        <>
          {/* a Granule board tile: Granule alone, no Agentation in every frame */}
          {IN_TILE ? null : <Feedback story={id} />}
          {/* above the "Send notes to" picker (feedback.tsx) */}
          <GranuleOverlay at={{ left: 12, bottom: 60 }} />
        </>
      ) : null}
    </QueryClientProvider>
  );
}

const IN_TILE = new URLSearchParams(location.search).get("granule") === "tile";

const frame: Decorator = (Story, { id, globals, parameters }) => (
  <Frame
    id={id}
    look={lookName(globals.look)}
    dark={globals.theme === "dark"}
    bare={parameters.layout === "fullscreen"}
  >
    <Story />
  </Frame>
);

/** The phone shell switches under 900px (`PHONE`), so a phone width sits in the list. */
const size = (width: number, height: number) => ({ width: `${width}px`, height: `${height}px` });
const VIEWPORTS = {
  phone: { name: "Phone 390", styles: size(390, 844), type: "mobile" },
  tablet: { name: "Tablet 820", styles: size(820, 1180), type: "tablet" },
  desktop: { name: "Desktop 1280", styles: size(1280, 900), type: "desktop" },
} as const;

export const preview: Preview = {
  decorators: [frame],
  globalTypes: {
    look: {
      description: "Wren's workspace (glass) or a client's (plain)",
      toolbar: {
        title: "Look",
        items: [
          { value: "glass", title: "Wren's" },
          { value: "plain", title: "A client's" },
        ],
        dynamicTitle: true,
      },
    },
    theme: {
      description: "Light or dark, within the look pair",
      // A title, not a Storybook icon: kit-door.test.ts reads `icon: "…"` as one of the kit's.
      toolbar: {
        title: "Theme",
        items: [
          { value: "light", title: "Light" },
          { value: "dark", title: "Dark" },
        ],
        dynamicTitle: true,
      },
    },
  },
  initialGlobals: { look: "glass", theme: "light" }, // Wren's workspace
  parameters: {
    // Frame pads the story itself (24px), or not for `layout: "fullscreen"`.
    layout: "padded",
    viewport: { options: VIEWPORTS },
    // Every story fails its test on an a11y violation; a known gap says "todo" with a reason.
    // Colour contrast is off (William, 10-21): the artifact sets the colours, not axe.
    a11y: { test: "error", config: { rules: [{ id: "color-contrast", enabled: false }] } },
  },
};
