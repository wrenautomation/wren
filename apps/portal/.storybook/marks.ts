/**
 * Granule's marks in dev Storybook: vireo notes on prod through `prod-wren.mjs variants` (Granule
 * runs the command, `@william_jin/granule/vireo`), the session woken through Devboard's notify.
 */
import { fileURLToPath } from "node:url";
import type { Mark } from "@william_jin/granule";

const ROOT = fileURLToPath(new URL("../../../", import.meta.url));
const DEVBOARD = "http://127.0.0.1:3100";

// the note is the person's, not a session's
const { CLAUDECODE: _c, WREN_AGENT_TURN_FILE: _t, ...env } = process.env;

type Session = { watch: string; name: string };
const sessions = async (): Promise<Session[]> => {
  const r = await fetch(`${DEVBOARD}/api/sessions`, { signal: AbortSignal.timeout(2000) });
  return ((await r.json()) as { sessions: Session[] }).sessions;
};

export const wrenMarks = {
  vireo: { command: [process.execPath, "scripts/prod-wren.mjs", "variants"], cwd: ROOT, env },
  // by name; autobrowse's task sessions are not for marks
  targets: async () =>
    (await sessions().catch(() => [])).map((s) => s.name).filter((n) => !n.startsWith("task-p-")),
  wake: async (m: Mark, at?: { note: number; subject: string }) => {
    const s = (await sessions()).find((x) => x.name === m.to);
    if (!s) throw new Error(`no session ${m.to}`);
    const story = m.where.story;
    const note = at
      ? `\nvireo note ${at.note} on ${at.subject}; answer it in the next version (wren variants add, answers).`
      : "";
    const r = await fetch(`${DEVBOARD}/api/notify`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({
        to: s.watch,
        text: `Mark on ${m.where.component ?? m.where.selector}: ${m.note}${note}${m.shot ? `\nShot: ${m.shot}` : ""}`,
        link: story ? `${new URL(m.where.url).origin}/?path=/story/${story}` : m.where.url,
      }),
    });
    if (!r.ok) throw new Error(`Devboard said ${r.status}`);
  },
};
