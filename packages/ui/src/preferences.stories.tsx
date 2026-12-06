import type { Meta, StoryObj } from "@storybook/react-vite";
import { useState } from "react";
import { expect, fn, userEvent, waitFor, within } from "storybook/test";
import { Switch } from "./components/ui/switch.js";
import { Seg } from "./controls.js";
import { DISPLAY, type Display, readDisplay } from "./display.js";
import { WORST } from "./fixtures/index.js";
import { type Look, LookEditor } from "./look.js";
import { DisplaySettings, SettingsGroup, SettingsRow } from "./preferences.js";

export default {
  title: "Components/Forms/Preferences",
  id: "preferences",
} satisfies Meta;

type Story = StoryObj;

const BRAND: Look = { brand: { color: "#3552d4" } };
const CUSTOM: Look = {
  canvas: "#e9eef2",
  paper: "#ffffff",
  ink: "#0f1720",
  "ink-2": "#3c4a57",
  accent: "#1f5fbf",
  "on-accent": "#ffffff",
  good: "#2f7a3a",
  bad: "#a8150f",
};

/**
 * A Display held in the story, as the shell's prefs hold it. `look`: Wren's colors rows with
 * that saved look; none, a client's Your settings.
 */
function Held({
  start = DISPLAY,
  look,
  save = async () => {},
}: {
  start?: Display;
  look?: Look | undefined;
  save?: (look: Look) => Promise<unknown>;
}) {
  const [display, setDisplay] = useState(start);
  const dark = display.scheme === "dark";
  return (
    <div className="max-w-[720px]">
      <DisplaySettings
        control={{
          display,
          dark,
          set: (p) => setDisplay(p ? readDisplay({ ...display, ...p }) : DISPLAY),
        }}
        look={
          look === undefined ? undefined : <LookEditor own={{ dark }} look={look} onSave={save} />
        }
        onKeys={() => {}}
      />
    </div>
  );
}

/** Wren's Preferences: Wren's colors, nothing changed, Reset off. */
export const Default: Story = {
  render: () => <Held look={null} />,
  play: async ({ canvasElement }) => {
    const c = within(canvasElement);
    await expect(c.getByRole("button", { name: "Reset to defaults" })).toBeDisabled();
    await userEvent.click(c.getByRole("switch", { name: "Counts" }));
    await expect(c.getByRole("switch", { name: "Counts" })).not.toBeChecked();
    await expect(c.getByRole("button", { name: "Reset to defaults" })).toBeEnabled();
  },
};

/** Changed: dark, large text, snug rows, icons only, counts off. */
export const Changed: Story = {
  render: () => (
    <Held
      look={null}
      start={{
        ...DISPLAY,
        scheme: "dark",
        text: "large",
        density: "snug",
        sidebar: "icons",
        counts: false,
        motion: "less",
      }}
    />
  ),
};

/** Colors from one brand color: its rows, the preview and the contrast report. */
export const Brand: Story = {
  render: () => <Held look={BRAND} />,
  play: async ({ canvasElement }) => {
    const c = within(canvasElement);
    for (const row of ["Brand color", "Contrast", "Style", "Chart colors"])
      await expect(c.getAllByText(row)[0]).toBeVisible();
    await expect(c.getByText("Contrast check")).toBeVisible();
  },
};

/** Brand saves the story hears. */
const brandSave = fn(async (_look: Look) => {});

/** Typed text that is no color yet is not saved; a color saves once, after the pause. */
export const BrandTyping: Story = {
  render: () => <Held look={BRAND} save={brandSave} />,
  play: async ({ canvasElement }) => {
    brandSave.mockClear();
    const c = within(canvasElement);
    const hex = c.getAllByRole("textbox", { name: "Brand color" })[0];
    if (!hex) throw new Error("no hex box");
    await userEvent.clear(hex);
    await userEvent.type(hex, "#12");
    await expect(hex).toHaveAttribute("aria-invalid", "true");
    await userEvent.type(hex, "a456");
    await waitFor(() => expect(brandSave).toHaveBeenCalledTimes(1), { timeout: 2000 });
    const saved = brandSave.mock.calls[0]?.[0] as { brand: { color: string } };
    await expect(saved.brand.color).toBe("#12a456");
  },
};

/** Each color typed: one row per color, and the preview. */
export const Custom: Story = { render: () => <Held look={CUSTOM} /> };

/** A client's Your settings: no Colors rows. */
export const Client: Story = { render: () => <Held /> };

/** A client's Look page (Wren's team or its owner): Default theme first, the same rows, a preview beside. */
export const ClientLook: Story = {
  render: () => (
    <LookEditor
      look={{ preset: "night", brand: { color: "#c2410c", scheme: "dark" } }}
      onSave={async () => {}}
    />
  ),
  play: async ({ canvasElement }) => {
    const c = within(canvasElement);
    const theme = c.getByRole("group", { name: "Default theme" });
    await expect(within(theme).getByRole("button", { name: "Dark" })).toHaveAttribute(
      "aria-pressed",
      "true",
    );
  },
};

/** Long words: a label and a note wrap; the control keeps its size. */
export const Worst: Story = {
  render: () => {
    const [on, setOn] = useState(true);
    const [pick, setPick] = useState("a");
    return (
      <div className="max-w-[720px]">
        <SettingsGroup title={WORST.longLabel}>
          <SettingsRow inline label={WORST.longLabel} note={WORST.longText}>
            {(id) => (
              <Switch
                aria-label="Long"
                aria-describedby={id}
                checked={on}
                onCheckedChange={setOn}
              />
            )}
          </SettingsRow>
          <SettingsRow label={WORST.email} note={WORST.nonLatin}>
            {() => (
              <Seg
                label="Pick"
                value={pick}
                items={[
                  { value: "a", label: "Automatically" },
                  { value: "b", label: "Never" },
                  { value: "c", label: "Ask me" },
                ]}
                onChange={setPick}
              />
            )}
          </SettingsRow>
        </SettingsGroup>
      </div>
    );
  },
};
