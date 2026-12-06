/**
 * A chat with a Claude agent (designs/2026-11-04-multi-user-runtime.md, Decision 4): assistant-ui's
 * store runtime holds the thread state (running, parts, approvals, scroll, copy), Streamdown draws
 * the reply's markdown, safe while it streams. This part knows no SDK: the page folds its frames
 * into `AgentMessage`s and answers the callbacks. Looks: design language 14 (stream, busy, error)
 * and 15 F3 (the message and the reply box); one reading column, the box at its foot.
 */
import {
  ActionBarPrimitive,
  type AppendMessage,
  AssistantRuntimeProvider,
  type Attachment,
  type AttachmentAdapter,
  AttachmentPrimitive,
  ComposerPrimitive,
  createMessageQueue,
  getExternalStoreMessages,
  MessagePrimitive,
  type ReasoningMessagePartComponent,
  type TextMessagePartComponent,
  type ThreadMessageLike,
  ThreadPrimitive,
  useAui,
  useAuiState,
  useExternalStoreRuntime,
  useSmooth,
} from "@assistant-ui/react";
import {
  type ComponentType,
  createContext,
  type ReactNode,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  useSyncExternalStore,
} from "react";
import TextareaAutosize, { type TextareaAutosizeProps } from "react-textarea-autosize";
import { Streamdown } from "streamdown";
import {
  Answer,
  answersOf,
  Choices,
  Compacted,
  FilePreviews,
  FileRead,
  LinkCard,
  type LinkPreview,
  linksIn,
  Preview,
  Say,
} from "./agent-cards.js";
import { type AgentCommand, SlashMenu } from "./agent-picks.js";
import { QueuedTurns } from "./agent-queued.js";
import { partsOf, spanOf, ToolPart, took, Working } from "./agent-steps.js";
import { Ring } from "./busy.js";
import { Tag } from "./controls.js";
import { Alert } from "./feedback.js";
import { cx } from "./format.js";
import { tipProps } from "./hint.js";
import { Icon, type IconName } from "./icons.js";
import { Img } from "./image.js";
import { MOTION } from "./motion.js";

/** A file in a turn. `src` (a data URL) draws an image. */
export interface AgentFile {
  name: string;
  kind: "image" | "pdf" | "video" | "audio" | "file";
  src?: string | undefined;
  size?: number | undefined;
}

/** One step of a reply: words, thinking, or a tool call with its result and the ask, if any. */
export type AgentPart =
  | { type: "text"; text: string }
  | { type: "file"; file: AgentFile }
  | { type: "thinking"; text: string }
  /** A product's own card, drawn by the `views` entry of that name. */
  | { type: "view"; id: string; name: string; data: unknown }
  /** The context compacted: live while it runs, then the tokens before and after. */
  | ({ type: "compact"; id: string } & CompactData)
  | {
      type: "tool";
      id: string;
      name: string;
      input: Record<string, unknown>;
      /** The input as it streams, before it parses. */
      inputText?: string | undefined;
      result?: string | undefined;
      failed?: boolean | undefined;
      /** The agent asks before it runs this: open until `allowed` is set. */
      ask?: { why?: string | undefined; allowed?: boolean | undefined } | undefined;
      /** AskUserQuestion: the picks, by question. */
      answers?: Record<string, string> | undefined;
      /** Epoch ms: the call began, its result landed. */
      startedAt?: number | undefined;
      completedAt?: number | undefined;
      /** What the call cost: a subagent's own count, or how much a skill grew the context. */
      tokens?: number | undefined;
      /** A subagent's tool calls. */
      uses?: number | undefined;
    };

/** One of AskUserQuestion's questions: 2-4 options; "Something else" is always offered. */
export interface AgentQuestion {
  question: string;
  header?: string | undefined;
  options: { label: string; description?: string | undefined }[];
  multiSelect?: boolean | undefined;
}

/** A compaction of the chat's context, as the CLI reports it. */
export interface CompactData {
  state: "live" | "done" | "failed";
  /** `/compact`, or the CLI's own as the context filled. */
  trigger?: "manual" | "auto" | undefined;
  /** Context tokens before and after. */
  before?: number | undefined;
  after?: number | undefined;
  error?: string | undefined;
}

/** The agent's choices as a card (AskUserQuestion): open, answered, or skipped. */
export interface ChoicesData {
  id: string;
  questions: AgentQuestion[];
  answers: Record<string, string> | null;
  open: boolean;
  skipped: boolean;
}

/** What a turn cost, from the CLI's result line. */
export interface AgentFoot {
  ms?: number | undefined;
  input?: number | undefined;
  output?: number | undefined;
  cacheRead?: number | undefined;
  cacheWrite?: number | undefined;
  /** API list price, USD; on the plan nothing is billed. */
  cost?: number | undefined;
  model?: string | undefined;
  /** Ran on the Claude plan (init `apiKeySource: none`), not an API key. */
  plan?: boolean | undefined;
}

export interface AgentMessage {
  id: string;
  role: "user" | "assistant";
  parts: AgentPart[];
  at?: string | undefined;
  /** live: still coming; stopped: Stop pressed; failed: the turn ended in an error. */
  state?: "live" | "done" | "stopped" | "failed" | undefined;
  foot?: AgentFoot | undefined;
  /** The page a turn was sent from. */
  page?: string | undefined;
}

/** A picked file, made ready by the page: `data` is the page's own (inline blocks, a stored path). */
export interface AgentSent {
  file: AgentFile;
  data: unknown;
}

/** Files in the box: the page turns each into what its turn carries, while its chip shows. */
export interface AgentFiles {
  accept: string;
  /** Throws a sentence the chip shows (too large, the upload failed). */
  ready: (file: File) => Promise<unknown>;
}

/** A product's cards by name (`research.run`): each draws one `view` part's data. */
export type AgentViews = Readonly<Record<string, ComponentType<{ data: unknown }>>>;

export interface AgentThreadProps {
  messages: readonly AgentMessage[];
  /** Words a page typed into the box (`handToChat` with `draft`): set once per id, not sent. */
  draft?: { id: number; text: string } | null | undefined;
  /** A turn is out: Stop shows, Send waits. */
  running: boolean;
  /** The session opens: words after one second. */
  starting?: boolean | undefined;
  /** One sentence, and Retry where trying again can help. */
  error?: { text: string; retry?: (() => void) | undefined } | null | undefined;
  /** Why nothing can be sent (no relay, no grant); the box reads only. */
  closed?: string | null | undefined;
  /** Another chat still shows while this one reads: dimmed, the box held. */
  stale?: boolean | undefined;
  onSend: (text: string, files: readonly AgentSent[]) => void;
  /** Files may be added: the clip button, drop and paste. */
  files?: AgentFiles | undefined;
  /** What the next turn carries of the page (`PageSeen`): in the box, over the words. */
  seen?: ReactNode;
  /** Send while a turn is out: the turn waits over the box and goes when the reply ends. */
  queue?: boolean | undefined;
  onStop: () => void;
  /** An ask answered; `answers` for AskUserQuestion, by question. */
  onAnswer: (toolId: string, allow: boolean, answers?: Record<string, string>) => void;
  /** Before the first turn: a heading, a line, and prompts that send on a click. */
  welcome?:
    | { title: string; text?: string | undefined; suggestions?: readonly string[] | undefined }
    | undefined;
  placeholder?: string | undefined;
  /** In the box's foot, left: the model pick. */
  tools?: ReactNode;
  /** Under the box: what it runs on. */
  note?: ReactNode;
  /** Over the box: the live background tasks (`AgentTasks`); `PeekDock` joins the box as its top. */
  above?: ReactNode;
  /** Under a reply, after its foot: what the turn changed (`ChangesTally`). */
  replyFoot?: ((replyId: string) => ReactNode) | undefined;
  /** `/` at the start of the box lists these. */
  commands?: readonly AgentCommand[] | undefined;
  /** A sent link's preview (the portal's `/api/unfurl`); none = bare link cards. */
  preview?: ((href: string) => Promise<LinkPreview>) | undefined;
  /** An image or video the chat names by path, read from the agent's machine; none = no previews. */
  readFile?: ((path: string) => Promise<Blob>) | undefined;
  /** The cards a `view` part may name; an unknown name draws nothing. */
  views?: AgentViews | undefined;
  className?: string | undefined;
}

/** `AgentMessage` → assistant-ui's message: approvals ride the tool part, the foot rides metadata. */
export function threadMessage(m: AgentMessage): ThreadMessageLike {
  const files = m.parts.flatMap((p) => (p.type === "file" ? [p.file] : []));
  // a user turn's cards ride metadata: drawn under the bubble, not inside it
  const said = m.parts.flatMap((p) => (p.type === "view" ? [p] : []));
  return {
    id: m.id,
    role: m.role,
    ...(m.at ? { createdAt: new Date(m.at) } : {}),
    ...(files.length
      ? {
          attachments: files.map((f, i) => ({
            id: `${m.id}-f${i}`,
            type: f.kind,
            name: f.name,
            status: { type: "complete" as const },
            content: f.src ? [{ type: "image" as const, image: f.src }] : [],
          })),
        }
      : {}),
    ...(m.role === "user" && (m.page || said.length)
      ? { metadata: { custom: { ...(m.page ? { page: m.page } : {}), views: said } } }
      : {}),
    content: m.parts.flatMap((p) =>
      p.type === "file" || (p.type === "view" && m.role === "user")
        ? []
        : p.type === "view"
          ? { type: "data" as const, name: p.name, id: p.id, data: p.data }
          : p.type === "compact"
            ? { type: "data" as const, name: "compact", id: p.id, data: p }
            : p.type === "tool" && p.name === ASK_TOOL
              ? { type: "data" as const, name: "choices", id: p.id, data: choicesOf(p) }
              : p.type === "text"
                ? { type: "text" as const, text: p.text }
                : p.type === "thinking"
                  ? { type: "reasoning" as const, text: p.text }
                  : {
                      type: "tool-call" as const,
                      toolCallId: p.id,
                      toolName: p.name,
                      args: p.input as never,
                      argsText: p.inputText ?? JSON.stringify(p.input),
                      ...(p.startedAt
                        ? {
                            timing: {
                              startedAt: p.startedAt,
                              ...(p.completedAt ? { completedAt: p.completedAt } : {}),
                            },
                          }
                        : {}),
                      ...(p.result !== undefined ? { result: p.result, isError: !!p.failed } : {}),
                      ...(p.tokens || p.uses
                        ? { artifact: { tokens: p.tokens, uses: p.uses } }
                        : {}),
                      ...(p.ask
                        ? {
                            approval: {
                              id: p.id,
                              ...(p.ask.why ? { prompt: p.ask.why } : {}),
                              ...(p.ask.allowed !== undefined ? { approved: p.ask.allowed } : {}),
                            },
                          }
                        : {}),
                    },
    ),
    ...(m.role === "assistant"
      ? {
          status:
            m.state === "live"
              ? { type: "running" as const }
              : m.state === "stopped"
                ? { type: "incomplete" as const, reason: "cancelled" as const }
                : m.state === "failed"
                  ? { type: "incomplete" as const, reason: "error" as const }
                  : { type: "complete" as const, reason: "stop" as const },
          metadata: { custom: { foot: m.foot ?? null, state: m.state ?? "done" } },
        }
      : {}),
  };
}

const ASK_TOOL = "AskUserQuestion";

export function choicesOf(p: Extract<AgentPart, { type: "tool" }>): ChoicesData {
  const qs = Array.isArray(p.input.questions) ? (p.input.questions as AgentQuestion[]) : [];
  const answers = p.answers ?? answersOf(p.result);
  return {
    id: p.id,
    questions: qs.filter((q) => q && typeof q.question === "string" && Array.isArray(q.options)),
    answers,
    open: !answers && !p.failed && !!p.ask && p.ask.allowed === undefined,
    skipped: !answers && (p.ask?.allowed === false || !!p.failed),
  };
}

const textOf = (m: AppendMessage) =>
  m.content.map((c) => (c.type === "text" ? c.text : "")).join("");

/** A file's kind from its type, else its name. */
export function fileKind(type: string, name: string): AgentFile["kind"] {
  const t = type || "";
  if (t.startsWith("image/")) return "image";
  if (t === "application/pdf" || /\.pdf$/i.test(name)) return "pdf";
  if (t.startsWith("video/") || /\.(mp4|mov|webm|mkv|m4v)$/i.test(name)) return "video";
  if (t.startsWith("audio/") || /\.(mp3|m4a|wav|ogg|flac)$/i.test(name)) return "audio";
  return "file";
}

/** A small JPEG of a picked image for its chip and turn; none when the browser can't draw it. */
async function thumb(file: File, edge = 160): Promise<string | undefined> {
  try {
    const bmp = await createImageBitmap(file);
    const k = Math.min(1, edge / Math.max(bmp.width, bmp.height));
    const c = document.createElement("canvas");
    c.width = Math.max(1, Math.round(bmp.width * k));
    c.height = Math.max(1, Math.round(bmp.height * k));
    c.getContext("2d")?.drawImage(bmp, 0, 0, c.width, c.height);
    bmp.close();
    return c.toDataURL("image/jpeg", 0.82);
  } catch {
    return undefined;
  }
}

/** A video's frame at 10% (at most 1 s) as a small JPEG; none when the browser can't play it in 5 s. */
async function frame(file: File, edge = 160): Promise<string | undefined> {
  const url = URL.createObjectURL(file);
  const v = document.createElement("video");
  v.muted = true;
  v.preload = "metadata";
  const on = (ev: "loadedmetadata" | "seeked") =>
    new Promise<void>((ok, no) => {
      v.addEventListener(ev, () => ok(), { once: true });
      v.addEventListener("error", () => no(new Error("video")), { once: true });
    });
  const draw = async () => {
    const meta = on("loadedmetadata");
    v.src = url;
    await meta;
    const seek = on("seeked");
    v.currentTime = Math.min(1, (v.duration || 0) / 10);
    await seek;
    const k = Math.min(1, edge / Math.max(v.videoWidth, v.videoHeight));
    const c = document.createElement("canvas");
    c.width = Math.max(1, Math.round(v.videoWidth * k));
    c.height = Math.max(1, Math.round(v.videoHeight * k));
    c.getContext("2d")?.drawImage(v, 0, 0, c.width, c.height);
    return c.toDataURL("image/jpeg", 0.82);
  };
  try {
    return await Promise.race([
      draw(),
      new Promise<undefined>((ok) => setTimeout(() => ok(undefined), 5000)),
    ]);
  } catch {
    return undefined;
  } finally {
    v.removeAttribute("src");
    v.load();
    URL.revokeObjectURL(url);
  }
}

let picked = 0;

/** assistant-ui's attachment adapter over the page's `ready`: the chip runs while it works. */
function useFiles(files: AgentFiles | undefined) {
  const ready = useRef(files?.ready);
  ready.current = files?.ready;
  const sent = useRef(new Map<string, AgentSent>());
  const accept = files?.accept;
  const adapter = useMemo<AttachmentAdapter | undefined>(
    () =>
      accept === undefined
        ? undefined
        : {
            accept,
            async *add({ file }) {
              const kind = fileKind(file.type, file.name);
              const base = {
                id: `file-${(picked++).toString(36)}`,
                type: kind,
                name: file.name,
                contentType: file.type,
                file,
              };
              yield { ...base, status: { type: "running", reason: "uploading", progress: 0 } };
              try {
                const [data, src] = await Promise.all([
                  (ready.current ?? (async () => null))(file),
                  kind === "image" ? thumb(file) : kind === "video" ? frame(file) : undefined,
                ]);
                sent.current.set(base.id, {
                  file: { name: file.name, kind, size: file.size, ...(src ? { src } : {}) },
                  data,
                });
                yield {
                  ...base,
                  ...(src ? { content: [{ type: "image" as const, image: src }] } : {}),
                  status: { type: "requires-action", reason: "composer-send" },
                };
              } catch (e) {
                yield {
                  ...base,
                  status: {
                    type: "incomplete",
                    reason: "error",
                    message: e instanceof Error ? e.message : String(e),
                  },
                };
              }
            },
            async remove(a) {
              sent.current.delete(a.id);
            },
            async send(a) {
              if (!sent.current.has(a.id)) throw new Error(`${a.name} isn't ready`);
              return { ...a, status: { type: "complete" }, content: a.content ?? [] };
            },
          },
    [accept],
  );
  /** The turn's files, in the order they were added; each leaves the map once sent. */
  const take = (m: AppendMessage): AgentSent[] =>
    (m.attachments ?? []).flatMap((a) => {
      const f = sent.current.get(a.id);
      sent.current.delete(a.id);
      return f ? [f] : [];
    });
  return { adapter, take };
}

/** The reading column: replies, the box and the welcome share it. */

// gutter by the thread's own width (@container/thread): a 440 panel gets 11 px, a page up to 28
const COLUMN = "mx-auto w-full max-w-[46rem] px-[clamp(8px,2.5cqi,28px)]";

/**
 * assistant-ui's queue on the host's run: a send while a turn is out waits, the next goes on the
 * falling edge. A send that starts no turn (an error, a refusal) frees the queue too.
 */
function useSendQueue(
  on: boolean,
  running: boolean,
  failed: boolean,
  send: (m: AppendMessage) => void,
) {
  const sendRef = useRef(send);
  sendRef.current = send;
  const waiting = useRef(false); // sent; its turn not yet out
  const [q] = useState(() =>
    createMessageQueue({
      run: (m) => {
        q.notifyBusy();
        waiting.current = true;
        sendRef.current(m);
      },
    }),
  );
  const was = useRef(false);
  useEffect(() => {
    if (running && !was.current) {
      if (waiting.current) waiting.current = false;
      else q.notifyBusy(); // a turn the page started: hold sends
    }
    if (!running && was.current) q.notifyIdle();
    was.current = running;
  }, [running, q]);
  useEffect(() => {
    if (failed && waiting.current && !running) {
      waiting.current = false;
      q.notifyIdle();
    }
  }, [failed, running, q]);
  const items = useSyncExternalStore(
    q.subscribe,
    () => q.adapter.items,
    () => q.adapter.items,
  );
  const steer = useSyncExternalStore(
    q.subscribe,
    () => q.adapter.steerItems,
    () => q.adapter.steerItems,
  );
  const waits = useMemo(
    () =>
      [...steer, ...items].map((i) => ({
        id: i.id,
        text: i.parts.flatMap((x) => (x.type === "text" ? [x.text] : [])).join("\n"),
        files: i.parts.some((x) => x.type === "file"),
      })),
    [steer, items],
  );
  return on ? { adapter: q.adapter, waits } : null;
}

/** A queued turn's words changed: the same user message, new text. */
function retyped(text: string): AppendMessage {
  return {
    role: "user",
    content: [{ type: "text", text }],
    attachments: [],
    metadata: { custom: {} },
    createdAt: new Date(),
    parentId: null,
    sourceId: null,
    runConfig: undefined,
  } as AppendMessage;
}

export function AgentThread(p: AgentThreadProps) {
  const files = useFiles(p.files);
  const send = (m: AppendMessage) => {
    const text = textOf(m).trim();
    const sent = files.take(m);
    if (text || sent.length) p.onSend(text, sent);
  };
  const queue = useSendQueue(!!p.queue, p.running, !!p.error, send);
  const runtime = useExternalStoreRuntime<AgentMessage>({
    messages: p.messages,
    convertMessage: threadMessage,
    isRunning: p.running,
    isDisabled: !!p.closed || !!p.stale,
    onNew: async (m) => send(m),
    ...(queue ? { queue: queue.adapter } : {}),
    onCancel: async () => p.onStop(),
    onRespondToToolApproval: ({ approvalId, approved }) => p.onAnswer(approvalId, approved),
    ...(files.adapter ? { adapters: { attachments: files.adapter } } : {}),
  });
  return (
    <AssistantRuntimeProvider runtime={runtime}>
      <InThread.Provider value>
        <Answer.Provider value={p.onAnswer}>
          <Views.Provider value={p.views ?? NO_VIEWS}>
            <Say.Provider value={(text) => p.onSend(text, [])}>
              <Preview.Provider value={p.preview}>
                <FileRead.Provider value={p.readFile}>
                  <ReplyFoot.Provider value={p.replyFoot}>
                    <ThreadPrimitive.Root
                      data-agent-thread=""
                      className={cx("@container/thread flex h-full min-h-0 flex-col", p.className)}
                    >
                      <ThreadPrimitive.Viewport
                        aria-busy={p.stale || undefined}
                        className="relative flex min-h-0 flex-1 flex-col overflow-y-auto [scrollbar-gutter:stable]"
                      >
                        <div
                          className={cx(
                            COLUMN,
                            "grid gap-6 pt-5 pb-5 transition-opacity duration-(--ui-motion-state)",
                            p.stale && "opacity-50",
                          )}
                        >
                          <ThreadPrimitive.Messages>
                            {({ message }) =>
                              message.role === "user" ? <UserTurn /> : <ReplyTurn />
                            }
                          </ThreadPrimitive.Messages>
                          {p.starting ? <Starting /> : null}
                          {p.error ? (
                            <Alert onRetry={p.error.retry} className="ui-rise mb-0">
                              {p.error.text}
                            </Alert>
                          ) : null}
                        </div>
                        <ThreadPrimitive.Empty>
                          {/* closed: no prompts to send; the box says why */}
                          {p.welcome && !p.closed ? <Welcome {...p.welcome} /> : null}
                        </ThreadPrimitive.Empty>
                        <ThreadPrimitive.ViewportFooter className="sticky bottom-0 mt-auto bg-[linear-gradient(transparent,var(--ui-paper)_28px)] pt-7 pb-1">
                          <div className={cx(COLUMN, "relative")}>
                            <ThreadPrimitive.ScrollToBottom
                              className="absolute -top-11 left-1/2 grid size-8 -translate-x-1/2 place-items-center rounded-full bg-(--ui-paper) text-(--ui-ink-2) shadow-[inset_0_0_0_1px_var(--ui-hair),var(--ui-raise)] transition-opacity duration-(--ui-motion-state) hover:text-(--ui-ink) disabled:pointer-events-none disabled:opacity-0"
                              aria-label="Scroll to the newest"
                            >
                              <Icon name="down" size={15} />
                            </ThreadPrimitive.ScrollToBottom>
                            {queue?.waits.length ? (
                              <div className="mb-2">
                                <QueuedTurns
                                  turns={queue.waits}
                                  onEdit={(id, text) => queue.adapter.edit(id, retyped(text))}
                                  onRemove={(id) => queue.adapter.remove(id)}
                                />
                              </div>
                            ) : null}
                            {/* `above` (the peeks dock) sits on the box's top edge: one box (AG-10) */}
                            {/* one paper surface on the raise; focus firms the ring, never ink */}
                            <div className="ui-stack grid rounded-[14px] bg-(--ui-paper) shadow-(--ui-raise) transition-shadow duration-(--ui-motion-state) focus-within:shadow-(--ui-raise-focus)">
                              {p.above}
                              <Composer
                                closed={p.closed}
                                placeholder={p.placeholder}
                                tools={p.tools}
                                files={!!p.files && !p.closed}
                                seen={p.seen}
                                queue={!!queue}
                                commands={p.commands}
                                draft={p.draft}
                              />
                            </div>
                            {p.note ? (
                              <p className="mx-0 mt-2 mb-0 text-center text-[12px] text-(--ui-ink-3)">
                                {p.note}
                              </p>
                            ) : null}
                          </div>
                        </ThreadPrimitive.ViewportFooter>
                      </ThreadPrimitive.Viewport>
                    </ThreadPrimitive.Root>
                  </ReplyFoot.Provider>
                </FileRead.Provider>
              </Preview.Provider>
            </Say.Provider>
          </Views.Provider>
        </Answer.Provider>
      </InThread.Provider>
    </AssistantRuntimeProvider>
  );
}

/** Before the first turn: centred over the box, the prompts as quiet cards. */
function Welcome({
  title,
  text,
  suggestions,
}: {
  title: string;
  text?: string | undefined;
  suggestions?: readonly string[] | undefined;
}) {
  return (
    <div className={cx(COLUMN, "grid flex-1 content-center gap-5 py-10 ui-enter")}>
      <div className="grid gap-1.5">
        <h2 className="m-0 text-[22px]/tight font-semibold tracking-[-0.01em] text-(--ui-ink)">
          {title}
        </h2>
        {text ? <p className="m-0 max-w-prose text-[14px] text-(--ui-ink)">{text}</p> : null}
      </div>
      {suggestions?.length ? (
        <div className="grid gap-2 sm:grid-cols-2">
          {suggestions.map((s) => (
            <ThreadPrimitive.Suggestion
              key={s}
              prompt={s}
              send
              className="rounded-(--ui-radius-panel) bg-(--ui-paper) px-3.5 py-3 text-left text-[13.5px] text-(--ui-ink) shadow-[inset_0_0_0_1px_var(--ui-hair)] transition-[color,box-shadow] duration-(--ui-motion-state) hover:text-(--ui-ink) hover:shadow-[inset_0_0_0_1px_var(--ui-ink-3)]"
            >
              {s}
            </ThreadPrimitive.Suggestion>
          ))}
        </div>
      ) : null}
    </div>
  );
}

type UserView = Extract<AgentPart, { type: "view" }>;

/** Artifact 15 F3 `.msg`, mirrored to the right: the person's own turn. */
function UserTurn() {
  const words = useAuiState((s) => s.message.content.some((c) => c.type === "text" && !!c.text));
  const page = useAuiState(
    (s) => (s.message.metadata.custom as { page?: string } | undefined)?.page,
  );
  const said = useAuiState((s) =>
    s.message.content.map((c) => (c.type === "text" ? c.text : "")).join("\n"),
  );
  const urls = useMemo(() => linksIn(said), [said]);
  const cards = useAuiState(
    (s) => (s.message.metadata.custom as { views?: UserView[] } | undefined)?.views,
  );
  const views = useContext(Views);
  return (
    <MessagePrimitive.Root className="ui-rise grid min-w-0 justify-items-end gap-1.5">
      <div className="flex max-w-[85%] flex-wrap justify-end gap-1.5 empty:hidden">
        <MessagePrimitive.Attachments>{() => <FileChip />}</MessagePrimitive.Attachments>
      </div>
      {words ? (
        <div className="max-w-[85%] whitespace-pre-wrap wrap-anywhere rounded-[14px] bg-(--ui-fill) px-3 py-2 text-[14.5px]/[1.5] text-(--ui-ink)">
          <MessagePrimitive.Parts />
        </div>
      ) : null}
      {cards?.map((c) => {
        const View = views[c.name];
        return View ? (
          <div key={c.id} className="max-w-[85%]">
            <View data={c.data} />
          </div>
        ) : null;
      })}
      {urls.map((u) => (
        <LinkCard key={u.href} url={u} />
      ))}
      <FilePreviews text={said} end />
      {page ? (
        <span className="inline-flex max-w-[85%] items-center gap-1 text-[12px] text-(--ui-ink-3)">
          <Icon name="page" size={12} className="flex-none" />
          <span className="wrap-anywhere">{page}</span>
        </span>
      ) : null}
    </MessagePrimitive.Root>
  );
}

const FILE_ICON: Record<AgentFile["kind"], IconName> = {
  image: "image",
  pdf: "doc",
  video: "video",
  audio: "mic",
  file: "doc",
};

const bytes = (n: number) =>
  n < 1024 * 1024
    ? `${Math.max(1, Math.round(n / 1024))} KB`
    : `${(n / 1024 / 1024).toFixed(1)} MB`;

/** One file, in the box or in a sent turn: the picture for an image, else its icon and name. */
function FileChip({ remove }: { remove?: boolean }) {
  const a = useAuiState((s) => s.attachment) as Attachment;
  const kind = (FILE_ICON[a.type as AgentFile["kind"]] ? a.type : "file") as AgentFile["kind"];
  const src = a.content?.find((c) => c.type === "image")?.image;
  const busy = a.status.type === "running";
  const failed =
    a.status.type === "incomplete" ? (a.status.message ?? "Couldn't add this file") : null;
  const size = a.file?.size;
  return (
    <AttachmentPrimitive.Root
      {...(failed ? tipProps(failed) : src ? tipProps(a.name) : {})}
      className={cx(
        "group/file relative flex max-w-60 items-center gap-2 rounded-[10px] bg-(--ui-paper) text-[12.5px] shadow-[inset_0_0_0_1px_var(--ui-hair)]",
        src ? "size-11 overflow-hidden p-0" : "min-h-11 py-1.5 pr-3 pl-1.5",
        failed && "shadow-[inset_0_0_0_1px_var(--ui-bad)]",
      )}
    >
      {src ? (
        <>
          <Img src={src} alt={a.name} className="size-full object-cover" />
          {kind === "video" ? (
            <span className="absolute inset-0 grid place-items-center bg-black/20 text-white">
              <Icon name="play" size={14} />
            </span>
          ) : null}
        </>
      ) : (
        <>
          <span
            className={cx(
              "grid size-8 flex-none place-items-center rounded-[7px] bg-(--ui-fill)",
              failed ? "text-(--ui-bad)" : "text-(--ui-ink-2)",
            )}
          >
            {busy ? <Ring /> : <Icon name={FILE_ICON[kind]} size={15} />}
          </span>
          <span className="grid min-w-0 leading-tight">
            <span className="text-(--ui-ink) wrap-anywhere">
              <AttachmentPrimitive.Name />
            </span>
            <span className={cx(failed ? "text-(--ui-bad)" : "text-(--ui-ink-3)")}>
              {failed ?? (busy ? "Adding" : size ? bytes(size) : kind === "pdf" ? "PDF" : kind)}
            </span>
          </span>
        </>
      )}
      {src && busy ? (
        <span className="absolute inset-0 grid place-items-center bg-(--ui-paper)/60">
          <Ring />
        </span>
      ) : null}
      {remove ? (
        <AttachmentPrimitive.Remove
          aria-label={`Remove ${a.name}`}
          className="absolute -top-1.5 -right-1.5 grid size-5 place-items-center rounded-full bg-(--ui-ink) text-(--ui-canvas) opacity-0 shadow-(--ui-raise) transition-opacity duration-(--ui-motion-state) group-hover/file:opacity-100 focus-visible:opacity-100 [@media(hover:none)]:opacity-100"
        >
          <Icon name="close" size={11} />
        </AttachmentPrimitive.Remove>
      ) : null}
    </AttachmentPrimitive.Root>
  );
}

const NO_VIEWS: AgentViews = {};
const Views = createContext<AgentViews>(NO_VIEWS);

const ReplyFoot = createContext<AgentThreadProps["replyFoot"]>(undefined);

/** A view inside a reply that still runs: true. Out of a thread (a story): false. */
export const LiveTurn = createContext(false);

/** True inside `AgentThread`: `useLastMessage` reads its store. */
export const InThread = createContext(false);

/**
 * The thread's last message as the host gave it, read from the thread's store: a part above the
 * box changes in the same commit as the log (a shared `layoutId` needs both ends in one commit).
 */
export function useLastMessage(): AgentMessage | undefined {
  return useAuiState((s) => {
    const m = s.thread.messages.at(-1);
    return m ? getExternalStoreMessages<AgentMessage>(m).at(-1) : undefined;
  });
}

function ReplyTurn() {
  const views = useContext(Views);
  const foot = useContext(ReplyFoot);
  const id = useAuiState((s) => s.message.id);
  const live = useAuiState((s) => s.message.status?.type === "running");
  return (
    <MessagePrimitive.Root className="ui-rise group/reply grid min-w-0 gap-2">
      <LiveTurn.Provider value={live}>
        <MessagePrimitive.Parts
          components={{
            Text: Reply,
            Reasoning: Thinking,
            tools: { Fallback: ToolPart },
            data: { by_name: { choices: Choices, compact: Compacted, ...views } },
          }}
        />
      </LiveTurn.Provider>
      <Working />
      <Ended />
      <Foot />
      {foot?.(id)}
    </MessagePrimitive.Root>
  );
}

/** words fade in as they land; useSmooth evens the network's bursts into a steady rate */
const words = () => ({ animation: "fadeIn", duration: MOTION.enter.ms, sep: "word" }) as const;

/** Artifact 14 "Stream": words as they come, a lavender caret while live. */
const Reply: TextMessagePartComponent = (part) => {
  const { text, status } = useSmooth(part, true);
  const live = status.type === "running";
  return (
    <>
      <div
        data-live={live ? "" : undefined}
        className="ui-agent-text min-w-0 text-[14.5px]/[1.55] text-(--ui-ink) [overflow-wrap:anywhere]"
      >
        <Streamdown
          mode={live ? "streaming" : "static"}
          isAnimating={live}
          animated={live ? words() : false}
          controls={{ code: true, table: false, mermaid: false }}
        >
          {text}
        </Streamdown>
      </div>
      {live ? null : <FilePreviews text={text} />}
    </>
  );
};

/** Thinking folds away; a signed-only block (no words) shows only while it runs. */
const Thinking: ReasoningMessagePartComponent = ({ text, status }) => {
  if (!text.trim())
    return status.type === "running" ? (
      <span>
        <Tag tone="accent" busy>
          Thinking
        </Tag>
      </span>
    ) : null;
  return (
    <details className="group text-[13px] text-(--ui-ink-3)">
      <summary className="inline-flex cursor-pointer list-none items-center gap-1 font-semibold hover:text-(--ui-ink-2) [&::-webkit-details-marker]:hidden">
        {status.type === "running" ? "Thinking" : "Thought"}
        <Icon name="down" size={12} className="transition-transform group-open:rotate-180" />
      </summary>
      <p className="mt-1.5 mb-0 whitespace-pre-wrap rounded-[10px] bg-(--ui-fill) px-3 py-2 text-[13.5px] text-(--ui-ink-2)">
        {text}
      </p>
    </details>
  );
};

const MODEL_NAME: Record<string, string> = {
  haiku: "Haiku",
  sonnet: "Sonnet",
  opus: "Opus",
  fable: "Fable",
};
/** A model's short name from its alias or id: "opus", "claude-opus-5-5" → "Opus". */
export const modelName = (m: string) =>
  MODEL_NAME[m] ?? MODEL_NAME[/claude-(\w+)/.exec(m)?.[1] ?? ""] ?? m;

const count = (n: number) =>
  n >= 10_000 ? `${Math.round(n / 1000)}k` : n >= 1000 ? `${(n / 1000).toFixed(1)}k` : String(n);
const usd = (n: number) => (n < 0.01 ? `$${n.toFixed(3)}` : `$${n.toFixed(2)}`);

/** Every token the turn moved: input, cache and output. */
const totalOf = (f: AgentFoot) =>
  (f.input ?? 0) + (f.output ?? 0) + (f.cacheRead ?? 0) + (f.cacheWrite ?? 0);

/** The turn's foot: model, time, tokens; the price only where a key pays it. */
export function footLine(foot: AgentFoot | null, state: string, time = true): string | null {
  const total = foot ? totalOf(foot) : 0;
  const bits = [
    state === "stopped" ? "Stopped" : state === "failed" ? "Failed" : null,
    foot?.model ? modelName(foot.model) : null,
    time && foot?.ms ? `${(foot.ms / 1000).toFixed(1)} s` : null,
    total ? `${count(total)} tokens` : null,
    foot?.cost && foot.plan === false ? usd(foot.cost) : null,
  ].filter(Boolean);
  return bits.length ? bits.join(" · ") : null;
}

/** The foot's detail, on hover: where the tokens went, and who pays. */
function footDetail(foot: AgentFoot | null): string | null {
  if (!foot || !totalOf(foot)) return null;
  const parts = [
    `${count(foot.input ?? 0)} in`,
    `${count(foot.output ?? 0)} out`,
    `${count(foot.cacheRead ?? 0)} cache read`,
    `${count(foot.cacheWrite ?? 0)} cache write`,
  ].join(", ");
  const pay =
    foot.plan === false
      ? foot.cost
        ? `Billed ${usd(foot.cost)} to the API key.`
        : "Billed to the API key."
      : foot.plan
        ? `On your Claude plan${foot.cost ? `: ${usd(foot.cost)} at API prices, not billed` : ""}.`
        : "";
  return `${parts}. ${pay}`.trim();
}

const ICON_BUTTON =
  "grid size-7 place-items-center rounded-(--ui-radius) text-(--ui-ink-3) transition-colors duration-(--ui-motion-state) hover:bg-(--ui-fill) hover:text-(--ui-ink)";

/** A turn that ran steps ends on one line: done, stopped or failed, and its time. */
function Ended() {
  const custom = useAuiState((s) => s.message.metadata.custom) as
    | { foot: AgentFoot | null; state: string }
    | undefined;
  const live = useAuiState((s) => s.message.status?.type === "running");
  const parts = useAuiState(partsOf);
  const from = useAuiState((s) => s.message.createdAt?.getTime() ?? 0);
  if (live || !custom || !parts.some((x) => x.type === "tool-call")) return null;
  const ms = custom.foot?.ms || spanOf(parts, from);
  // done is quiet, as in chat UIs: a gray line, no mark; stopped and failed keep theirs
  if (custom.state !== "stopped" && custom.state !== "failed")
    return (
      <div className="flex min-h-7 items-center text-[13px] text-(--ui-ink-3) ui-enter">
        {ms ? `Worked for ${took(ms)}` : "Done"}
      </div>
    );
  const [icon, tone, word] =
    custom.state === "stopped"
      ? (["stop", "text-(--ui-ink-3)", "Stopped"] as const)
      : (["xCircle", "text-(--ui-bad)", "Failed"] as const);
  return (
    <div className="flex min-h-7 items-center gap-2.5 text-[13.5px] text-(--ui-ink) ui-enter">
      <Icon name={icon} size={15} className={cx("flex-none", tone)} />
      <span className="font-medium">{word}</span>
      {ms ? <span className="text-[12px] text-(--ui-ink-3) tabular-nums">{took(ms)}</span> : null}
    </div>
  );
}

/** Copy, then the usage line; on older replies both wait for the pointer. */
function Foot() {
  const custom = useAuiState((s) => s.message.metadata.custom) as
    | { foot: AgentFoot | null; state: string }
    | undefined;
  const live = useAuiState((s) => s.message.status?.type === "running");
  const steps = useAuiState((s) => s.message.parts.some((x) => x.type === "tool-call"));
  if (live || !custom) return null;
  const line = footLine(custom.foot, custom.state, !steps);
  const detail = footDetail(custom.foot);
  return (
    <ActionBarPrimitive.Root
      hideWhenRunning
      autohide="not-last"
      className="-ml-1.5 flex min-h-7 items-center gap-1 text-[12.5px] text-(--ui-ink-3) transition-opacity duration-(--ui-motion-state) data-floating:opacity-0 data-floating:group-hover/reply:opacity-100 ui-enter"
    >
      <ActionBarPrimitive.Copy className={cx(ICON_BUTTON, "group/copy")} aria-label="Copy">
        <Icon name="copy" size={14} className="group-data-copied/copy:hidden" />
        <Icon
          name="check"
          size={14}
          className="hidden text-(--ui-good) group-data-copied/copy:block"
        />
      </ActionBarPrimitive.Copy>
      {line ? (
        <span
          className="cursor-default px-1 tabular-nums"
          tabIndex={detail ? 0 : undefined}
          {...tipProps(detail, { side: "bottom" })}
        >
          {line}
        </span>
      ) : null}
    </ActionBarPrimitive.Root>
  );
}

/** Artifact 14: nothing under a second, then the ring and words. */
function Starting() {
  return (
    <div
      role="status"
      className="flex items-center gap-2 text-[13.5px] text-(--ui-ink-2) ui-enter [animation-delay:1s]"
    >
      <Ring />
      Starting Claude agent
    </div>
  );
}

/** One box: the words, then the model pick left and Send (Stop while a turn is out) right. */
/** The `/` menu's input: assistant-ui sets aria-expanded, which a textarea may not carry (axe aria-allowed-attr). */
function MessageInput({ "aria-expanded": _, ...p }: TextareaAutosizeProps) {
  return <TextareaAutosize {...p} />;
}

function Composer({
  closed,
  placeholder,
  tools,
  files,
  seen,
  queue,
  commands,
  draft,
}: {
  draft?: AgentThreadProps["draft"];
  closed?: string | null | undefined;
  placeholder?: string | undefined;
  tools?: ReactNode;
  files: boolean;
  seen?: ReactNode;
  queue: boolean;
  commands?: readonly AgentCommand[] | undefined;
}) {
  const running = useAuiState((s) => s.thread.isRunning);
  const aui = useAui();
  const root = useRef<HTMLFormElement>(null);
  // biome-ignore lint/correctness/useExhaustiveDependencies: once per hand-off id
  useEffect(() => {
    if (!draft) return;
    aui.composer().setText(draft.text);
    root.current?.querySelector("textarea")?.focus();
  }, [draft?.id]);
  const box = (
    <ComposerPrimitive.Root
      ref={root}
      // was v116 `.cmp3`'s grey field (WA-1609, "cleaner"): the stack round it is the surface
      className="relative grid rounded-[14px] transition-shadow duration-(--ui-motion-state) in-data-dragging:shadow-[inset_0_0_0_2px_var(--ui-active)]"
    >
      <ComposerPrimitive.TriggerPopoverRoot>
        {commands?.length ? <SlashMenu commands={commands} /> : null}
        {seen || files ? (
          <div className="flex flex-wrap items-center gap-1.5 px-2 pt-2 empty:hidden">
            {seen}
            {files ? (
              <ComposerPrimitive.Attachments>
                {() => <FileChip remove />}
              </ComposerPrimitive.Attachments>
            ) : null}
          </div>
        ) : null}
        <ComposerPrimitive.Input
          asChild
          disabled={!!closed}
          placeholder={closed ?? placeholder ?? "Ask the agent"}
          aria-label="Message"
          className="w-full resize-none border-0 bg-transparent px-3.5 pt-3 pb-1 text-[14.5px]/[1.5] text-(--ui-ink) outline-none placeholder:text-(--ui-ink-3) disabled:cursor-not-allowed disabled:placeholder:text-(--ui-ink-2)"
        >
          <MessageInput rows={1} maxRows={12} />
        </ComposerPrimitive.Input>
        <div className="flex min-h-10 items-center gap-1 px-2 pb-2">
          {files ? (
            <ComposerPrimitive.AddAttachment
              multiple
              aria-label="Add files"
              {...tipProps("Add files: or drop or paste them")}
              className="grid size-8 flex-none place-items-center rounded-full text-(--ui-ink-2) transition-colors duration-(--ui-motion-state) hover:bg-(--ui-hover) hover:text-(--ui-ink) disabled:opacity-50"
            >
              <Icon name="attach" size={16} />
            </ComposerPrimitive.AddAttachment>
          ) : null}
          <div className="flex min-w-0 flex-1 flex-wrap items-center gap-0.5">{tools}</div>
          {running && queue ? (
            <ComposerPrimitive.Send
              aria-label="Send when this reply ends"
              {...tipProps("Send when this reply ends", { keys: "Enter" })}
              className="grid size-8 flex-none place-items-center rounded-full bg-(--ui-paper) text-(--ui-ink) [animation:ui-fade_var(--ui-motion-enter)_both] hover:bg-(--ui-hover) disabled:hidden"
            >
              <Icon name="arrowUp" size={16} />
            </ComposerPrimitive.Send>
          ) : null}
          {running ? (
            <ComposerPrimitive.Cancel
              aria-label="Stop"
              {...tipProps("Stop", { keys: "Esc" })}
              className="grid size-8 flex-none place-items-center rounded-full bg-(--ui-ink) text-(--ui-canvas) [animation:ui-fade_var(--ui-motion-enter)_both] hover:opacity-85"
            >
              <span className="size-2.5 rounded-[2px] bg-current" />
            </ComposerPrimitive.Cancel>
          ) : (
            <ComposerPrimitive.Send
              aria-label="Send"
              className="grid size-8 flex-none place-items-center rounded-full bg-(--ui-ink) text-(--ui-canvas) [animation:ui-fade_var(--ui-motion-enter)_both] hover:opacity-85 disabled:bg-(--ui-fill) disabled:text-(--ui-ink-3)"
            >
              <Icon name="arrowUp" size={16} />
            </ComposerPrimitive.Send>
          )}
        </div>
      </ComposerPrimitive.TriggerPopoverRoot>
    </ComposerPrimitive.Root>
  );
  return files ? (
    <ComposerPrimitive.AttachmentDropzone>{box}</ComposerPrimitive.AttachmentDropzone>
  ) : (
    box
  );
}
