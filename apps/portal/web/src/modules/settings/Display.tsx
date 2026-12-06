/** The viewer's own frame and theme. Wren's Preferences and a client's Your settings both draw it. */
import { DisplaySettings, Loading, LookEditor, PageHeader, showKeys, useFrame } from "@wren/ui";
import { useMyLook } from "../../look-pref.js";

/** Every preference, saved for this person as they change; Wren's colors too, at Wren. */
export function DisplaySection() {
  const frame = useFrame();
  const look = useMyLook();
  if (!frame || (look && !look.ready)) return <Loading lines={6} />;
  return (
    <DisplaySettings
      control={frame}
      look={
        look ? (
          <LookEditor
            own={{ dark: !!frame.dark }}
            look={look.value ?? null}
            onSave={async (next) => {
              look.set(next);
            }}
          />
        ) : undefined
      }
      onKeys={showKeys}
    />
  );
}

export function Preferences() {
  return (
    <div className="grid max-w-[720px] gap-8">
      <PageHeader
        title="Preferences"
        lede="Saved as you change them, on every device you sign in on. Only you see these."
      />
      <DisplaySection />
    </div>
  );
}
