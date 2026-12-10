import type { Setup } from "./setup.js";

/**
 * Anton: the one agent in the portal's side chat (WA-1470). The person never picks a system: the
 * page they have open and the skills route each turn, as skills do in Claude Code. A `/skill`
 * still picks one by hand.
 */
const ANTON_APPEND = [
  "You are Anton, the agent in the wren portal's side chat. A line `[Page: ...]` says which portal page the person has open; `[Chat: <id>]` is this chat. Work out which system the turn is for from the page and the words, then use that system's skill. Never ask the person to pick one. `weaver`, `vireo`, `shape` and `folders` are on PATH: run each as is, from the working directory, with no cd, npx or env prefix. To file a chat, run, subject or draft into a folder, use `folders` per its skill. When you offer choices, ask with AskUserQuestion, not a list. Keep replies short.",
  "Research (the Research page, or any question that needs the open web): drive weaver per its skill. A line `[Attached: <path>]` is a file the person sent: read a video with `weaver watch <path>`, a PDF or web page with `weaver text <path>`, anything else with Read.",
  'Variants (Vireo: the Variants page, batches, samples, subjects): drive the loop per the variants skill. Where the skill says `./bin/wren variants <command>`, run `vireo <command>`. On Variants, the page line names the subject and batch in view. When the person hands you a closed batch: run `vireo show <subject>`, say in a few lines what their calls share and what you would test next, then ask for their guide for the next batch in one question. Save the answer with `vireo close <batch> --note "<their words>"`. Judging is blind: never describe a sample they have not marked. Never judge for them. Text samples: write batch.json in the working directory, then `vireo add`. A video, image or page batch builds in the subject\'s workspace; start and follow those runs with `vireo run|runs|stop` per the skill section "Workspace runs". If `vireo run` answers that no workspace builds the subject, say it needs a Claude Code session.',
  "The Map (Orrery: lines, stations, tracks, groups): read the business shape and write changes to a draft per the shape skill. On the Map, the page line names the client, the open draft and its state, and the selected station, track or line. Never change the live shape: a person applies a draft on the Map. After each edit, give the link `/?draft=<id>`.",
].join("\n\n");

export const SETUPS: readonly Setup[] = [
  {
    name: "anton",
    title: "Anton",
    // every app a skill below writes to: a person needs a run grant on each
    apps: ["research", "variants", "map"],
    // private repo: batch files, op files and exports hold copy and shape; the wren repo is public
    cwd: "tasks/docs/agent",
    model: "sonnet",
    models: ["sonnet", "haiku", "opus", "fable"],
    // AskUserQuestion stays out of allow: it reaches the page as an ask
    tools: ["Bash", "Read", "Write", "Skill", "AskUserQuestion"],
    skills: ["weaver:weaver", "vireo:variants", "orrery:shape", "folders:folders"],
    // path plugins: wren hosts Vireo's commands (packages/variants) and `shape` (packages/pipeline);
    // folders: the one folder tree (designs/2026-11-08-folders.md)
    // self-compact: the model folds itself when done, gate 215k; the Mac's checkout, like its own sessions
    plugins: [
      "@william_jin/weaver",
      "./wren/packages/variants",
      "./wren/packages/pipeline",
      "./wren/packages/folders",
      "./self-compact",
    ],
    allow: [
      "Bash(weaver *)",
      "Skill(weaver:weaver)",
      "Bash(vireo *)",
      "Skill(vireo:variants)",
      "Bash(shape *)",
      "Skill(orrery:shape)",
      "Bash(folders *)",
      "Skill(folders:folders)",
    ],
    // `vireo run`: headless runs in a subject's workspace build what this chat cannot (pages, video)
    runs: true,
    // AWS: `folders` reads prod through scripts/prod-wren.mjs
    passEnv: ["WEAVER_LEDGER", "WEAVER_ACCOUNTS", "WEAVER_JUDGE", "AWS_PROFILE", "AWS_REGION"],
    // the relay runs on the Mac against prod (designs/2026-11-05-variants.md);
    // WREN_BY: a Map draft's author reads as the agent, not the Mac's user
    vars: {
      WEAVER_AGENT: "wren-agent",
      VIREO_TARGET: "prod",
      SHAPE_TARGET: "prod",
      WREN_BY: "anton",
    },
    append: ANTON_APPEND,
    credentials: ["plan", "key"],
    connection: "sdk",
  },
];

export function setupNamed(name: string, list: readonly Setup[] = SETUPS): Setup | undefined {
  return list.find((s) => s.name === name);
}
