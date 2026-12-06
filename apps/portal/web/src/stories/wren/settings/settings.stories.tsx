/** Settings (top level): preferences, colors and type, experiments; the bare place. Fake server: `web/src/mocks/`. */
import type { Meta, StoryObj } from "@storybook/react-vite";
import { expect, userEvent, waitFor, within } from "storybook/test";
import { ADMIN } from "../../../mocks/data/me.js";
import { pageAt, shows } from "../../../mocks/page.js";

const meta: Meta = { title: "Wren/Settings" };
export default meta;

// the bare place opens on Preferences, which has no empty state
export const Place = pageAt("/settings", { empty: false, me: ADMIN });

/** His prefs, kept for the story: each write lands, as on the server. */
const kept = () => {
  const mine: Record<string, unknown> = {};
  return {
    "console/prefs": () => mine,
    "console/setPref": (b: Record<string, unknown>) => {
      mine[String(b.key)] = b.value;
      return { ok: true };
    },
  };
};

export const Preferences = pageAt("/settings/preferences", {
  empty: false,
  me: ADMIN,
  answers: kept(),
  check: shows("Preferences", "Show keys", "Reset to defaults"),
});

/** The sidebar's sun or moon flips the page, and the Theme row follows; Reset brings the look's own back. */
export const ThemeFlip: StoryObj = {
  ...pageAt("/settings/preferences", { empty: false, me: ADMIN, answers: kept() }),
  play: async ({ canvasElement }) => {
    const page = within(canvasElement);
    const theme = await page.findByRole("group", { name: "Theme" }, { timeout: 4000 });
    const pressed = () => within(theme).getByRole("button", { pressed: true }).textContent;
    // the dark projects start at night (the toolbar's look)
    const start = pressed();
    const dark = start === "Dark";
    // a phone has no sidebar foot: the row does it there
    const flip =
      page.queryByRole("button", { name: dark ? "Light theme" : "Dark theme" }) ??
      within(theme).getByRole("button", { name: dark ? "Light" : "Dark" });
    await userEvent.click(flip);
    await waitFor(() => expect(pressed()).toBe(dark ? "Light" : "Dark"));
    await expect(document.documentElement.dataset.scheme === "dark").toBe(!dark);
    await userEvent.click(page.getByRole("button", { name: "Reset to defaults" }));
    await waitFor(() => expect(pressed()).toBe(start));
  },
};

export const Look = pageAt("/settings/look", {
  empty: false,
  me: ADMIN,
  check: shows("Colors and type", "Save"),
});

export const Experiments = pageAt("/settings/experiments", { empty: false, me: ADMIN });
