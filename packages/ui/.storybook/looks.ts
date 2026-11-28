/**
 * The looks each story is tested in: Wren's workspace (glass) in both themes and both widths, a
 * phone's and a desktop's; the empty pass wears a client's (plain).
 * Two passes cover all four: axe reads each theme's contrast, and each width's layout once.
 * One Vitest project each (vitest.config.ts); run.mjs runs them one after another.
 */
export const LOOKS = [
  { look: "glass", theme: "light", viewport: "phone", name: "light-390" },
  { look: "glass", theme: "dark", viewport: "desktop", name: "dark-1280" },
] as const;

/**
 * The portal's page stories once more with no records: each shows its empty state (mocks/page.tsx).
 * In a client's look (no glass), so the clients' look stays tested.
 */
export const EMPTY_PASS = {
  look: "plain",
  theme: "light",
  viewport: "desktop",
  name: "empty-1280",
} as const;
