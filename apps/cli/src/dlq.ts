/**
 * `wren dlq …`: the dead-letter queue (designs/2026-10-11-dead-letters.md). Every runtime
 * invocation that used up its retries and paused, filed by the `DeadLetterFile` loop. Reads go to
 * the database; `retry` and `kill` patch its `rt.invocations` row (`runtimeAdmin`).
 * `--json` everywhere, so an agent reads the same rows a person does.
 * Subject letters (designs/2026-12-01-subject-dead-letters.md): the same failure on one thing,
 * held dead by the runtime; `park` holds one by hand, `retry` releases and re-sends, `drop` releases.
 */
import { userInfo } from "node:os";
import { ingressOf, type Settings } from "@wren/config";
import { runtimeAdmin } from "@wren/core/console";
import {
  DEAD_LETTERS_KEY,
  type DeadLetterAct,
  type DeadLetterFile,
  deadLetter,
  deadLetterList,
  endDeadLetter,
  journalOf,
  letterLine,
  parkSubject,
} from "@wren/core/dead-letters";
import type { Db } from "@wren/db";
import * as clients from "@wren/runtime/clients";
import { deadRow } from "@wren/runtime/pg";
import type { Command } from "commander";

type WithDb = <T>(fn: (db: Db) => Promise<T>) => Promise<T>;

const ago = (d: Date) => {
  const h = Math.round((Date.now() - d.getTime()) / 3_600_000);
  return h < 48 ? `${h}h ago` : `${Math.round(h / 24)}d ago`;
};

export function registerDlq(program: Command, withMainDb: WithDb, settings: Settings) {
  /** the pg runtime's admin (designs/2026-11-09-own-runtime.md) */
  const admin = (db: Db) => runtimeAdmin(db);
  const loop = () =>
    clients
      .connect(ingressOf(settings))
      .objectClient<DeadLetterFile>({ name: "DeadLetterFile" }, DEAD_LETTERS_KEY);

  const cmd = program
    .command("dlq")
    .description(
      "dead letters: calls the runtime gave up on (paused after their retries), and subjects held dead (the same failure N times)",
    );

  cmd
    .command("list")
    .description("Open letters, oldest first")
    .option("--all", "ended ones too, newest first")
    .option("--json", "rows as JSON")
    .action(async (o: { all?: boolean; json?: boolean }) => {
      const rows = await withMainDb((db) => deadLetterList(db, o.all === true));
      if (o.json) return console.log(JSON.stringify(rows, null, 2));
      for (const l of rows)
        console.log(
          `${letterLine(l)}  [${l.kind === "subject" ? "subject, " : ""}${l.end ?? "open"}, ${l.kind === "subject" ? "dead" : "paused"} ${ago(l.pausedAt)}${l.invokedBy ? `, ${l.kind === "subject" ? "by" : "from"} ${l.invokedBy}` : ""}]`,
        );
      if (!rows.length) console.log(o.all ? "no dead letters ever" : "no open dead letters");
    });

  cmd
    .command("show <id>")
    .description("One letter, and its journal while the runtime still keeps it")
    .option("--json", "as JSON")
    .action(async (id: string, o: { json?: boolean }) => {
      const { row, dead, journal } = await withMainDb(async (db) => {
        const row = await deadLetter(db, Number(id));
        if (!row) throw new Error(`no dead letter #${id}`);
        const dead =
          row.kind === "subject" ? await deadRow(db.$client, row.invocationId.slice(5)) : null;
        // a subject letter: the run that died, when one did
        const run = row.kind === "subject" ? dead?.invocation_id : row.invocationId;
        const journal = run
          ? await journalOf(admin(db).query, run).catch((e: Error) => {
              console.error(
                `journal: ${e.message} (the runtime keeps it while the call is paused)`,
              );
              return [];
            })
          : [];
        return { row, dead, journal };
      });
      if (o.json) return console.log(JSON.stringify({ ...row, dead, journal }, null, 2));
      console.log(letterLine(row));
      if (row.kind === "subject")
        console.log(
          `subject ${row.subject} of ${row.service}, fingerprint "${row.fingerprint}", by ${row.invokedBy ?? "?"}, dead ${row.pausedAt.toISOString()}${dead?.invocation_id ? `, last run ${dead.invocation_id}` : ", parked by hand"}`,
        );
      else
        console.log(
          `invocation ${row.invocationId}, from ${row.invokedBy ?? "?"}, paused ${row.pausedAt.toISOString()}`,
        );
      if (row.endedAt)
        console.log(`ended ${row.end} by ${row.endedBy} ${row.endedAt.toISOString()}`);
      if (row.error) console.log(`\n${row.error}\n`);
      for (const e of journal)
        console.log(
          `  ${e.index} ${e.type}${e.name ? ` "${e.name}"` : ""}${e.failure ? ` → ${e.failure}` : ""}`,
        );
    });

  const act = (verb: DeadLetterAct, what: string) => {
    const c = cmd.command(`${verb} <id>`).description(what);
    if (verb === "retry")
      c.option("--release-only", "subject letter: lift the hold and clear strikes, send nothing");
    c.action(async (id: string, o: { releaseOnly?: boolean }) => {
      const row = await withMainDb((db) =>
        endDeadLetter(
          { main: db, ...(verb === "drop" ? {} : { patch: admin(db).patch }) },
          Number(id),
          verb,
          userInfo().username,
          new Date(),
          { releaseOnly: o.releaseOnly === true },
        ),
      );
      const sent =
        row.sent === undefined ? "" : row.sent ? `, sent again as ${row.sent}` : ", nothing sent";
      console.log(`${letterLine(row)}: ${row.end}${sent}`);
    });
  };
  act(
    "retry",
    "Resume it where it stopped (a subject letter: lift the hold, clear strikes, send the last input again); if it fails again it comes back",
  );
  act(
    "kill",
    "Give up on it: the runtime ends it with an error its caller sees (not for subjects)",
  );
  act(
    "drop",
    "Close the letter (handled some other way); a subject letter's hold lifts, its strikes stay, nothing is sent",
  );

  cmd
    .command("park <service> <subject> <why>")
    .description("Hold a subject dead by hand: its runs end at claim until a retry or drop")
    .option("--json", "the letter as JSON")
    .action(async (service: string, subject: string, why: string, o: { json?: boolean }) => {
      const row = await withMainDb((db) =>
        parkSubject(db, { service, subject, why, by: userInfo().username }),
      );
      if (o.json) return console.log(JSON.stringify(row, null, 2));
      console.log(`${letterLine(row)}: parked`);
    });

  const sweep = cmd
    .command("sweep")
    .description("The DeadLetterFile loop: a sweep every 10 minutes");
  for (const [name, what] of [
    ["status", "Its last sweep"],
    ["start", "Loop: sweep, then again in 10 minutes"],
    ["stop", "Stop looping"],
    ["sync", "One sweep now"],
  ] as const)
    sweep
      .command(name)
      .description(what)
      .action(async () => console.log(JSON.stringify(await loop()[name](), null, 2)));
}
