/**
 * `wren tune get|set`: Granule knobs (`@william_jin/granule`). The agent's writer: a set is by
 * `agent` with a why; over a person's value the old one stays in `prev` for the page to offer back.
 * People tune through the overlay on a dev server. JSON out.
 */
import { registerTune as granuleTune } from "@william_jin/granule/cli";
import type { Command } from "commander";

export function registerTune(program: Command): void {
  granuleTune(
    program
      .command("tune")
      .description("Granule knobs in a tune.json: read them, or set one as the agent with a why"),
  );
}
