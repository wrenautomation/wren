/**
 * wren's pause names (designs/2026-11-27-central-queue.md, `wren jobs`). The rows and their SQL
 * are the runtime's (`@wren/runtime/pg` pauses, `rt.pauses`). wren reads its own: a loop
 * (`<Service>/<key>`, or `<Service>` = every key) each pass (`setLoopHoldReader`); a launchd job
 * (`launchd:<label>`) is disabled by the CLI on the Mac; a pulled call (desk, studio, claude,
 * calls) is ended at the door's claim (`callPauseJobs`).
 */

/** Namespaces that pause their own way; the claim holds every other one (`Lane.pauses`). */
export const OWN_WAY_PAUSES: readonly string[] = ["wren"];

/**
 * The job names a pause on one pulled call may sit under: `desk`, `desk/call`, `desk:linkedin`,
 * `desk:linkedin/linkedin@wren`, `caller:wren:own-check`, a schedule's `capture`. Input is the
 * call's JSON body.
 */
export function callPauseJobs(service: string, handler: string, input: Uint8Array): string[] {
  const jobs = [service, `${service}/${handler}`];
  let body: unknown;
  try {
    body = JSON.parse(Buffer.from(input).toString("utf8"));
  } catch {
    return jobs;
  }
  if (!body || typeof body !== "object") return jobs;
  const b = body as Record<string, unknown>;
  if (typeof b.site === "string" && b.site) {
    jobs.push(`${service}:${b.site}`);
    if (typeof b.account === "string" && b.account) jobs.push(`${service}:${b.site}/${b.account}`);
  }
  if (typeof b.caller === "string" && b.caller) jobs.push(`caller:${b.caller}`);
  // a schedule's run (`CommandRun`): its job's own name, so a queued run stops with its schedule
  if (typeof b.job === "string" && b.job) jobs.push(b.job);
  return jobs;
}
