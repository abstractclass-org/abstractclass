// What a site's engine.lock.json ships, by its files' kinds: for the engine step (fetch-engine.mjs) and for the Notices
// page (@abstractclass/site/NoticesPage.svelte). A page loads this module in the browser, so it imports nothing of Node.

/** A site's engine.lock.json, as far as the Notices page and shipsGpu read it. */
export interface Lock { repository: string; artifacts: { id: string; kind: string; file: string; dir?: string }[] }

/** Whether the site ships the engine on the GPU: a lock with a GPU module. Only then does the site ship ONNX Runtime
 *  Web, which runs it. Mistak's first lock has the CPU module alone. */
export const shipsGpu = (lock: Lock | undefined): boolean =>
  lock?.artifacts.some(a => a.kind === "gpu-module") ?? false;
