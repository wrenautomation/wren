/**
 * Granule's marks in dev Storybook: vireo notes on prod through `prod-wren.mjs variants` (Granule
 * runs the command, `@william_jin/granule/vireo`). A mark never wakes a session (William, 12-09):
 * the agent reads them when told, `wren tune marks packages/ui/tune.json --new <session>`.
 */
import { fileURLToPath } from "node:url";

const ROOT = fileURLToPath(new URL("../../../", import.meta.url));

// the note is the person's, not a session's
const { CLAUDECODE: _c, WREN_AGENT_TURN_FILE: _t, ...env } = process.env;

export const wrenMarks = {
  vireo: { command: [process.execPath, "scripts/prod-wren.mjs", "variants"], cwd: ROOT, env },
};
