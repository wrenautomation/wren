/** Settings (top level): look and experiments; the bare place. Fake server: `web/src/mocks/`. */
import type { Meta } from "@storybook/react-vite";
import { ADMIN } from "../../../mocks/data/me.js";
import { pageAt, shows } from "../../../mocks/page.js";

const meta: Meta = { title: "Wren/Settings" };
export default meta;

// the bare place opens on Look, which has no empty state
export const Place = pageAt("/settings", { empty: false, me: ADMIN });

export const Look = pageAt("/settings/look", {
  empty: false,
  me: ADMIN,
  check: shows("Look", "Save"),
});

export const Experiments = pageAt("/settings/experiments", { empty: false, me: ADMIN });
