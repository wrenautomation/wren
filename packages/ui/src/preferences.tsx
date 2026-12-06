/**
 * The Preferences page: a standard settings page, after Linear's Preferences: titled groups, each one framed list of
 * rows, each row a label and a note on the left and its control on the right; stacked when
 * narrow (designs/2026-12-06-settings-page.md).
 */
import { type ReactNode, useId } from "react";
import { Switch } from "./components/ui/switch.js";
import { Button, ButtonLink, Seg } from "./controls.js";
import type { Scheme } from "./display.js";
import { displayDiff } from "./display.js";
import { cx } from "./format.js";
import { type DisplayControl, frameChange, Key } from "./frame.js";
import { SECTION_TITLE } from "./layout.js";

/** One titled group: a framed list of rows, hairlines inset from the frame (Linear). */
export function SettingsGroup({
  title,
  children,
  className,
}: {
  title: string;
  children: ReactNode;
  className?: string | undefined;
}) {
  const id = useId();
  return (
    <section aria-labelledby={id} className={cx("@container min-w-0", className)}>
      <h2 id={id} className={cx("mb-2.5", SECTION_TITLE)}>
        {title}
      </h2>
      <div className="divide-y divide-(--ui-hair) rounded-(--ui-radius-panel) border border-(--ui-hair) px-4">
        {children}
      </div>
    </section>
  );
}

/** One row: what it sets and a one-line note, its control at the right; under them when narrow. */
export function SettingsRow({
  label,
  note,
  inline = false,
  children,
}: {
  label: string;
  note?: ReactNode;
  /** A small control (a switch): at the right at every width. */
  inline?: boolean | undefined;
  /** The control; called with the label's id, for a control that needs a name. */
  children: (labelId: string) => ReactNode;
}) {
  const id = useId();
  return (
    <div
      className={cx(
        "grid min-w-0 gap-x-6 gap-y-2.5 py-3.5",
        inline
          ? "grid-cols-[minmax(0,1fr)_auto] items-center"
          : "@md:grid-cols-[minmax(0,1fr)_auto] @md:items-center",
      )}
    >
      <div className="min-w-0">
        <div
          id={id}
          className="text-[14px]/[1.45] font-medium [overflow-wrap:anywhere] text-(--ui-ink)"
        >
          {label}
        </div>
        {note ? (
          <p className="mt-0.5 text-[13px]/[1.45] text-pretty [overflow-wrap:anywhere] text-(--ui-ink-2)">
            {note}
          </p>
        ) : null}
      </div>
      <div className={cx("min-w-0", inline ? "justify-self-end" : "@md:justify-self-end")}>
        {children(id)}
      </div>
    </div>
  );
}

const SCHEME_ITEMS = [
  { value: "light", label: "Light" },
  { value: "dark", label: "Dark" },
  { value: "system", label: "System" },
] as const;

/**
 * Every setting of the viewer's own frame (`display.ts`), saved as it changes. Wren's
 * Preferences page and a client's Your settings both draw it.
 */
export function DisplaySettings({
  control,
  look,
  onKeys,
}: {
  control: DisplayControl;
  /** Where the workspace's own colors and type are set: Wren's workspace only. */
  look?: string | undefined;
  onKeys?: (() => void) | undefined;
}) {
  const { display: d, set, dark } = control;
  const on = (label: string, checked: boolean, change: (v: boolean) => void) => (id: string) => (
    <Switch aria-label={label} aria-describedby={id} checked={checked} onCheckedChange={change} />
  );
  return (
    <div className="grid gap-10">
      <SettingsGroup title="Appearance">
        <SettingsRow label="Theme" note="Light, dark, or as your device is set.">
          {() => (
            <Seg<Scheme>
              label="Theme"
              value={d.scheme ?? (dark ? "dark" : "light")}
              items={SCHEME_ITEMS}
              onChange={(scheme) => frameChange(() => set({ scheme }))}
            />
          )}
        </SettingsRow>
        <SettingsRow label="Text size" note="Text in the page. The sidebar keeps its size.">
          {() => (
            <Seg
              label="Text size"
              value={d.text}
              items={[
                { value: "small", label: "Small" },
                { value: "normal", label: "Normal" },
                { value: "large", label: "Large" },
              ]}
              onChange={(text) => set({ text })}
            />
          )}
        </SettingsRow>
        <SettingsRow label="Rows" note="How tight lists and tables sit.">
          {() => (
            <Seg
              label="Rows"
              value={d.density}
              items={[
                { value: "roomy", label: "Roomy" },
                { value: "snug", label: "Snug" },
              ]}
              onChange={(density) => set({ density })}
            />
          )}
        </SettingsRow>
        <SettingsRow inline label="Reduce motion" note="Turns off slides and fades.">
          {on("Reduce motion", d.motion === "less", (v) => set({ motion: v ? "less" : "system" }))}
        </SettingsRow>
      </SettingsGroup>

      <SettingsGroup title="Sidebar">
        <SettingsRow
          label="Sidebar"
          note={
            <>
              Full, its icons, or a bar on top. <Key>[</Key> folds it, <Key>{"\\"}</Key> swaps it.
            </>
          }
        >
          {() => (
            <Seg
              label="Sidebar"
              value={d.sidebar}
              items={[
                { value: "full", label: "Full" },
                { value: "icons", label: "Icons" },
                { value: "top", label: "Top bar" },
              ]}
              onChange={(sidebar) => frameChange(() => set({ sidebar }))}
            />
          )}
        </SettingsRow>
        <SettingsRow
          inline
          label="App's pages"
          note={
            <>
              The open app's page list. <Key>]</Key> hides it.
            </>
          }
        >
          {on("App's pages", !d.pagesShut, (v) => set({ pagesShut: !v }))}
        </SettingsRow>
        <SettingsRow inline label="Counts" note="What waits in each app, beside its name.">
          {on("Counts", d.counts, (counts) => set({ counts }))}
        </SettingsRow>
        <SettingsRow
          inline
          label="Frame"
          note="The canvas around the window. Off, the window meets the edges."
        >
          {on("Frame", d.frame, (frame) => frameChange(() => set({ frame })))}
        </SettingsRow>
      </SettingsGroup>

      {look ? (
        <SettingsGroup title="Workspace">
          <SettingsRow
            label="Colors and type"
            note="Wren's workspace look. A client's keeps theirs."
          >
            {() => (
              <ButtonLink href={look} tone="secondary" size="sm">
                Customize
              </ButtonLink>
            )}
          </SettingsRow>
        </SettingsGroup>
      ) : null}

      {onKeys ? (
        <SettingsGroup title="Keyboard">
          <SettingsRow
            label="Shortcuts"
            note={
              <>
                Every key the portal knows. <Key>?</Key> opens them anywhere.
              </>
            }
          >
            {() => (
              <Button tone="secondary" size="sm" onClick={onKeys}>
                Show keys
              </Button>
            )}
          </SettingsRow>
        </SettingsGroup>
      ) : null}

      <div>
        <Button tone="quiet" size="sm" disabled={!displayDiff(d)} onClick={() => set(null)}>
          Reset to defaults
        </Button>
      </div>
    </div>
  );
}
