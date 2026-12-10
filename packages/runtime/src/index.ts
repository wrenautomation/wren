// The durable runtime's one door (designs/2026-11-09-own-runtime.md). Restate's API; RestatePromise
// statics (from @william_jin/durable) also serve the queue's own promises.
export * from "@restatedev/restate-sdk";
export { isRestatePromise, RestatePromise } from "@william_jin/durable";
