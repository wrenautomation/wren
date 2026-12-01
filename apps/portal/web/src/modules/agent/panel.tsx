/**
 * The agent beside any page (designs/2026-11-04-multi-user-runtime.md, Decision 6): one column in
 * the shell, outside the page's keyed tree, so a chat lives across pages. Closed and idle, it
 * unmounts: the socket closes and frees a relay slot; reopened, the chat reads back by its id.
 * Open and width on the device; the chat per tab.
 */
import {
  AgentChatsMenu,
  AgentTitleMark,
  Alert,
  type Hand,
  Loading,
  PANEL,
  PanelAct,
  PanelDock,
  SidePanel,
} from "@wren/ui";
import { type ReactNode, useCallback, useContext, useEffect, useState } from "react";
import { useFolders } from "../../folders.js";
import { useCall } from "../../load.js";
import { keep, recall } from "../../local.js";
import { AgentChat, ChatTitle } from "./chat.js";
import { relaySessions, relaySetups } from "./connect.js";
import { closeText } from "./thread.js";
import { pageToken } from "./use-agent.js";

const KEPT = "wren.agent.panel";
const TAB = "wren.agent.chat";
/** The stored keys: a story opens the panel on a chat with them. */
export const PANEL_KEYS = { open: KEPT, chat: TAB } as const;

interface Kept {
  open: boolean;
  width: number;
}

const read = (): Kept => {
  try {
    const k = JSON.parse(recall(KEPT) ?? "{}") as Partial<Kept>;
    const w = Number(k.width);
    return {
      open: k.open === true,
      width: w >= PANEL.min && w <= PANEL.max ? w : PANEL.width,
    };
  } catch {
    return { open: false, width: PANEL.width };
  }
};

/** Open state and width, kept; ⌘J (Ctrl+J) toggles. */
export function useAgentPanel(on: boolean) {
  const [k, setK] = useState(read);
  const set = useCallback((p: Partial<Kept>) => {
    setK((o) => {
      const n = { ...o, ...p };
      keep(KEPT, JSON.stringify(n));
      return n;
    });
  }, []);
  useEffect(() => {
    if (!on) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key.toLowerCase() !== "j" || !(e.metaKey || e.ctrlKey) || e.altKey || e.shiftKey)
        return;
      e.preventDefault();
      setK((o) => {
        const n = { ...o, open: !o.open };
        keep(KEPT, JSON.stringify(n));
        return n;
      });
    };
    addEventListener("keydown", onKey);
    return () => removeEventListener("keydown", onKey);
  }, [on]);
  return { ...k, set };
}

interface Tab {
  /** Per setup: its chat and model. */
  chats?: Record<string, string | null>;
  models?: Record<string, string>;
}
const tabRead = (): Tab => {
  try {
    return JSON.parse(sessionStorage.getItem(TAB) ?? "{}") as Tab;
  } catch {
    return {};
  }
};
const tabKeep = (t: Tab) => {
  try {
    sessionStorage.setItem(TAB, JSON.stringify(t));
  } catch {}
};

export function AgentPanel({
  open,
  width,
  onWidth,
  onClose,
  hand,
  page,
  owner,
}: {
  open: boolean;
  width: number;
  onWidth: (w: number) => void;
  onClose: () => void;
  /** A turn a page hands the chat (`drive.ts`). */
  hand: Hand | null;
  /** The page the next turn names, as `App › Page (/path)`. */
  page: string | undefined;
  /** The Mac's owner (`ownerOf`). */
  owner: boolean;
}) {
  const [busy, setBusy] = useState(false);
  // closed and idle: nothing mounted, no socket
  if (!open && !busy) return null;
  return (
    <SidePanel open={open} label="Agent" width={width} onWidth={onWidth} onClose={onClose}>
      <PanelChat hand={hand} page={page} owner={owner} onRunning={setBusy} onClose={onClose} />
    </SidePanel>
  );
}

function PanelChat({
  hand,
  page,
  owner,
  onRunning,
  onClose,
}: {
  hand: Hand | null;
  page: string | undefined;
  owner: boolean;
  onRunning: (r: boolean) => void;
  onClose: () => void;
}) {
  const docked = useContext(PanelDock);
  const setups = useCall("agent:setups", () => relaySetups(), { kept: false });
  const [tab, setTab] = useState(tabRead);
  const put = (p: Tab) =>
    setTab((o) => {
      const n = { ...o, ...p };
      tabKeep(n);
      return n;
    });
  const list = setups.data ?? [];
  // one agent (WA-1470): the page and skill route the turn, not a picked setup
  const setup = list.find((s) => s.name === "anton") ?? list[0];
  // the same list the Ask page reads: a name given in one shows in the other
  const sessions = useCall(setup ? `agent:sessions:${setup.name}` : null, async () =>
    relaySessions(setup?.name ?? "", await pageToken()),
  );
  const filed = useFolders("chat", owner);
  // before a chat: the head alone, so the planet lands and Close is in reach
  const bare = (body: ReactNode) => (
    <>
      <div className="flex flex-none items-center gap-2 border-(--ui-hair) border-b py-3 pr-3 pl-4">
        <AntonName />
        <span className="flex-1" />
        <CloseAnton onClose={onClose} />
      </div>
      {body}
    </>
  );
  if (setups.error && !setups.data) {
    const c = closeText(setups.error);
    return bare(
      <div className="p-4">
        <Alert onRetry={c.retry ? setups.retry : undefined}>{c.text}</Alert>
      </div>,
    );
  }
  if (!setup)
    return bare(
      setups.data ? (
        <p className="m-0 p-4 text-[13.5px] text-(--ui-ink-2)">No agent setup on this Mac.</p>
      ) : (
        <div className="p-4">
          <Loading shape="rows" lines={3} />
        </div>
      ),
    );
  const chat = tab.chats?.[setup.name] ?? null;
  const putChat = (id: string | null) => put({ chats: { ...tabRead().chats, [setup.name]: id } });
  const stored = sessions.data?.find((r) => r.session === chat)?.title;
  const model = tab.models?.[setup.name] || setup.model;
  return (
    <AgentChat
      key={setup.name}
      setup={setup}
      chat={chat}
      model={model}
      onModel={(v) => put({ models: { ...tabRead().models, [setup.name]: v } })}
      hand={hand}
      owner={owner}
      page={page}
      className="min-h-0 flex-1"
      beside
      askAbout={docked}
      head={(first, seen) => (
        // v116 `.an-h`: the name, what is open, then the chats, new and close
        <div className="flex flex-none flex-wrap items-center gap-x-2 gap-y-1 border-(--ui-hair) border-b py-3 pr-3 pl-4">
          <AntonName />
          <span className="flex min-w-0 flex-1">{seen}</span>
          <span className="flex flex-none items-center gap-0.5">
            <AgentChatsMenu
              rows={sessions.data ?? undefined}
              open={chat}
              hrefOf={() => "#"}
              onOpen={(r) => putChat(r.session)}
              folders={
                filed.folders
                  ? { id: `chats:${setup.name}`, ...filed, folders: filed.folders }
                  : undefined
              }
            />
            <PanelAct icon="plus" label="New chat" onClick={() => putChat(null)} />
            <CloseAnton onClose={onClose} />
          </span>
          {/* a saved chat: its name, a click renames it; a new one has none */}
          {chat ? (
            <ChatTitle
              setup={setup.name}
              chat={chat}
              title={stored ?? first ?? "Chat"}
              onRenamed={sessions.retry}
              className="basis-full text-[13.5px]"
            />
          ) : null}
        </div>
      )}
      onSession={putChat}
      onRunning={onRunning}
    />
  );
}

/** The head's title: the planet the corner door lands as (WA-1469), then the name. */
function AntonName() {
  return (
    <span className="flex flex-none items-center gap-2">
      <AgentTitleMark />
      <span className="text-[14px] font-semibold text-(--ui-ink)">Anton</span>
    </span>
  );
}

function CloseAnton({ onClose }: { onClose: () => void }) {
  return <PanelAct icon="close" label="Close Anton" keys="⌘J" onClick={onClose} />;
}
