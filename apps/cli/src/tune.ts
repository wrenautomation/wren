/**
 * `wren tune`: Granule knobs (vireo/designs/2026-12-06-studio.md). The agent's writer: a set is by
 * `agent` with a why; over a person's value the old one stays in `prev` for the page to offer back.
 * People tune through the portal (the relay's tune route). JSON out.
 */
import { resolve } from "node:path";
import { AGENT, readTune, TuneError, writeKnob } from "@wren/core/tune";
import type { Command } from "commander";

const print = (v: unknown) => console.log(JSON.stringify(v, null, 2));

async function guard(fn: () => Promise<void>): Promise<void> {
  try {
    await fn();
  } catch (e) {
    if (!(e instanceof TuneError)) throw e;
    print({ error: e.message });
    process.exitCode = 1;
  }
}

export function registerTune(program: Command): void {
  const tune = program
    .command("tune")
    .description("Granule knobs in a tune.json: read them, or set one as the agent with a why");
  tune
    .command("get <file>")
    .description(
      "every knob: value, start, range, who set it last, and a person's value you changed",
    )
    .action((file: string) => guard(async () => print(await readTune(resolve(file)))));
  tune
    .command("set <file> <key> <value>")
    .description("set one knob as the agent; --why is shown to the person beside the change")
    .requiredOption("--why <words>", "why this value: shown on the page beside the change")
    .action((file: string, key: string, value: string, o: { why: string }) =>
      guard(async () =>
        print({ key, knob: await writeKnob(resolve(file), key, Number(value), AGENT, o.why) }),
      ),
    );
}
