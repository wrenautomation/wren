/** Back office, the bare place: it opens on Documents. Fake server: `web/src/mocks/`. */
import type { Meta } from "@storybook/react-vite";
import { ADMIN } from "../../../mocks/data/me.js";
import { pageAt } from "../../../mocks/page.js";

const meta: Meta = { title: "Wren/Back office/Place" };
export default meta;

export const Place = pageAt("/office", { me: ADMIN });
