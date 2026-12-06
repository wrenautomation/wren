/** A workspace's look: Account's Look page for its owners, a client's record for Wren's team. */
import { LoadFailed, Loading, LookEditor, PageHeader } from "@wren/ui";
import { call, ME_CHANGED, type Me } from "../../api.js";
import { useCall } from "../../load.js";
import type { PageProps } from "../../module.js";
import { QUIET } from "../work/bits.js";
import { usePeople } from "./load.js";

/** The editor on `client`'s stored look; `setLook` says who may save it. */
export function ClientLook({ client }: { client: string }) {
  const me = useCall(`look:${client}`, () => call<Me>("delivery/me"));
  if (me.error && !me.data) return <LoadFailed error={me.error} onRetry={me.retry} />;
  if (!me.data) return <Loading lines={4} />;
  const here = me.data.clients.find((c) => c.id === client);
  if (here && !here.can.includes("manage"))
    return <p className={QUIET}>Only an admin or an owner can change the look.</p>;
  return (
    <LookEditor
      key={client}
      look={here?.look ?? null}
      onSave={async (look) => {
        await call("console/setLook", { client, look });
        dispatchEvent(new Event(ME_CHANGED));
      }}
    />
  );
}

export function Look(props: PageProps) {
  const people = usePeople(props);
  return (
    <>
      <PageHeader
        title="Look"
        lede="Your workspace's colors, saved as you change them. Start from your brand color or logo."
      />
      {people.error && !people.data ? (
        <LoadFailed error={people.error} onRetry={people.retry} />
      ) : !people.data ? (
        <Loading lines={4} />
      ) : people.data.canManage ? (
        <ClientLook client={props.client} />
      ) : (
        <p className={QUIET}>Only an owner of the account can change its look.</p>
      )}
    </>
  );
}
