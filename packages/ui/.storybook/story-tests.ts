/**
 * Every story as a test (designs/2026-10-17-storybook-visual-tests.md): it renders, its `play`
 * runs, axe checks it. Two projects (looks.ts): light at 390, dark at 1280. Shared by each
 * Storybook (`@wren/ui/storybook/tests`); run it through `wren-stories` (run.mjs), which queues on
 * the Mac's checks lock.
 */
import { join, resolve } from "node:path";
import { storybookTest } from "@storybook/addon-vitest/vitest-plugin";
import { playwright } from "@vitest/browser-playwright";
import { defineConfig } from "vitest/config";
// `.ts`: another package's Vitest loads this file in Node, which maps no `.js` to `.ts`.
import { EMPTY_PASS, LOOKS } from "./looks.ts";

/** run.mjs starts one Chromium and passes its address: the projects share it. */
const shared = process.env.WREN_UI_BROWSER;

/**
 * The story-test config for the Storybook in `configDir` (a package's `.storybook`). `empty`: story
 * files (from the package root) for one more pass, `EMPTY_PASS`, with the `data` global on Empty
 * (the portal's page stories, mocks/page.tsx); run.mjs runs it on `--empty`.
 */
export function storyTests(configDir: string, { empty = [] }: { empty?: string[] } = {}) {
  const passes = [
    ...LOOKS.map((l) => ({ ...l, globals: { look: l.look }, include: undefined })),
    ...(empty.length
      ? [{ ...EMPTY_PASS, globals: { look: EMPTY_PASS.look, data: "empty" }, include: empty }]
      : []),
  ];
  return defineConfig({
    root: resolve(configDir, ".."),
    test: {
      // A fixed count, not one per core: memory stays bounded. CI's runner has 4 cores to itself;
      // the Mac's 16 GB: one renderer (each grows past 1 GB over a whole Storybook)
      maxWorkers: process.env.GITHUB_ACTIONS ? 4 : 1,
      projects: passes.map(({ theme, viewport, name, globals, include }) => ({
        extends: true,
        // a story's own `data` global hides the pass's: the page reads the pass here (portal preview.tsx)
        define: {
          "import.meta.env.STORY_PASS_DATA": JSON.stringify(
            (globals as { data?: string }).data ?? "",
          ),
        },
        plugins: [
          storybookTest({
            configDir,
            initialGlobals: { theme, viewport: { value: viewport }, ...globals },
          }),
        ],
        test: {
          name,
          // a held press (`UNDO_MS`, 10 s) that a story lets land
          testTimeout: 30_000,
          ...(include ? { include } : {}),
          setupFiles: [join(import.meta.dirname, "vitest.setup.ts")],
          browser: {
            enabled: true,
            headless: true,
            provider: playwright({
              ...(shared
                ? { connectOptions: { wsEndpoint: shared } }
                : // synthetic clicks: no gesture for a clip with sound (run.mjs too)
                  { launchOptions: { args: ["--autoplay-policy=no-user-gesture-required"] } }),
              contextOptions: {
                reducedMotion: "reduce",
                colorScheme: theme,
                locale: "en-US",
                timezoneId: "UTC",
                deviceScaleFactor: 1,
              },
            }),
            instances: [{ browser: "chromium" }],
          },
        },
      })),
    },
  });
}
