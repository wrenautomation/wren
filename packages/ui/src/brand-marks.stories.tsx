import type { Meta, StoryObj } from "@storybook/react-vite";
import { BRAND_MARKS, type BrandMarkName } from "./brand-marks.js";
import { Icon } from "./icons.js";
import { NAV_ON, NAV_ROW } from "./layout.js";

// WA-1469: Anton, Vireo, Canon and Studio on every ground the app draws them on. The planet, moon, pages
// and hollow nodes are holes, so each ground must show through them (no grey disc on the hover wash
// or the active tint). Canon's newest node is solid accent; Studio's lens glint stays white.
export default {
  title: "Brand/Marks",
  id: "brand-marks",
} satisfies Meta;

type Story = StoryObj;

const NAMES = Object.keys(BRAND_MARKS) as BrandMarkName[];
const KEY = { anton: "agent", vireo: "vireo", canon: "canon", studio: "studio" } as const;
const SIZES = [15, 16, 22, 24, 32, 48, 96];
const PURPLE = "[--icon-accent:var(--nav-icon-accent)]";

export const Marks: Story = {
  render: () => (
    <div className="grid max-w-[1080px] gap-10 text-(--ui-ink)">
      {NAMES.map((n) => (
        <section key={n} className="grid gap-4">
          <h2 className="m-0 text-[15px] font-semibold capitalize">{n}</h2>
          <div className="flex flex-wrap items-end gap-6">
            {SIZES.map((s) => (
              <figure key={s} className={`m-0 grid justify-items-center gap-1.5 ${PURPLE}`}>
                <Icon name={KEY[n]} size={s} />
                <figcaption className="text-[12px] text-(--ui-ink-3)">{s}</figcaption>
              </figure>
            ))}
          </div>
          <div className="flex flex-wrap gap-6">
            <div className="grid w-[220px] gap-0.5">
              <span className={NAV_ROW}>
                <Icon name={KEY[n]} size={16} />
                Row
              </span>
              <span className={`${NAV_ROW} bg-(--ui-accent-wash)`}>
                <Icon name={KEY[n]} size={16} />
                Row on hover
              </span>
              <span className={`${NAV_ROW} ${NAV_ON}`} aria-current="page">
                <Icon name={KEY[n]} size={16} />
                Row on screen
              </span>
            </div>
            <div className="grid size-[92px] place-items-center rounded-(--ui-radius) bg-(--ui-canvas)">
              <span
                className={`grid size-[46px] place-items-center rounded-full bg-(--ui-paper) shadow-[var(--ui-raise),var(--ui-lift)] ${PURPLE}`}
              >
                <Icon name={KEY[n]} size={22} />
              </span>
            </div>
          </div>
        </section>
      ))}
    </div>
  ),
};
