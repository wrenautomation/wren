/**
 * One chat with a setup, as a page or the shell's panel draws it: the head, the thread, files,
 * and the page the turn is sent from (designs/2026-11-04-multi-user-runtime.md, Decisions 6, 7).
 */
import type { Who } from "@wren/core/access";
import {
  AgentChanges,
  AgentPick,
  AgentStatus,
  AgentTasks,
  AgentThread,
  Button,
  ChangesTally,
  ConfirmCard,
  cx,
  type Hand,
  Icon,
  Input,
  Loading,
  modelName,
  PageSeen,
  type PickOption,
  takeHand,
  useSeenParts,
} from "@wren/ui";
import { useEffect, useMemo, useRef, useState } from "react";
import { linkPreview } from "../../api.js";
import { keep, recall } from "../../local.js";
import { decidedTurn, useChatChanges } from "./changes.js";
import { relayFile, relayRename, type SetupInfo } from "./connect.js";
import { toolsDoneIn } from "./drive.js";
import { ACCEPT } from "./files.js";
import { pageToken, useAgent } from "./use-agent.js";
import { VIEWS } from "./views.js";

const WELCOME: Record<string, { title: string; text: string; suggestions: readonly string[] }> = {
  vireo: {
    title: "What are we tuning?",
    text: "Vireo makes a batch of versions, you mark them on the Variants page, and it makes the next from your calls. Hand it a marked batch from the page, or ask here.",
    suggestions: [
      "What waits on me?",
      "What is winning, and why?",
      "Start a subject from my direction.",
      "Which guides are ready to lock?",
    ],
  },
  weaver: {
    title: "What should I research?",
    text: "The agent plans the research with weaver, runs it, and answers with sources. Each step shows as it runs. Add a file, a picture or a video and it reads that too.",
    suggestions: [
      "What did the last weaver run find?",
      "What do dental clinics pay for patient reactivation?",
      "Find benchmarks for cold email reply rates in 2026.",
      "Which CRMs do small law firms use most?",
    ],
  },
};

/** The Mac's owner: a Wren admin. The relay decides the same from `delivery/me` (Decision 11). */
export const ownerOf = (who: Who | undefined): boolean =>
  !!who && "team" in who && who.team === "admin";

const EFFORT: readonly PickOption[] = [
  { value: "low", label: "Low", hint: "Fastest, fewest tokens" },
  { value: "medium", label: "Medium" },
  { value: "high", label: "High" },
  { value: "xhigh", label: "Extra high" },
  { value: "max", label: "Max", hint: "Slowest, most thorough" },
];

/** No pick runs the model's default; it shows by name, as the CLI applies it, never "auto". */
function effortOptions(now: string | undefined): readonly PickOption[] {
  const name = EFFORT.find((o) => o.value === now)?.label;
  return [
    {
      value: "",
      label: name ? `${name} · default` : "Default",
      // the chip: the level alone, so the composer's foot stays one row at 440
      chip: name ?? "Default",
      hint: "The model's own level",
    },
    ...EFFORT,
  ];
}

const MODES: readonly (PickOption & { owner?: boolean })[] = [
  { value: "default", label: "Ask first", hint: "Asks before a tool the setup does not allow" },
  { value: "acceptEdits", label: "Accept edits", hint: "Edits files without asking" },
  { value: "plan", label: "Plan", hint: "Reads and plans; changes nothing" },
  { value: "dontAsk", label: "Don't ask", hint: "Refuses what the setup does not allow" },
  {
    value: "bypassPermissions",
    label: "Bypass",
    hint: "Runs every tool without asking. Owner only",
    warn: true,
    owner: true,
  },
];

const PICKS = "wren.agent.picks";
interface Picks {
  effort: string;
  mode?: string;
  /** Unset: the CLI's own (on). */
  autoCompact?: boolean;
}

/** Effort and mode, kept on this device: the owner's mode starts on bypass, as asked 11-04. */
function usePicks(owner: boolean) {
  const [p, setP] = useState<Picks>(() => {
    try {
      return { effort: "", ...(JSON.parse(recall(PICKS) ?? "{}") as Partial<Picks>) };
    } catch {
      return { effort: "" };
    }
  });
  const set = (n: Partial<Picks>) =>
    setP((o) => {
      const v = { ...o, ...n };
      keep(PICKS, JSON.stringify(v));
      return v;
    });
  const modes = MODES.filter((m) => owner || !m.owner);
  const mode =
    modes.find((m) => m.value === p.mode)?.value ?? (owner ? "bypassPermissions" : "default");
  return { effort: p.effort, mode, modes, autoCompact: p.autoCompact, set };
}

/** The chat's name: a click edits it, Enter saves, Esc leaves it. A new chat has none to edit. */
export function ChatTitle({
  setup,
  chat,
  title,
  onRenamed,
  className,
}: {
  setup: string;
  chat: string | null;
  title: string;
  onRenamed: () => void;
  className?: string;
}) {
  const [typed, setTyped] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  // a saved name shows at once, before the list reads it back
  const [mine, setMine] = useState<{ chat: string; title: string } | null>(null);
  const shown = mine?.chat === chat ? mine.title : title;
  const text = cx("m-0 min-w-0 text-[15px] font-semibold text-(--ui-ink) wrap-anywhere", className);
  if (!chat) return <h1 className={text}>{title}</h1>;
  const save = async () => {
    const t = (typed ?? "").trim();
    if (!t || t === shown) return setTyped(null);
    setBusy(true);
    try {
      await relayRename(setup, chat, await pageToken(), t);
      setMine({ chat, title: t });
      setTyped(null);
      setError(null);
      onRenamed();
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    } finally {
      setBusy(false);
    }
  };
  if (typed !== null)
    return (
      <div className="grid min-w-0 flex-1 gap-1">
        {/* edit-ok: a chat name, saved on Enter and on blur */}
        <Input
          autoFocus
          aria-label="Chat name"
          value={typed}
          disabled={busy}
          maxLength={200}
          onChange={(e) => setTyped(e.target.value)}
          onBlur={() => void save()}
          onKeyDown={(e) => {
            if (e.key === "Enter" && !e.nativeEvent.isComposing) void save();
            if (e.key === "Escape") {
              e.stopPropagation();
              setTyped(null);
              setError(null);
            }
          }}
          className="h-8 text-[15px] font-semibold"
        />
        {error ? <span className="text-[12.5px] text-(--ui-bad)">{error}</span> : null}
      </div>
    );
  return (
    <h1 className={cx(text, "flex-1")}>
      <button
        type="button"
        title="Rename"
        onClick={() => setTyped(shown)}
        className="group/name -mx-1.5 inline-flex max-w-full items-center gap-1.5 rounded-(--ui-radius) px-1.5 py-0.5 text-left font-[inherit] text-[inherit] transition-colors duration-150 hover:bg-(--ui-fill) focus-visible:outline-2 focus-visible:outline-(--ui-focus)"
      >
        <span className="min-w-0 wrap-anywhere">{shown}</span>
        <Icon
          name="edit"
          size={13}
          className="flex-none text-(--ui-ink-3) opacity-0 transition-opacity duration-150 group-hover/name:opacity-100 group-focus-visible/name:opacity-100 max-sm:opacity-100"
        />
        <span className="sr-only">, rename</span>
      </button>
    </h1>
  );
}

export function AgentChat({
  setup,
  chat,
  model,
  onModel,
  owner,
  head,
  beside = false,
  askAbout = false,
  page,
  hand,
  onSession,
  onIdle,
  onRunning,
  className,
}: {
  setup: SetupInfo;
  chat: string | null;
  model: string;
  onModel: (m: string) => void;
  /** The Mac's owner (`ownerOf`): may pick bypass. */
  owner: boolean;
  /** The chat's head; `first` is the opening question, the title until the list has one; `seen` the page chip when `beside`. */
  head?: (first: string | undefined, seen?: React.ReactNode) => React.ReactNode;
  /** Beside a page (the panel): the page chip sits in the head. */
  beside?: boolean;
  /** Docked under pills (redesign D3): the box asks about the page, not the setup. */
  askAbout?: boolean;
  /** The page open beside the chat: a chip in the box, and a line in the turn. */
  page?: string | undefined;
  /** A turn a page hands this chat: sent once, as the person's; a `draft` is typed into the box only. */
  hand?: Hand | null;
  onSession: (id: string) => void;
  /** A turn ended: the chat's title and time change in the list. */
  onIdle?: () => void;
  onRunning?: (running: boolean) => void;
  className?: string;
}) {
  const picks = usePicks(owner);
  // a setup with its own mode keeps it: the relay refuses any other
  const mode = setup.mode ?? picks.mode;
  const a = useAgent({
    setup: setup.name,
    session: chat,
    model,
    effort: picks.effort || undefined,
    mode,
    autoCompact: picks.autoCompact,
    onSession,
    onCommand: (name, now) => {
      if (name === "model") {
        const m = now.model;
        const alias = setup.models.find((x) => m === x || m?.startsWith(`claude-${x}-`));
        if (alias && alias !== model) onModel(alias);
      } else picks.set({ effort: now.effort ?? "" });
    },
  });
  const was = useRef(a.running);
  const idle = useRef(onIdle);
  idle.current = onIdle;
  const busy = useRef(onRunning);
  busy.current = onRunning;
  useEffect(() => {
    if (was.current && !a.running) idle.current?.();
    was.current = a.running;
    busy.current?.(a.running);
  }, [a.running]);
  // a part left out stays out until another page opens
  const [off, setOff] = useState<ReadonlySet<string>>(() => new Set());
  // biome-ignore lint/correctness/useExhaustiveDependencies: a new page clears the picks
  useEffect(() => setOff(new Set()), [page]);
  const inView = useSeenParts();
  const parts = useMemo(() => inView.map((p) => ({ ...p, off: off.has(p.id) })), [inView, off]);
  const seen =
    parts
      .filter((p) => !p.off)
      .map((p) => `${p.label}: ${p.text}`)
      .join("\n\n") || undefined;
  const sendPage = page;
  const send = useRef(a.send);
  send.current = a.send;
  const toolsDone = useMemo(() => toolsDoneIn(a.messages), [a.messages]);
  const ch = useChatChanges({ chat, running: a.running, toolsDone, messages: a.messages });
  const [changesOpen, setChangesOpen] = useState(false);
  const asking = ch.asks.filter((x) => x.state === "asks");
  const [draft, setDraft] = useState<{ id: number; text: string } | null>(null);
  useEffect(() => {
    if (!hand || a.loading) return;
    if (hand.draft) {
      takeHand(hand.id);
      setDraft({ id: hand.id, text: hand.text });
      return;
    }
    if (a.running) return;
    takeHand(hand.id);
    send.current(hand.text, [], sendPage, seen);
  }, [hand, a.loading, a.running, sendPage, seen]);
  const shown = page?.replace(/ \([^)]*\)$/, "");
  const chip =
    shown && (beside || parts.length) ? (
      <PageSeen
        page={shown}
        parts={parts}
        head={beside}
        onToggle={(id) =>
          setOff((o) => {
            const n = new Set(o);
            if (!n.delete(id)) n.add(id);
            return n;
          })
        }
      />
    ) : null;
  const one = a.messages.find((m) => m.role === "user")?.parts[0];
  // a long opening turn: its first line names the chat
  const first = one?.type === "text" ? one.text.split("\n")[0] : undefined;
  if (a.loading)
    return (
      <>
        {head?.(undefined, beside ? chip : undefined)}
        <div className="mx-auto w-full max-w-[46rem] px-4 pt-6">
          <Loading shape="rows" lines={3} />
        </div>
      </>
    );
  const w = WELCOME[setup.name];
  return (
    <>
      {head?.(first, beside ? chip : undefined)}
      {changesOpen ? (
        <section
          aria-label="Changes in this chat"
          className="mx-auto grid min-h-0 w-full max-w-[46rem] flex-1 content-start gap-4 overflow-y-auto px-[clamp(12px,3vw,28px)] pt-4 pb-6 [animation:ui-fade_.15s_both]"
        >
          <div className="flex items-center gap-2">
            <Button size="sm" tone="quiet" icon="left" onClick={() => setChangesOpen(false)}>
              Back to the chat
            </Button>
          </div>
          <h2 className="m-0 text-[15px] font-semibold text-(--ui-ink)">Changes in this chat</h2>
          <AgentChanges turns={ch.turns} onUndo={ch.undo} />
        </section>
      ) : null}
      <AgentThread
        className={cx(
          className ?? "min-h-0 flex-1 [animation:ui-fade_.2s_both]",
          // hidden, not unmounted: the box keeps its words and queue
          changesOpen && "hidden",
        )}
        stale={a.stale}
        messages={a.messages}
        running={a.running}
        starting={a.starting}
        error={a.error}
        closed={a.closed}
        onSend={(text, files) => a.send(text, files, sendPage, seen)}
        queue
        draft={draft}
        files={{ accept: ACCEPT, ready: a.ready }}
        seen={beside ? null : chip}
        replyFoot={(id) => {
          const lines = ch.turns.filter((t) => t.reply === id).flatMap((t) => t.lines);
          return lines.length ? (
            <ChangesTally lines={lines} onOpen={() => setChangesOpen(true)} />
          ) : null;
        }}
        onStop={a.stop}
        onAnswer={a.answer}
        preview={linkPreview}
        views={VIEWS}
        readFile={async (path) => relayFile(setup.name, await pageToken(), path)}
        placeholder={
          askAbout && shown
            ? `Ask about ${shown.split(" › ").at(-1)}`
            : setup.name === "weaver"
              ? "Ask a research question"
              : `Ask ${setup.title}`
        }
        tools={
          <>
            <AgentPick
              label="Model"
              value={model}
              options={setup.models.map((m) => ({ value: m, label: modelName(m) }))}
              onChange={onModel}
            />
            <AgentPick
              label="Effort"
              value={picks.effort}
              options={effortOptions(a.baseEffort)}
              onChange={(effort) => picks.set({ effort })}
            />
            {setup.mode ? null : (
              <AgentPick
                label="Permissions"
                value={mode}
                options={picks.modes}
                onChange={(m) => picks.set({ mode: m })}
              />
            )}
          </>
        }
        welcome={w ?? { title: `Ask ${setup.title}` }}
        above={
          <>
            {asking.map((c) => (
              <div key={c.id} className="mb-2">
                <ConfirmCard
                  c={c}
                  onAnswer={async (yes, why) => {
                    await ch.decide(c.id, yes);
                    a.send(decidedTurn(c, yes, why), [], sendPage, seen);
                  }}
                />
              </div>
            ))}
            <AgentTasks tasks={a.tasks} onStop={a.stopTask} onOutput={a.taskOutput} />
          </>
        }
        commands={a.commands}
        note={
          // before the first turn: the picks, as the terminal shows them at start
          <AgentStatus
            info={{
              ...a.status,
              model: modelName(a.status.model ?? model),
              effort: a.status.effort ?? (picks.effort || a.baseEffort),
            }}
            onCompact={a.running || !a.status.context ? undefined : () => a.send("/compact")}
            onAutoCompact={(on) => picks.set({ autoCompact: on })}
          />
        }
      />
    </>
  );
}
