/**
 * Redesign › Anton: the agent docked beside the page under pills (designs/2026-11-26-redesign.md
 * D3): a planet at the lower right opens a card on the wallpaper and flies into its head as the
 * title (WA-1469); Close, Esc or ⌘J fly it back.
 */
import type { Meta, StoryObj } from "@storybook/react-vite";
import { HttpResponse, http } from "msw";
import { expect, userEvent, waitFor, within } from "storybook/test";
import { HTTP } from "../modules/agent/connect.js";
import { docked, LONG, onPhone, STORED } from "./docked.js";

const meta: Meta = { title: "Anton", globals: { look: "glass" } };
export default meta;

const typing = () => document.activeElement?.getAttribute("aria-label") === "Message";

/** Shut: the planet; a click flies it into the head and focuses the composer; Close and Esc fly it back. */
export const Shut = docked("/variants", async (page) => {
  if (onPhone()) return;
  const c = within(page);
  const door = await c.findByRole("button", { name: "Agent" }, LONG);
  await userEvent.click(door);
  await c.findByText("Anton", {}, LONG);
  await c.findByPlaceholderText(/^Ask about /, {}, LONG);
  // open: one planet, in the head; the corner is the composer's
  await waitFor(() => expect(typing()).toBe(true), LONG);
  await expect(door).not.toBeVisible();
  await expect(document.querySelector("[data-agent-slot]")).toBeVisible();
  await userEvent.click(await c.findByRole("button", { name: "Close Anton" }, LONG));
  await waitFor(() => expect(document.activeElement).toBe(door), LONG);
  await expect(door).toBeVisible();
  // Esc in the panel
  await userEvent.click(door);
  await waitFor(() => expect(typing()).toBe(true), LONG);
  await userEvent.keyboard("{Escape}");
  await waitFor(() => expect(document.activeElement).toBe(door), LONG);
  // ⌘J spam mid-flight: it lands where the last press says
  for (let i = 0; i < 5; i++) await userEvent.keyboard("{Meta>}j{/Meta}");
  await waitFor(() => expect(typing()).toBe(true), LONG);
  await waitFor(() => expect(document.querySelector("[data-agent-flight]")).toBeNull(), LONG);
});

/** Open on a stored chat: its name under the head, the person's words in a grey bubble. */
export const OpenChat = docked(
  "/variants",
  async (page) => {
    const c = within(page);
    await c.findByText("Anton", {}, LONG);
    await c.findByText(/A test of the chat page/, {}, LONG);
  },
  STORED,
);

/** Open, empty: head and composer only. */
export const OpenEmpty = docked(
  "/aerie/tasks",
  async (page) => {
    const c = within(page);
    await c.findByText("Anton", {}, LONG);
  },
  null,
);

/** The relay down: the head still carries the planet and Close above the error. */
export const RelayDown: StoryObj = (() => {
  const s = docked(
    "/variants",
    async (page) => {
      const c = within(page);
      await c.findByText(/isn't running on this Mac|relay/i, {}, LONG);
      await c.findByRole("button", { name: "Close Anton" }, LONG);
      if (!onPhone()) await expect(document.querySelector("[data-agent-slot]")).toBeVisible();
    },
    null,
  );
  return {
    ...s,
    parameters: {
      ...s.parameters,
      msw: [http.get(`${HTTP}/setups`, () => HttpResponse.error()), ...(s.parameters?.msw ?? [])],
    },
  };
})();
