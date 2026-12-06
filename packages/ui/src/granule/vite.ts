/**
 * Granule on the dev server (WA-1615): the bar's save route, and `tune.json` changes as one hot
 * event (`TUNE_EVENT`), never a reload. Both writers land here: the bar (a person) and
 * `wren tune set` (the agent). `apply: "serve"`: a build never has it.
 */
import { readFile } from "node:fs/promises";
import type { IncomingMessage, ServerResponse } from "node:http";
import { userInfo } from "node:os";
import { dirname, join, resolve } from "node:path";
import { readTune, TuneError, writeKnob } from "@wren/core/tune";
import type { Plugin } from "vite";
// .ts: the portal's vite.config loads this file in plain Node (type stripping), not through Vite
import { TUNE_EVENT, TUNE_ROUTE } from "./route.ts";

const FILE = resolve(import.meta.dirname, "../../tune.json");

const send = (res: ServerResponse, status: number, body: unknown) => {
  res.statusCode = status;
  res.setHeader("content-type", "application/json");
  res.end(JSON.stringify(body));
};

async function bodyOf(req: IncomingMessage): Promise<string> {
  let body = "";
  for await (const chunk of req) {
    body += chunk;
    if (body.length > 4096) throw new TuneError("too long");
  }
  return body;
}

export function granule(path = FILE): Plugin {
  let css: string | undefined;
  // `css` in the file: the made stylesheet; the bar sets each property inline, so its swap is skipped
  const cssPath = async () =>
    (css ??= join(dirname(path), (await readTune(path)).css ?? "src/tune.css"));
  return {
    name: "wren-granule",
    apply: "serve",
    configureServer(server) {
      server.middlewares.use(TUNE_ROUTE, async (req, res) => {
        // same page only: a JSON body is a preflight for any other origin; the Origin check backs it
        const origin = req.headers.origin;
        if (origin && new URL(origin).host !== req.headers.host)
          return send(res, 403, { error: "this page only" });
        try {
          if (req.method === "GET") return send(res, 200, await readTune(path));
          if (req.method !== "POST") return send(res, 405, { error: "GET or POST" });
          if (!req.headers["content-type"]?.startsWith("application/json"))
            return send(res, 415, { error: "JSON only" });
          const b = JSON.parse(await bodyOf(req)) as { key?: unknown; value?: unknown };
          if (typeof b.key !== "string" || typeof b.value !== "number")
            return send(res, 400, { error: "{key, value} is needed" });
          const knob = await writeKnob(path, b.key, b.value, userInfo().username);
          return send(res, 200, { key: b.key, knob });
        } catch (e) {
          if (e instanceof TuneError || e instanceof SyntaxError)
            return send(res, 400, { error: e.message });
          return send(res, 500, { error: e instanceof Error ? e.message : String(e) });
        }
      });
    },
    async hotUpdate({ file, type }) {
      if (this.environment.name !== "client") return;
      if (file === path) {
        // a write is a rename: a delete then a create; only a whole file goes out
        if (type !== "delete")
          try {
            const doc = JSON.parse(await readFile(path, "utf8"));
            this.environment.hot.send({ type: "custom", event: TUNE_EVENT, data: doc });
          } catch {}
        return [];
      }
      if (file === (await cssPath())) return [];
    },
  };
}
