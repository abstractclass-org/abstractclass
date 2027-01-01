// A site's engine.lock.json: its type, what the engine step's manifest holds of it (fetch-engine.mjs), and what it
// ships by its files' kinds, for the engine step and for the Notices page (@abstractclass/site/NoticesPage.svelte). A
// page loads this module in the browser, so it imports nothing of Node.
import type { Artifact, Manifest } from "./client.ts";

/** A file of a site's engine.lock.json. */
export interface LockFile extends Pick<Artifact,
    "id" | "kind" | "sha256" | "bytes" | "displayName" | "graphOf" | "search" | "sameSearchAs" | "maxThreads"> {
  interface?: string;
  /** Where the engine step gets the file (fetch-engine.mjs). */
  source: { release?: { tag: string; asset: string }; local?: string; engines?: string };
  /** The file's name in static/engine, and its folder there (none: the file's id). */
  file: string; dir?: string;
}
/** A site's engine.lock.json. */
export interface Lock extends Pick<Manifest, "protocol" | "sizes"> { repository: string; artifacts: LockFile[] }
/** The part of the lock that the Notices page and shipsGpu read. A page imports the JSON file, whose kinds are plain
 *  strings to TypeScript. */
export interface PageLock extends Pick<Lock, "repository"> {
  artifacts: (Pick<LockFile, "id" | "file" | "dir"> & { kind: string })[];
}

/** A file's entry in the lock as the manifest has it: every field but where the bytes come from and lie, and null for
 *  an interface that the lock does not give. The engine step writes it, with what it adds itself, and the comparison
 *  with the lock reads it (node-engine.mjs, lockFault). So a field that a lock gains is in both. */
export const manifestEntry = ({ source, dir, file, ...entry }: LockFile) =>
  ({ ...entry, interface: entry.interface ?? null });
/** manifestEntry's fields of an entry of the manifest: the entry without the fields that the engine step adds, how it
 *  stored the file (`store`) and whether a release has it. A field that the step adds and this leaves in makes every
 *  engine test fail. */
export const lockedFields = ({ url, encoding, parts, download, released, ...entry }: Artifact) => entry;

/** Whether the site ships the engine on the GPU: a lock with a GPU module. Only then does the site ship ONNX Runtime
 *  Web, which runs it. Mistak's first lock has the CPU module alone. */
export const shipsGpu = (lock: PageLock | undefined): boolean =>
  lock?.artifacts.some(a => a.kind === "gpu-module") ?? false;
