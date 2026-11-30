// What a site's engine.lock.json ships, for the Notices page (NoticesPage.svelte). A lock names each engine file that
// the site serves by its kind (@abstractclass/engine/fetch-engine.mjs).

/** A site's engine.lock.json, as far as the Notices page reads it. */
export interface Lock { repository: string; artifacts: { id: string; kind: string; file: string; dir?: string }[] }

/** Whether the site ships the engine on the GPU: a lock with a GPU module. Only then does the site ship ONNX Runtime
 *  Web, which runs it (fetch-engine.mjs stores its files for such a lock alone). Mistak's first lock has the CPU module
 *  alone. */
export const shipsGpu = (lock: Lock | undefined): boolean =>
  lock?.artifacts.some(a => a.kind === "gpu-module") ?? false;
