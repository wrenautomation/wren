/** The viewer's own frame and theme. Wren's Preferences and a client's Your settings both draw it. */
import { DisplaySettings, Loading, PageHeader, showKeys, useFrame } from "@wren/ui";

/** Every preference, saved for this person as they change. */
export function DisplaySection({ look }: { look?: string }) {
  const frame = useFrame();
  return frame ? (
    <DisplaySettings control={frame} look={look} onKeys={showKeys} />
  ) : (
    <Loading lines={6} />
  );
}

export function Preferences() {
  return (
    <div className="grid max-w-[720px] gap-8">
      <PageHeader
        title="Preferences"
        lede="Saved as you change them, on every device you sign in on. Only you see these."
      />
      <DisplaySection look="/settings/look" />
    </div>
  );
}
