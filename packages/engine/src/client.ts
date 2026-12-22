// The page's side of one engine worker: a promise for each request, and partial results while a search runs
// (channel.ts). Also the manifest of the engine's artifacts, and what the site looks up in it.
import { fetchArtifact, type StoredArtifact } from "./artifacts.ts";
import { WorkerChannel, type Timed } from "./channel.ts";
import { EngineFailed } from "./startCheck.ts";
import type { WorkerRequest } from "./messages.ts";
import type { NetworkSizes } from "./library.ts";
import {
  PROTOCOL, speaksProtocol, type AnalysisQuery, type AnalysisReply, type DescribeGameReply, type LoadModelReply,
  type PositionQuery, type VersionReply,
} from "./protocol.ts";

export { EngineError, Stopped, type Timed } from "./channel.ts";

/** The engine's artifacts that the site was built with (static/engine/manifest.json, fetch-engine.mjs), and the protocol
 *  that the site's code is written for when it is not PROTOCOL (its engine.lock.json's). `sizes`: the networks' sizes,
 *  from the release's manifest (its `engine.sizes`, which the site's engine.lock.json copies). None: Enclosure's, the
 *  engine library's default, since Enclosure's releases give none (library.ts, sizesOption). */
export interface Manifest { artifacts: Artifact[]; protocol?: string; sizes?: NetworkSizes }
export interface Artifact extends StoredArtifact {
  id: string; kind: ArtifactKind; interface: string | null; released: boolean;
  displayName?: string; // a network's name (the release's manifest): "HedgeFund 0.2 Lite"
  graphOf?: string; // a graph's network (its model's id)
  download: number; // the bytes a browser downloads for it: `bytes`, or the compressed parts'
  // A module's search (request 17). From protocol 0.6 the module reports it too: the page reads this one before the
  // module answers (cache.ts, warmCache).
  search?: string;
  sameSearchAs?: string[]; // the CPU module: the earlier CPU modules of its search, by SHA-256
  maxThreads?: number; // the threaded bot's evaluator: the most search threads that its CPU workers take
}
/** The CPU module, the GPU module and its JavaScript half, a network, a network's ONNX graph, the notices (the licences
 *  of the works of others), the terms (the engine's own: LICENSE.txt), and ONNX Runtime Web's glue script and
 *  WebAssembly. The practice bot's (design 24): its module with one search thread, its module with several, the
 *  network alone for the CPU workers that evaluate for it, and their JavaScript (the bot's loader, and the CPU
 *  evaluator's pool and worker). */
export type ArtifactKind = "module" | "gpu-module" | "gpu-library" | "model" | "graph" | "notices" | "terms" | "ort-glue"
  | "ort-wasm" | "practice-module" | "practice-threaded-module" | "practice-evaluator" | "practice-library"
  | "cpu-evaluator-library";

/** The manifest, or null when the site has no engine (`npm run engine` was not run). The browser asks the server for
 *  it each time (`no-cache`): a kept copy would name an earlier build after an update. The artifacts themselves are in
 *  folders named by their build or network, so they can stay cached. */
export async function loadManifest(): Promise<Manifest | null> {
  const response = await fetch("/engine/manifest.json", { cache: "no-cache" });
  return response.ok ? response.json() : null;
}
/** loadManifest's answer for a check or a load that needs the engine: a manifest that does not come, or that does not
 *  read, is an engine that did not start (EngineFailed, "unstarted"), and no fault of the game, the file or the link.
 *  `load`: the manifest's load, when the page asked for it before. Null when the site has no engine files. */
export const engineManifest = (load = loadManifest()): Promise<Manifest | null> =>
  load.catch(e => { throw new EngineFailed("unstarted", e); });
/** engineManifest where nothing goes on without the engine's files: a site with none is an engine that did not start
 *  too. */
export async function neededManifest(load?: Promise<Manifest | null>): Promise<Manifest> {
  const manifest = await engineManifest(load);
  if (!manifest) throw new EngineFailed("unstarted", new Error("this site has no engine files"));
  return manifest;
}

export const moduleOf = (manifest: Manifest) => manifest.artifacts.find(a => a.kind === "module");
/** Refuses a module whose protocol the site does not speak (protocol.ts, speaksProtocol): the CPU module and the GPU
 *  module. `site` is the protocol that the site's code is written for: its manifest's, or PROTOCOL. */
export function checkVersion(version: VersionReply, site = PROTOCOL): VersionReply {
  if (!speaksProtocol(version.protocol, site)) throw new Error(`engine protocol ${version.protocol}: this site speaks ${site}`);
  return version;
}
/** The CPU modules whose search is the site's, by SHA-256: its own, and the earlier ones of the same search. A review's
 *  mark, a review file and a share link name the module that made the review, so a review made with one of these is
 *  the site's engine's. */
export const searchModules = (manifest: Manifest) => {
  const m = moduleOf(manifest);
  return m ? [m.sha256, ...(m.sameSearchAs ?? [])] : [];
};
/** Whether a module, by its SHA-256 or the first hex digits of it (a share link's), searches as the site's. */
export const sameSearch = (manifest: Manifest, module: string) => !!module && searchModules(manifest).some(m => m.startsWith(module));
/** The engine's JavaScript library, which drives both modules (library.ts). */
export const libraryOf = (manifest: Manifest) => manifest.artifacts.find(a => a.kind === "gpu-library");
/** A network by its id. */
export const modelOf = (manifest: Manifest, id: string) => manifest.artifacts.find(a => a.kind === "model" && a.id === id);
/** The file of a kind in the manifest, for a kind with several files by its name too: the file whose URL ends with
 *  `/name` (the CPU evaluator's pool, cpu_evaluator.mjs, and its worker, cpu_eval_worker.mjs, are both
 *  "cpu-evaluator-library"). Without a name, the kind's first file. */
export const fileOf = (manifest: Manifest, kind: ArtifactKind, name?: string) =>
  manifest.artifacts.find(a => a.kind === kind && (!name || a.url.endsWith(`/${name}`)));
/** The files that the GPU worker needs for the network `id`, beside the library: the GPU module, ONNX Runtime's glue
 *  script and WebAssembly, the network's graph, and the network itself. Null when one is missing. */
export function gpuFilesOf(manifest: Manifest, id: string) {
  const kind = (k: ArtifactKind) => manifest.artifacts.find(a => a.kind === k);
  const files = { module: kind("gpu-module"), glue: kind("ort-glue"), wasm: kind("ort-wasm"),
                  graph: manifest.artifacts.find(a => a.kind === "graph" && a.graphOf === id), model: modelOf(manifest, id) };
  return Object.values(files).every(Boolean) ? (files as { [K in keyof typeof files]: Artifact }) : null;
}
/** A size in MB (10^6 bytes), one decimal: what a download costs. */
export const megabytes = (bytes: number) => (bytes / 1e6).toFixed(1);

/** What `make` gives for `url`, made once for the page: a failed fetch, compile or check is tried again on the next
 *  start. */
function once<T>(cache: Map<string, Promise<T>>, url: string, make: () => Promise<T>): Promise<T> {
  let value = cache.get(url);
  if (!value) {
    value = make();
    value.catch(() => cache.delete(url));
    cache.set(url, value);
  }
  return value;
}

// A module, compiled once for the page and each of its workers. A compiled module can be posted to a worker, which
// then only instantiates it, and the browser keeps one copy of its code. Before, each worker fetched and compiled it.
const compiled = new Map<string, Promise<WebAssembly.Module>>();
export const compile = (url: string) => once(compiled, url, () => WebAssembly.compileStreaming(fetch(url)));

// A network, fetched and checked once for the page (artifacts.ts, fetchArtifact), as a Blob of its checked bytes. Each
// worker reads the bytes from the Blob, and a Blob posts to a worker without a copy. The page keeps it, so a start
// after an idle release (pool.ts) or a change back to an earlier network fetches and checks nothing. Before,
// each worker fetched the network and checked its SHA-256 itself, at each start.
const checkedFiles = new Map<string, Promise<Blob>>();
export const checked = (a: StoredArtifact) =>
  once(checkedFiles, a.url, () => fetchArtifact(a).then(bytes => new Blob([bytes as BlobPart])));

export class EngineWorker {
  readonly kind = "cpu" as const;
  private channel: WorkerChannel<WorkerRequest>;
  private started: Promise<Timed<VersionReply>> | null = null;

  /** `failsAfterErrors`: the worker fails for good after that many requests in a row on which it threw (channel.ts,
   *  WorkerChannel). The pool's search workers take it, as the pool replaces a worker that failed (pool.ts). */
  constructor(options: { failsAfterErrors?: number } = {}) {
    const worker = new Worker(new URL("./worker.ts", import.meta.url), { type: "module" });
    this.channel = new WorkerChannel<WorkerRequest>(worker, options);
  }

  /** Starts the manifest's module in the worker, through the engine's library (library.ts). Refuses a protocol that
   *  the site does not speak (checkVersion). The worker starts once: a later call answers the first call's start, so
   *  that a pool can take a rules worker that the page started before it (pool.ts). */
  init(manifest: Manifest): Promise<Timed<VersionReply>> {
    return this.started ??= this.start(manifest);
  }
  private async start(manifest: Manifest): Promise<Timed<VersionReply>> {
    const module = moduleOf(manifest), library = libraryOf(manifest);
    if (!module || !library) throw new Error("the manifest lacks the CPU module or its library");
    const t = await this.channel.send<VersionReply>({ type: "init", module: await compile(module.url), library: library.url }).done;
    checkVersion(t.reply, manifest.protocol);
    return t;
  }
  /** Loads a network from the manifest: the page fetches it and checks its SHA-256 once for all its workers
   *  (checked). */
  async loadModel(model: Artifact, settings?: Record<string, unknown>) {
    return this.channel.send<LoadModelReply>({ type: "model", model: await checked(model), name: model.id, settings }).done;
  }
  // The replies of describe, describe_game and play hold the game's own fields: the caller names their type (`D`, `F`,
  // `P`), as its game gives them (protocol.ts).
  /** A position, with its legal moves. */
  describe<D = unknown>(q: PositionQuery) {
    return this.channel.send<D>({ type: "call", request: { id: "d", action: "describe", ...q } }).done;
  }
  /** Every position of a game from the position after `from` moves, in one request (describe_game). */
  describeGame<F = unknown>(q: PositionQuery, from = 0) {
    return this.channel.send<DescribeGameReply<F>>({ type: "call", request: { id: "g", action: "describe_game", ...q, from } }).done;
  }
  play<P = unknown>(q: PositionQuery, move: string) {
    return this.channel.send<P>({ type: "call", request: { id: "p", action: "play", ...q, move } }).done;
  }
  /** Analyses a position. With a slice, `onPartial` gets the results after each slice, `stop` ends the search, and the
   *  worker ends it at the end of the slice in which `maxMs` passes (its reply is then `late`). */
  analyse(q: AnalysisQuery, onPartial?: (r: AnalysisReply, ms: number) => void, maxMs?: number) {
    const request = { id: "a", ...q };
    const { id, done } = this.channel.send<AnalysisReply>(q.slice ? { type: "search", request, maxMs } : { type: "call", request },
                                                          onPartial as (r: unknown, ms: number) => void);
    return { done, stop: () => this.channel.post({ type: "stop", id }) };
  }
  /** The worker's failure (it ran out of memory, its script did not load, or it threw on `failsAfterErrors` requests
   *  in a row), or null while it lives. A worker that failed fails each later request at once with this error
   *  (channel.ts): the pool starts another in its place (pool.ts, replace). */
  get failed(): Error | null { return this.channel.failed; }
  /** Ends the worker. The requests still waiting for a reply reject with Stopped. */
  terminate() { this.channel.terminate(); }
}
