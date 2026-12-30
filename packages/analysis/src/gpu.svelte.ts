// The GPU worker in the review (docs/design/15-gpu.md): whether it searches on this machine, and its first-use test.
// The site turns the GPU on for each machine after a short test (requests/06-webgpu.md). The test is the review's own
// work: the GPU joins the workers, and once both have searched for TEST_SECONDS, the GPU worker's network evaluations a
// second are compared with one CPU worker's visits a second (@abstractclass/engine/pool.ts, SpeedMeter). Where the GPU
// is slower, a CPU worker would do its work better, and Auto leaves it off from then on. This browser keeps the result
// for each network, each GPU and each build of the GPU module: the networks differ in size, so they differ in speed, a
// browser can change GPU (a laptop docked, another graphics setting in the system), and a new build can be faster.
import type { EnginePool } from "@abstractclass/engine/pool.ts";
import type { GpuMode } from "./settings.ts";
import { gpuFilesOf, megabytes, type Manifest } from "@abstractclass/engine/client.ts";
import { GpuEngines, gpuSupport } from "@abstractclass/engine/gpuClient.ts";
import { readLocalJson, writeLocal } from "@abstractclass/storage/local.ts";

/** The searches that the GPU worker runs at once: one for each WebAssembly instance, their evaluations batched. The
 *  engine repository measured 16 (its games/enclosure/docs/decisions/build.md, "The GPU module"). */
export const GPU_SEARCHES = 16;
/** How long each kind searches before the test compares them. */
export const TEST_SECONDS = 20;
/** The losses of a running GPU that keep it off until the setting changes. One loss is no reason: a lost GPU can work
 *  again. The number is our own choice (design 15, item 7). */
const GPU_LOSSES = 2;

/** How the analysis reports to the site's analytics (design 17): an event with its parameters, an engine's failure
 *  that it caught (the event engine_error and the error report, with the parameters of its kind), and a network's name
 *  for an event that names it. */
export interface Tracker {
  track(name: string, params?: Record<string, string | number | boolean>): void;
  engineError(error: unknown, kind: "load" | "gpu" | "worker", params?: Record<string, string | number | boolean>): void;
  networkName(id: string): string;
}

/** A test's result: the GPU worker's evaluations a second, and one CPU worker's visits a second. */
export interface GpuTest { gpu: number; cpu: number; at: string }

/** The GPU adapter that WebGPU gives the page, as far as the browser describes it: "" for what it does not say. */
export interface AdapterFacts { vendor: string; architecture: string; device: string; description: string; fallback: boolean }
/** Its facts, or why the page has none: no navigator.gpu ("none"), or no adapter. */
export type AdapterReply = "none" | "no adapter" | AdapterFacts;

type AdapterInfo = { vendor?: string; architecture?: string; device?: string; description?: string; isFallbackAdapter?: boolean };
type Adapter = { info?: AdapterInfo; isFallbackAdapter?: boolean };

/** The adapter that WebGPU gives the page: the high-performance one, where the computer has two. The site's pages ask
 *  WebGPU for it here only. ONNX Runtime asks by itself in the GPU worker, and its default is the same preference
 *  (1.30.0: `power_preference` in onnxruntime/core/providers/webgpu/webgpu_context.h). At an update of ONNX Runtime,
 *  read that default again: where it changed, change the request here with it, or the page names another GPU than the
 *  one that searches (docs/design/15-gpu.md, "In the code"). */
export async function adapterFacts(): Promise<AdapterReply> {
  const gpu = (navigator as { gpu?: { requestAdapter(options: { powerPreference: "high-performance" }): Promise<Adapter | null> } }).gpu;
  if (!gpu) return "none";
  const adapter = await gpu.requestAdapter({ powerPreference: "high-performance" }).catch(() => null);
  if (!adapter) return "no adapter";
  const info = adapter.info ?? {};
  return { vendor: info.vendor ?? "", architecture: info.architecture ?? "", device: info.device ?? "",
           description: info.description ?? "", fallback: !!(info.isFallbackAdapter ?? adapter.isFallbackAdapter) };
}

/** The GPU that WebGPU gives this page, by its vendor and architecture ("nvidia blackwell"), or null where it gives
 *  none. Browsers give no finer name, for privacy. The stored tests' keys hold this name (testKey). */
export async function gpuAdapterName(): Promise<string | null> {
  const facts = await adapterFacts();
  if (typeof facts === "string") return null;
  return [facts.vendor, facts.architecture].filter(Boolean).join(" ") || "unnamed GPU";
}

/** Starts the GPU worker `gpu` with the network `network` and GPU_SEARCHES searches, beside the workers of `pool`.
 *  Rejects where it does not start. Gives the error of a module that searches in another way than the pool's workers,
 *  which must not join them: its results go in the store under the workers' search, and would mix two. Null: it can
 *  join. The caller ends a worker that does not. */
export async function startGpu(gpu: GpuEngines, manifest: Manifest, network: string, pool: EnginePool): Promise<Error | null> {
  await gpu.start(manifest, network, GPU_SEARCHES);
  return gpu.version?.search === pool.search ? null
    : new Error(`the GPU module searches as ${gpu.version?.search}, the workers as ${pool.search}`);
}

export const gpuFaster = (t: GpuTest) => t.gpu > t.cpu;

/** What the GPU does in this review, for the engine settings' line. */
export type GpuStatus =
  | { state: "off" }
  | { state: "unsupported"; reason: string }
  | { state: "waiting" }
  | { state: "loading" }
  | { state: "testing"; measuring: boolean } // measuring: false while the test waits for searches (SpeedMeter.measured)
  | { state: "on"; adapter: string; test: GpuTest | null }
  | { state: "slower"; adapter: string; test: GpuTest }
  | { state: "failed" } // it did not start. Its error goes into the error report only (GpuControl.fail)
  | { state: "lost"; again: boolean }; // it failed while it ran. again: the page tries it again after an idle release

/** The GPU's speed as a multiple of a worker's, to two figures: "9.6", "0.94". */
export const gpuRatio = (t: Pick<GpuTest, "gpu" | "cpu">) => String(Number((t.gpu / t.cpu).toPrecision(2)));

export function gpuStatusText(s: GpuStatus): string {
  switch (s.state) {
    case "off": return "";
    case "unsupported": return `This browser cannot use the GPU: it has ${s.reason}.`;
    case "waiting": return "Waiting: it starts when there is more work than the workers can take.";
    case "loading": return "Loading the GPU's files…";
    case "testing": return s.measuring ? "In use. Testing its speed against a worker…" : "In use. The speed test continues with the next searches.";
    case "on": return s.test ? `In use, ${s.adapter}: ${gpuRatio(s.test)} times a worker's speed.` : `In use, ${s.adapter}.`;
    case "slower": return `Off: ${s.adapter} is slower than a worker (${gpuRatio(s.test)} times its speed).`;
    case "failed": return "Off: the GPU did not start. The workers do all the searches.";
    case "lost": return s.again
      ? "Off: the GPU failed during a search. The workers do all the searches. The page tries the GPU again after a pause in the searches."
      : "Off: the GPU failed again during a search. The workers do all the searches. To try the GPU again, change this setting.";
  }
}

// Version 4: the results also for each build of the GPU module. Version 3: the GPU's speed from its evaluations,
// sampled (version 2 counted only its searches that ended, too few on a slow GPU). Version 2 kept the results for each
// network and each GPU, version 1 for each network.
const KEY = "learn-enclosure:gpu:4";

/** What a test's result holds for: the network, the GPU, and the GPU module's build (its id in the manifest). */
export interface GpuTestFor { network: string; adapter: string; module: string }
const testKey = (f: GpuTestFor) => `${f.network} ${f.adapter} ${f.module}`;

const loadAll = (): Record<string, GpuTest> => readLocalJson<Record<string, GpuTest>>(KEY) ?? {};

/** The stored test of this GPU with this network and module, if any. */
export function loadGpuTest(f: GpuTestFor): GpuTest | null {
  const t = loadAll()[testKey(f)];
  return t && Number.isFinite(t.gpu) && Number.isFinite(t.cpu) ? t : null;
}

/** Keeps a test's result. Where storage is blocked, the test runs again on the next review. */
export const saveGpuTest = (f: GpuTestFor, test: GpuTest) => writeLocal(KEY, JSON.stringify({ ...loadAll(), [testKey(f)]: test }));

/** The GPU's first download for the network `id`, in MB: the GPU module, ONNX Runtime and the network's graph. The
 *  engine's library and the network come with the CPU workers already. */
export function gpuDownloadMB(manifest: Manifest, id: string): string {
  const f = gpuFilesOf(manifest, id);
  return f ? megabytes(f.module.download + f.glue.download + f.wasm.download + f.graph.download) : "?";
}

let adapterName: Promise<string | null> | null = null; // the GPU that WebGPU gives the page, asked once

/** The GPU of one pool, from the setting (Off, On, Auto) and the stored tests: it starts the GPU worker once the pool's
 *  workers have more work than they take (a finished review needs no GPU), runs Auto's first-use test, and drops the GPU
 *  where the setting or the test says so. The page makes one for each pool, and ends it when another pool takes over. */
export class GpuControl {
  status = $state<GpuStatus>({ state: "off" });
  private mode: GpuMode = "off";
  private starting = false;
  /** The line of a GPU that stays off under the setting as it is: it did not start, or it was lost GPU_LOSSES times.
   *  Only a change of the setting tries again. The GPU would else load after each idle release, and could send one more
   *  error report each time. */
  private keptOff: GpuStatus | null = null;
  /** How many times a running GPU was lost under the setting as it is. */
  private losses = 0;
  private ended = false;
  /** Auto's first-use test of the pool's GPU, while it runs: whether it measures now (SpeedMeter.measured). Under On the
   *  test goes on, so its phase stays here and not in the status. */
  private measuring: boolean | null = null;

  constructor(readonly pool: EnginePool, private manifest: Manifest, private network: string, private tracker: Tracker) {
    pool.onGpuLost = e => this.lose(e);
    // The pool released its idle engines, the GPU's among them: the GPU starts again at the next backlog, with its
    // stored test, also after one loss. One that did not start, or was lost again, stays off (keptOff).
    pool.onRelease = () => { if (!this.ended && this.mode !== "off") void this.follow(); };
  }

  /** Applies the setting that the page gives, at its start or after a change: a GPU that stays off (keptOff)
   *  gets another try. */
  apply(mode: GpuMode): Promise<void> {
    this.mode = mode;
    this.keptOff = null;
    this.losses = 0;
    return this.follow();
  }

  /** Follows the setting: drops the GPU, keeps it, or starts it once the pool has a backlog. */
  private async follow() {
    const p = this.pool, mode = this.mode;
    p.onBacklog = null;
    if (mode === "off") {
      p.dropGpu();
      this.status = { state: "off" };
      return;
    }
    const support = gpuSupport();
    if (!support.ok) { this.status = { state: "unsupported", reason: support.reason! }; return; }
    const adapter = await (adapterName ??= gpuAdapterName());
    if (this.ended || this.mode !== mode) return; // changed meanwhile: a later call decides
    if (!adapter) { this.status = { state: "unsupported", reason: "no GPU for WebGPU" }; return; }
    const module = this.manifest.artifacts.find(a => a.kind === "gpu-module")?.id;
    if (!module) { this.status = { state: "unsupported", reason: "no GPU module in this build of the site" }; return; }
    const testFor = { network: this.network, adapter, module }, test = loadGpuTest(testFor);
    if (this.keepOffIfSlower(adapter, test)) { p.dropGpu(); return; }
    if (p.hasGpu) { this.inUse(adapter, test); return; }
    if (this.starting) { this.status = { state: "loading" }; return; } // a GPU loads already: no second start
    if (this.keptOff) { this.status = this.keptOff; return; }
    const start = () => { p.onBacklog = null; void this.start(testFor, mode === "auto"); };
    if (p.backlogged) start();
    else { p.onBacklog = start; this.status = { state: "waiting" }; }
  }

  /** The line of a GPU in the pool: under Auto its first-use test while one runs, else the GPU and its stored test. */
  private inUse(adapter: string, test: GpuTest | null) {
    this.status = this.mode === "auto" && this.measuring !== null ? { state: "testing", measuring: this.measuring }
                                                                 : { state: "on", adapter, test };
  }

  /** Under Auto, where the stored test found the GPU slower: the line says so. Gives whether that keeps the GPU off. */
  private keepOffIfSlower(adapter: string, test: GpuTest | null): boolean {
    if (this.mode !== "auto" || !test || gpuFaster(test)) return false;
    this.status = { state: "slower", adapter, test };
    return true;
  }

  /** Starts the GPU worker. The setting can change while the GPU loads: the first-use test runs when the load began or
   *  ended under Auto, and no test is stored. */
  private async start(testFor: GpuTestFor, beganUnderAuto: boolean) {
    this.starting = true;
    this.status = { state: "loading" };
    const gpu = new GpuEngines();
    let refused: Error | null;
    try {
      refused = await startGpu(gpu, this.manifest, testFor.network, this.pool);
    } catch (e) {
      this.failStart(gpu, e);
      return;
    } finally {
      this.starting = false;
    }
    if (this.ended || this.mode === "off") { gpu.terminate(); return; } // another pool, or the GPU turned off meanwhile
    if (refused) { this.failStart(gpu, refused); return; }
    const adapter = testFor.adapter, stored = loadGpuTest(testFor);
    if (this.keepOffIfSlower(adapter, stored)) { gpu.terminate(); return; } // On turned to Auto meanwhile
    // The pool released its idle engines while the GPU loaded, and ended this one too: the next backlog starts another.
    if (!this.pool.addGpu(gpu)) return this.follow();
    this.measuring = null; // the test of an earlier GPU ended when that GPU left the pool
    if (stored || !(beganUnderAuto || this.mode === "auto")) {
      this.status = { state: "on", adapter, test: stored };
      return;
    }
    // The line says whether the test measures now or waits for searches. The pool tells it at once, then at each change,
    // until the test ends or the GPU leaves the pool.
    const speed = await this.pool.measureGpu(TEST_SECONDS, measuring => {
      if (this.ended) return;
      this.measuring = measuring;
      this.inUse(adapter, null);
    });
    this.measuring = null;
    const test = { gpu: Math.round(speed.gpu), cpu: Math.round(speed.cpu), at: new Date().toISOString() };
    saveGpuTest(testFor, test);
    // The GPU against a worker, by the GPU's maker and kind (design 17): whether the GPU pays off on visitors'
    // machines.
    this.tracker.track("gpu_test", { gpu_outcome: gpuFaster(test) ? "faster" : "slower", gpu_ratio: Math.round((10 * test.gpu) / Math.max(1, test.cpu)) / 10,
                        gpu: adapter, network: this.tracker.networkName(testFor.network) });
    if (this.ended) return;
    if (this.mode === "on" || gpuFaster(test)) this.status = { state: "on", adapter, test };
    else { this.pool.dropGpu(); this.status = { state: "slower", adapter, test }; }
  }

  /** The GPU did not start, or its module is of another search: it ends, and stays off until the setting changes. */
  private failStart(gpu: GpuEngines, error: unknown) {
    gpu.terminate();
    this.keptOff = { state: "failed" };
    this.fail(this.keptOff, error);
  }

  /** A search failed on the running GPU (a lost device, its worker ended), and it left the pool. After an idle release
   *  the next backlog starts it again, until it is lost GPU_LOSSES times. */
  private lose(error: unknown) {
    const again = ++this.losses < GPU_LOSSES, status: GpuStatus = { state: "lost", again };
    if (!again) this.keptOff = status;
    this.fail(status, error);
  }

  /** The GPU failed: the line says how, and the error goes into the error report only. Its message is the code's, and
   *  the workers do the searches without the GPU. When the setting or the stored test turned the GPU off while it
   *  loaded, the line stays as it is: the GPU is off for that reason. */
  private fail(status: GpuStatus, error: unknown) {
    if (this.ended) return;
    if (this.status.state !== "off" && this.status.state !== "slower") this.status = status;
    this.tracker.engineError(error, "gpu");
  }

  /** Ends the control: another pool took over, or the page closed. A GPU still loading then ends when it is ready. */
  end() {
    this.ended = true;
    this.pool.onBacklog = null;
    this.pool.onGpuLost = null;
    this.pool.onRelease = null;
  }
}
