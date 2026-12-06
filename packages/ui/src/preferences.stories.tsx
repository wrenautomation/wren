import type { Meta, StoryObj } from "@storybook/react-vite";
import { useState } from "react";
import { expect, userEvent, within } from "storybook/test";
import { Switch } from "./components/ui/switch.js";
import { Seg } from "./controls.js";
import { DISPLAY, type Display, readDisplay } from "./display.js";
import { WORST } from "./fixtures/index.js";
import { DisplaySettings, SettingsGroup, SettingsRow } from "./preferences.js";

export default {
  title: "Components/Forms/Preferences",
  id: "preferences",
} satisfies Meta;

type Story = StoryObj;

/** A Display held in the story, as the shell's prefs hold it. */
function Held({ start = DISPLAY, look }: { start?: Display; look?: string }) {
  const [display, setDisplay] = useState(start);
  return (
    <div className="max-w-[720px]">
      <DisplaySettings
        control={{
          display,
          set: (p) => setDisplay(p ? readDisplay({ ...display, ...p }) : DISPLAY),
        }}
        look={look}
        onKeys={() => {}}
      />
    </div>
  );
}

/** Wren's Preferences: every group, nothing changed, Reset off. */
export const Default: Story = {
  render: () => <Held look="#look" />,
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
      look="#look"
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

/** A client's Your settings: no Workspace group. */
export const Client: Story = { render: () => <Held /> };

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
