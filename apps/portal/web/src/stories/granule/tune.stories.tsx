import type { Meta, StoryObj } from "@storybook/react-vite";
import { HttpResponse, http } from "msw";
import { expect, userEvent, waitFor, within } from "storybook/test";
import SETUPS from "../../mocks/data/agent/setups.json";
import { ADMIN } from "../../mocks/data/me.js";
import { pageAt } from "../../mocks/page.js";
import { fakeRelay } from "../../mocks/relay.js";
import { HTTP } from "../../modules/agent/connect.js";

/** Granule, slice 1 (vireo/designs/2026-12-06-studio.md): the knobs beside a framed story. */
const meta: Meta = { title: "Granule/Tune" };
export default meta;

const withRelay = (base: StoryObj): StoryObj => ({
  ...base,
  parameters: {
    ...base.parameters,
    msw: [...fakeRelay({ tape: [], setups: SETUPS }), ...(base.parameters?.msw ?? [])],
  },
});

const LATE = { timeout: 8000 };

/** Every group, the agent's change over William's value with its why, and a moved value's reset. */
export const Default = withRelay(
  pageAt("/granule/tune", {
    me: ADMIN,
    check: async (page) => {
      const knobs = await within(page).findByRole("complementary", { name: "Knobs" }, LATE);
      await waitFor(
        () => expect(within(knobs).getByText(/Agent set 5 px; yours was 6 px/)).toBeTruthy(),
        LATE,
      );
      await expect(within(knobs).getAllByRole("slider").length).toBeGreaterThan(20);
    },
  }),
);

/** "Put mine back" writes William's value and closes the offer. */
export const PutMineBack = withRelay(
  pageAt("/granule/tune", {
    me: ADMIN,
    check: async (page) => {
      const knobs = await within(page).findByRole("complementary", { name: "Knobs" }, LATE);
      const back = await within(knobs).findByRole("button", { name: "Put mine back" }, LATE);
      await userEvent.click(back);
      await waitFor(() => expect(within(knobs).queryByText(/yours was/)).toBeNull(), LATE);
    },
  }),
);

/** No relay on this Mac: say how to start it. */
export const NoRelay: StoryObj = (() => {
  const base = pageAt("/granule/tune", {
    me: ADMIN,
    check: async (page) => {
      await within(page).findByText("The relay isn't running", undefined, LATE);
    },
  });
  return {
    ...base,
    parameters: {
      ...base.parameters,
      msw: [
        http.get(`${HTTP}/setups`, () => HttpResponse.error()),
        ...(base.parameters?.msw ?? []),
      ],
    },
  };
})();
