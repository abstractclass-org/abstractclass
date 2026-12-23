// A pool of engine workers (docs/design/02-static-site.md: one module instance a worker, different positions a worker).
// Work waits in one queue, and a free worker takes the most urgent task: the position on screen before the review's
// stages, and the label stage before the sweep of the whole game (KaTrain's priorities, core/engine.py). A task that can
// stop (a search in slices) gives way: when a more urgent task finds no free worker, the least urgent such task is
// stopped and waits in the queue again. The pool can grow or shrink while it works (the engine settings, design 09).
//
// The GPU module's engines (gpuClient.ts) join the pool as more search engines, a slot each (design 15). The GPU
// gains by many searches at once, whose evaluations go to it together, and each of its searches runs slower than a CPU
// worker's. So a task takes a free CPU worker first, and a free GPU slot when no CPU worker is free. A task that needs
// the CPU module (`cpu`: a field that the GPU module refuses, such as the weak walls) waits for a CPU worker.
//
// A CPU worker can fail for good (it ran out of memory, or a trap broke its module): its channel keeps the failure, and
// each later request on it fails at once (channel.ts). The pool tells it by that kept failure (EngineWorker.failed),
// not by the task's error: a search that fails on a live worker leaves the worker in the pool. A trap leaves the
// module usable as a rule, and a broken module cannot be told from the trap alone, so a search worker fails for good
// when it threw on two requests in a row (searchWorker). The pool ends a worker that failed, starts another in its
// place, and runs the task that failed on it once more. A worker started in place of one that failed is not replaced
// in its turn until a task has ended on it: a worker that dies at each start ends the replacements, and the pool goes
// on without it (replace).
import { EngineError, EngineWorker, modelOf, moduleOf, Stopped, type Manifest, type Timed } from "./client.ts";
import type { GpuEngines } from "./gpuClient.ts";
import type { AnalysisQuery, AnalysisReply, ModelInfo, VersionReply } from "./protocol.ts";

/** What searches: a CPU worker, or an engine of the GPU worker. A search in slices ends at the end of the slice in which
 *  its time limit `maxMs` passes (channel.ts, searchInSlices). */
export interface SearchEngine {
  readonly kind: "cpu" | "gpu";
  analyse(q: AnalysisQuery, onPartial?: (r: AnalysisReply, ms: number) => void,
          maxMs?: number): { done: Promise<Timed<AnalysisReply>>; stop: () => void };
  terminate(): void;
}

/** A task's work. It gets a search engine, and can name how to stop its work early (`onStop`). */
export type Work<T> = (engine: SearchEngine, onStop: (stop: () => void) => void) => Promise<T>;

/** Half the machine's cores, from 1 to 8: one module instance a worker, and room left for the page. On a laptop of 12
 *  cores each worker kept 86% of one worker's speed up to 8 (decisions/engine.md, "Speed on a laptop"). */
export const defaultPoolSize = () => Math.max(1, Math.min(8, Math.floor((navigator.hardwareConcurrency || 2) / 2)));

/** How long a pool that releases its engines when idle (releaseWhenIdle) waits, with no task, before it ends them: in a
 *  tab in view, and in a hidden tab. A search worker holds its module and network for as long as it lives (about 90 MB
 *  with HedgeFund 0.1 Lite, 240 MB with HedgeFund 0.1: docs/decisions/engine.md, "A review's memory"), and a finished
 *  review needs none of them until the player searches again. */
export const IDLE_RELEASE_MS = { shown: 60_000, hidden: 15_000 };

/** A search worker of the pool. It fails for good when it threw on two requests in a row (a trap of its module, then
 *  another error: channel.ts, failsAfterErrors), and the pool replaces it then (replace). The engine's error replies
 *  do not count, and a reply between two errors starts the count again (abscls-exbk). */
const searchWorker = () => new EngineWorker({ failsAfterErrors: 2 });

/** The rejection of a task that was cancelled before it ran. */
export class Cancelled extends Error {
  constructor() { super("cancelled"); }
}

interface Task {
  priority: number;
  tag: string;
  work: Work<unknown>;
  resolve: (value: unknown) => void;
  reject: (error: unknown) => void;
  cpu?: boolean; // only a CPU worker takes it
  stop?: () => void; // while it runs, when it can stop
  stopped?: boolean; // stopped to give way: it runs again later
  rerun?: boolean; // it failed on a CPU worker that failed for good, and runs once more
  engine?: SearchEngine; // while it runs
  ended?: TaskEnd; // how it ended, once it has
  lost?: unknown[]; // the failures of the CPU workers that failed for good under it, told once it ends (onWorkerLost)
}

/** How a task ended: its work's result, its failure, or its end by the page: cancelled while it waited (Cancelled), or
 *  its worker ended by terminate (Stopped). */
export type TaskEnd = "succeeded" | "failed" | "cancelled";

/** How a task that rejected with `error` ended. */
const endOf = (error: unknown): TaskEnd =>
  error instanceof Cancelled || error instanceof Stopped ? "cancelled" : "failed";

export class EnginePool {
  readonly engines: EngineWorker[];
  version: VersionReply | null = null;
  search: string | null = null; // the engine's search (request 17), which keys the stored results
  model: ModelInfo | null = null;
  private free: SearchEngine[] = [];
  private queue: Task[] = [];
  private running = new Set<Task>();
  private retiring = new Set<SearchEngine>(); // engines removed while busy: they end when their task ends
  private gpu: GpuEngines | null = null; // the GPU worker, while its engines are in the pool
  private sampler: ReturnType<typeof setInterval> | undefined; // samples the GPU's evaluations while its test runs
  /** The searches' speed, for the GPU's first-use test (measureGpu). */
  private readonly speed = new SpeedMeter();
  /** Called when the GPU fails (a lost device, its worker ended): the pool drops it, and its tasks run again on the CPU
   *  workers. */
  onGpuLost: ((error: unknown) => void) | null = null;
  /** Called once for each CPU worker that failed for good, with its failure. A worker that failed after it loaded gives
   *  how the task that ran on it ended, when it has ended (workerLost). A worker that failed as it started after the
   *  pool's start gives null: no task ran on it (startWorker). A failure in the pool's start fails start(). */
  onWorkerLost: ((error: unknown, rerun: TaskEnd | null) => void) | null = null;
  /** Called when tasks wait and no engine is free: the GPU starts then (design 15). */
  onBacklog: (() => void) | null = null;
  private load: ((e: EngineWorker) => Promise<void>) | null = null; // starts a search worker: the module, then the network
  private loading = 0; // the search workers that load now: each takes a task once it has loaded
  // The workers started in place of workers that failed, until a task ends on them: one that fails too is not replaced
  // (replace).
  private replacements = new Set<SearchEngine>();
  // The failure of the last search worker that the pool dropped. When no search worker is left, the tasks that no
  // engine can take fail with it (strand).
  private lost: unknown = null;
  // The release of idle engines (releaseWhenIdle): the search workers wanted, whether they are released now, and the
  // timer that releases them.
  private size: number;
  private released = false;
  private idleRelease: { shown: number; hidden: number } | null = null;
  private idleTimer: ReturnType<typeof setTimeout> | undefined;
  private onVisibility = () => this.scheduleRelease();
  /** Called when the idle engines are released: the GPU's control starts the GPU again at the next backlog. */
  onRelease: (() => void) | null = null;
  // A worker for the rules alone (describe, play): it loads no network and runs no search, so a rules call never
  // waits behind a search (a worker takes one request at a time). The board's rules, an engine line's cuts and a
  // player's own moves need answers at once. A page can start it before the pool (EngineSession.startRules): the pool
  // then takes it, and its start runs once (EngineWorker.init).
  private rulesWorker: EngineWorker;

  constructor(size: number, rules = new EngineWorker()) {
    this.size = size;
    this.rulesWorker = rules;
    this.engines = Array.from({ length: size }, searchWorker);
  }

  /** Starts the module in every worker, then loads the network in the search workers. `onRules` runs once the rules
   *  work, without waiting for a network. A network that fails first fails the start only once the rules answered and
   *  `onRules` began: the page can go on with that work and another network (EngineSession.start). */
  async start(manifest: Manifest, modelId: string, onRules?: () => Promise<void>) {
    const module = moduleOf(manifest);
    const model = modelOf(manifest, modelId);
    if (!module || !model) throw new Error(`the manifest lacks the module or the network ${modelId}`);
    const load = this.load = async (e: EngineWorker) => {
      this.loading++;
      try {
        await e.init(manifest);
        this.model = (await e.loadModel(model)).reply.model;
      } finally {
        this.loading--;
      }
      if (!this.engines.includes(e)) { // removed while it loaded
        this.retiring.delete(e);
        e.terminate();
        return;
      }
      this.free.push(e);
      this.dispatch();
    };
    const rules = this.rulesWorker.init(manifest);
    await Promise.all([
      (async () => {
        this.version = (await rules).reply;
        this.search = this.version.search;
        await onRules?.();
      })(),
      ...this.engines.map(e => load(e).catch(async error => {
        await rules;
        throw error;
      })),
    ]);
  }

  /** The worker for rules calls (describe, play). They work before the network loads. */
  get rules(): EngineWorker { return this.rulesWorker; }

  /** Runs `work` on the next free worker, by priority (higher first, then first come). Engines released when idle start
   *  again first. A task that the pool stops to give way (onStop) runs its work again later, as does a task whose GPU
   *  was lost: the promise settles with the work's last run, and the earlier runs' results are dropped. `cpu`: only a
   *  CPU worker runs it, for a field that the GPU module refuses. */
  run<T>(priority: number, tag: string, work: Work<T>, { cpu = false } = {}): Promise<T> {
    clearTimeout(this.idleTimer);
    if (this.released) { this.released = false; this.resize(this.size); }
    return new Promise<T>((resolve, reject) => {
      const task: Task = { priority, tag, work: work as Work<unknown>, cpu,
        resolve: value => { this.taskEnded(task, "succeeded"); resolve(value as T); },
        reject: error => { this.taskEnded(task, endOf(error)); reject(error); } };
      this.enqueue(task);
      this.dispatch();
      this.giveWay();
    });
  }

  /** Drops the waiting tasks whose tag matches: their promises reject with Cancelled. Running tasks finish. */
  cancel(match: (tag: string) => boolean) {
    const dropped = this.queue.filter(t => match(t.tag));
    this.queue = this.queue.filter(t => !match(t.tag));
    for (const t of dropped) t.reject(new Cancelled());
    this.scheduleRelease();
  }

  /** Adds search workers or removes them, to `size`. A new worker takes work once it has loaded the network. A removed
   *  worker ends at once when it is free, or when its task ends. Call after start(). */
  resize(size: number) {
    this.size = size;
    if (this.released) return; // they start at this size with the next task
    while (this.engines.length < size) {
      const e = searchWorker();
      this.engines.push(e);
      this.startWorker(e);
    }
    while (this.engines.length > Math.max(1, size)) {
      const e = this.engines.pop()!;
      const k = this.free.indexOf(e);
      if (k >= 0) {
        this.free.splice(k, 1);
        this.replacements.delete(e);
        e.terminate();
      } else this.retiring.add(e); // busy, or still loading (it ends when it has loaded)
    }
  }

  /** Adds the GPU worker's engines, started (gpuClient.ts), to the pool's search engines, and gives true. A pool that
   *  released its idle engines holds none: a GPU worker that loaded meanwhile ends here, and the call gives false. */
  addGpu(gpu: GpuEngines): boolean {
    if (this.released) { gpu.terminate(); return false; }
    this.dropGpu();
    this.gpu = gpu;
    this.speed.gpuReset();
    this.free.push(...gpu.slots);
    this.dispatch();
    return true;
  }

  /** Takes the GPU out of the pool: its worker ends at once, and its unfinished searches run again on the CPU workers.
   *  Each of them runs slower on the GPU than a new search on a CPU worker would (design 15), so none is waited for. */
  dropGpu() {
    const gpu = this.gpu;
    if (!gpu) return;
    this.gpu = null;
    clearInterval(this.sampler);
    this.speed.abandon(); // its first-use test, if one runs, never ends (measureGpu)
    gpu.terminate(); // its searches reject, and gpuLost puts their tasks back in the queue
    for (const e of this.free.filter(e => e.kind === "gpu")) e.terminate();
    this.free = this.free.filter(e => e.kind !== "gpu");
    for (const t of this.running) if (t.engine?.kind === "gpu") this.retiring.add(t.engine);
  }

  /** Whether the GPU's engines are in the pool. */
  get hasGpu(): boolean { return this.gpu !== null; }

  /** A CPU worker's visits a second over the searches that ended so far, or null before one ends: the machine's speed,
   *  which the review reports when it ends (design 17). */
  get workerSpeed(): number | null { return this.speed.cpuRate; }

  /** The GPU's first-use test (@abstractclass/analysis/gpu.svelte.ts): a CPU worker's visits a second and the GPU
   *  worker's evaluations a second, once each has searched for `seconds`. The GPU's count is sampled once a second,
   *  only while the test runs. `onMeasuring` hears whether the test's seconds grow now (SpeedMeter.measured). It never
   *  resolves when the GPU leaves the pool first, and `onMeasuring` then hears nothing more. */
  measureGpu(seconds: number, onMeasuring?: (measuring: boolean) => void): Promise<{ cpu: number; gpu: number }> {
    const gpu = this.gpu;
    if (!gpu) return new Promise(() => {});
    clearInterval(this.sampler);
    this.sampler = setInterval(() => {
      gpu.evaluations().then(n => { if (this.gpu === gpu) this.speed.gpuSample(n); }, () => {});
    }, 1000);
    return this.speed.measured(seconds, onMeasuring).finally(() => clearInterval(this.sampler));
  }

  /** More tasks wait than the engines can take: none is free, and the workers that load now take one each. After an
   *  idle release, the workers that start again take the next search, so one search starts no GPU. */
  get backlogged(): boolean { return this.free.length === 0 && this.queue.length > this.loading; }

  /** No task waits or runs. */
  private get idle(): boolean { return !this.queue.length && !this.running.size; }

  /** The tasks that wait in the queue for an engine. While one waits, no engine is free: each takes a task as it frees
   *  (dispatch). */
  get waiting(): number { return this.queue.length; }

  /** Ends the search workers and the GPU worker when no task has run for a while (IDLE_RELEASE_MS, shorter in a hidden
   *  tab), and starts them again with the next task: an open tab then holds their memory only while it searches. The
   *  rules worker stays, so the board answers at once. The page keeps the network's checked file (client.ts,
   *  checked), so the workers start again with no new fetch or check. Call after start(). */
  releaseWhenIdle(ms = IDLE_RELEASE_MS) {
    this.idleRelease = ms;
    document.addEventListener("visibilitychange", this.onVisibility);
    this.scheduleRelease();
  }

  /** Starts the idle timer when no task waits or runs, with the delay for the tab's state now. */
  private scheduleRelease() {
    clearTimeout(this.idleTimer);
    if (!this.idleRelease || this.released || !this.idle) return;
    const ms = document.visibilityState === "hidden" ? this.idleRelease.hidden : this.idleRelease.shown;
    this.idleTimer = setTimeout(() => this.release(), ms);
  }

  /** Ends the search engines while nothing runs: a worker still loading ends when it has loaded (load), the GPU's worker
   *  at once (dropGpu), or when it has loaded (addGpu). */
  private release() {
    if (!this.idle) return;
    this.released = true;
    for (const e of this.engines) if (this.free.includes(e)) e.terminate(); else this.retiring.add(e);
    this.engines.length = 0;
    this.replacements.clear(); // the next start's workers are new
    this.free = this.free.filter(e => e.kind === "gpu");
    this.dropGpu();
    this.onRelease?.();
  }

  /** Stops all searching: the waiting tasks are dropped (Cancelled), and the running tasks that can stop end now. A
   *  search not in slices finishes its few visits. */
  halt() {
    this.cancel(() => true);
    for (const t of this.running) if (t.stop && !t.stopped) t.stop();
  }

  /** Whether `engine` can run `task`: a task for the CPU alone runs on a CPU worker only. */
  private static takes(engine: SearchEngine | undefined, task: Task) {
    return !task.cpu || engine?.kind === "cpu";
  }

  private enqueue(task: Task) {
    this.queue.push(task);
    this.queue.sort((a, b) => b.priority - a.priority);
  }

  /** Loads a search worker that the pool added after its start: in place of one that failed, by resize, or again after
   *  the idle release. A worker that cannot start is dropped, and the page hears of it, unless the pool ended it. */
  private startWorker(e: EngineWorker) {
    this.load?.(e).catch(error => {
      if (!(error instanceof Stopped)) this.onWorkerLost?.(error, null);
      this.drop(e, error);
    });
  }

  /** Takes the search worker `e` out of the pool and ends it, for `failure`. */
  private drop(e: EngineWorker, failure: unknown) {
    const k = this.engines.indexOf(e);
    if (k >= 0) this.engines.splice(k, 1);
    this.retiring.delete(e);
    this.replacements.delete(e);
    e.terminate();
    this.lost = failure;
    this.dispatch(); // the tasks that no engine is left for fail (strand)
  }

  /** A task has ended, `end`: the page hears of each CPU worker that failed for good under it (onWorkerLost), once. */
  private taskEnded(task: Task, end: TaskEnd) {
    task.ended = end;
    for (const failure of task.lost ?? []) this.onWorkerLost?.(failure, end);
    task.lost = undefined; // a task that terminate() ended can still reject (strand)
  }

  /** A CPU worker failed for good under `task`, with `failure`. The page hears of it when the task has ended
   *  (onWorkerLost). */
  private workerLost(failure: unknown, task: Task) {
    if (task.ended) this.onWorkerLost?.(failure, task.ended);
    else (task.lost ??= []).push(failure);
  }

  /** Ends the CPU worker `dead`, whose worker failed for good, and starts another in its place, which takes work once
   *  it has loaded. A worker that was itself started in place of one that failed, and on which no task has ended, is
   *  dropped instead: a worker that dies at each start (a network too large for the tab's memory) does not start
   *  again and again. The pool then goes on with fewer workers, and the tasks that fail on them fail as an engine's
   *  failure does (the panel's "Engine error"). */
  private replace(dead: EngineWorker) {
    const k = this.engines.indexOf(dead);
    if (this.replacements.has(dead) || k < 0) { this.drop(dead, dead.failed); return; }
    dead.terminate();
    const e = searchWorker();
    this.engines[k] = e;
    this.replacements.add(e);
    this.startWorker(e);
  }

  /** When no search worker is left, after one failed: the waiting tasks that no engine can take fail with its failure,
   *  as a task does when its search fails. A task for the CPU alone takes no GPU slot. */
  private strand() {
    if (this.lost === null || this.engines.length) return;
    const stranded = this.queue.filter(t => t.cpu || !this.gpu);
    if (!stranded.length) return;
    this.queue = this.queue.filter(t => !stranded.includes(t));
    for (const t of stranded) t.reject(this.lost);
    this.scheduleRelease();
  }

  /** `engine` when it is a CPU worker that failed for good, or null: a GPU slot, and a CPU worker that lives. */
  private static dead(engine: SearchEngine): EngineWorker | null {
    return engine instanceof EngineWorker && engine.failed ? engine : null;
  }

  private dispatch() {
    this.strand();
    while (this.free.length && this.queue.length) {
      const k = Math.max(0, this.free.findIndex(e => e.kind === "cpu")); // a CPU worker first
      const t = this.queue.findIndex(q => EnginePool.takes(this.free[k], q)); // the most urgent that it can take
      if (t < 0) break;
      const engine = this.free.splice(k, 1)[0], task = this.queue.splice(t, 1)[0];
      task.engine = engine;
      this.running.add(task);
      task.work(this.speed.watch(engine), stop => { task.stop = stop; })
        .then(value => {
          if (task.stopped) this.requeue(task); else task.resolve(value);
        }, error => {
          if (task.stopped) this.requeue(task);
          else if (engine.kind === "gpu" && !(error instanceof EngineError)) this.gpuLost(task, error);
          else if (EnginePool.dead(engine) && !task.rerun) { task.rerun = true; this.requeue(task); }
          else task.reject(error);
        })
        .finally(() => {
          this.running.delete(task);
          task.stop = undefined;
          task.engine = undefined;
          const dead = EnginePool.dead(engine);
          if (dead) this.workerLost(dead.failed, task); // before replace: its drop can end the task (strand)
          if (this.retiring.delete(engine)) engine.terminate();
          else if (dead) this.replace(dead);
          else this.free.push(engine);
          this.replacements.delete(engine); // a task has ended on it
          this.dispatch();
          this.scheduleRelease();
        });
    }
    if (this.backlogged) this.onBacklog?.();
  }

  /** A GPU search failed, not by the engine's reply: the GPU leaves the pool, and the task waits for another engine. */
  private gpuLost(task: Task, error: unknown) {
    this.requeue(task);
    if (!this.gpu) return; // dropped already, by an earlier search's failure
    this.dropGpu();
    this.onGpuLost?.(error);
  }

  private requeue(task: Task) {
    task.stopped = false;
    this.enqueue(task);
  }

  /** When the most urgent waiting task finds no free worker, stops the least urgent running task that can stop and is
   *  less urgent than it. Its worker then takes the waiting task, and the stopped task waits to run again. A task for
   *  the CPU alone finds no worker in a free GPU slot, and stops a task on a CPU worker. */
  private giveWay() {
    const first = this.queue[0];
    if (!first || this.free.some(e => EnginePool.takes(e, first))) return;
    const victim = [...this.running]
      .filter(t => t.stop && !t.stopped && t.priority < first.priority && EnginePool.takes(t.engine, first))
      .sort((a, b) => a.priority - b.priority)[0];
    if (!victim) return;
    victim.stopped = true;
    victim.stop!();
  }

  /** Ends every worker. The page hears now of the workers lost under the tasks that still wait: the page ended them. */
  terminate() {
    for (const t of this.queue) this.taskEnded(t, "cancelled");
    clearTimeout(this.idleTimer);
    if (this.idleRelease) document.removeEventListener("visibilitychange", this.onVisibility);
    this.engines.forEach(e => e.terminate());
    this.retiring.forEach(e => e.terminate());
    this.gpu?.terminate();
    clearInterval(this.sampler);
    this.rulesWorker.terminate();
  }
}

/** A wait of SpeedMeter.measured: whether its seconds grow now (null before its first check), and who hears it. */
interface SpeedWait {
  seconds: number;
  resolve: (r: { cpu: number; gpu: number }) => void;
  onMeasuring?: (measuring: boolean) => void;
  measuring: boolean | null;
}

/** The searches' speed, for the GPU's first-use test (@abstractclass/analysis/gpu.svelte.ts): a CPU worker's visits a
 *  second (its searches' visits over their time in the worker), and the GPU worker's network evaluations a second, all
 *  its searches together. The GPU's count comes from samples of its library's own count, about once a second, so that
 *  it counts the work of searches still running: a search on a slow GPU can take minutes. An interval counts while the
 *  GPU's searches run, and the first starts after its first batch, which compiled the GPU's kernels. A visit needs at
 *  most one evaluation (none where the search's cache or another order of edges gives the position), so the comparison
 *  leans to the CPU a little. */
export class SpeedMeter {
  private cpu = { visits: 0, ms: 0 };
  private gpu = { evaluations: 0, ms: 0 };
  private running = { cpu: 0, gpu: 0 }; // the searches that run now, of each kind
  private last: { at: number; evaluations: number } | null = null; // the GPU's last sample, once it has evaluated
  private waiting: SpeedWait[] = [];

  /** The engine, its searches measured. */
  watch(engine: SearchEngine): SearchEngine {
    return {
      kind: engine.kind,
      terminate: () => engine.terminate(),
      analyse: (q, onPartial, maxMs) => {
        const run = engine.analyse(q, onPartial, maxMs);
        this.running[engine.kind]++;
        this.check();
        run.done.then(t => this.ended(engine.kind, t.ms, t.reply.rootInfo.visits), () => this.ended(engine.kind, 0, 0));
        return run;
      },
    };
  }

  private ended(kind: "cpu" | "gpu", ms: number, visits: number) {
    this.running[kind]--;
    if (kind === "cpu") { this.cpu.visits += visits; this.cpu.ms += ms; }
    this.check();
  }

  /** Another GPU worker: its count starts from zero. */
  gpuReset() { this.last = null; }

  /** The GPU left the pool: the waits so far never resolve, so the test that waited does not end twice when the next
   *  GPU's test ends. The counts stay: the next GPU's test goes on from them. */
  abandon() { this.waiting = []; }

  /** A CPU worker's visits a second, over every search that ended, or null before one ends. */
  get cpuRate(): number | null { return this.cpu.ms > 0 ? (1000 * this.cpu.visits) / this.cpu.ms : null; }

  /** A sample of the GPU worker's evaluations so far. */
  gpuSample(evaluations: number) {
    if (evaluations === 0) return; // no batch yet: the first compiles the kernels
    const now = performance.now();
    if (this.last && this.running.gpu > 0 && evaluations >= this.last.evaluations) {
      this.gpu.evaluations += evaluations - this.last.evaluations;
      this.gpu.ms += now - this.last.at;
    }
    this.last = { at: now, evaluations };
    this.check();
  }

  /** Ends each wait whose two kinds have searched for its seconds, and tells each other wait whether its seconds grow
   *  now. */
  private check() {
    for (const w of [...this.waiting]) {
      const ms = w.seconds * 1000, cpuShort = this.cpu.ms < ms, gpuShort = this.gpu.ms < ms;
      if (!cpuShort && !gpuShort) {
        this.waiting.splice(this.waiting.indexOf(w), 1);
        w.resolve({ cpu: (this.cpu.visits / this.cpu.ms) * 1000, gpu: (this.gpu.evaluations / this.gpu.ms) * 1000 });
        continue;
      }
      const measuring = (cpuShort && this.running.cpu > 0) || (gpuShort && this.running.gpu > 0);
      if (measuring !== w.measuring) { w.measuring = measuring; w.onMeasuring?.(measuring); }
    }
  }

  /** A CPU worker's visits a second and the GPU worker's evaluations a second, once each has searched for `seconds`.
   *  It never resolves when the work ends before that. `onMeasuring` hears at once, and then at each change, whether
   *  those seconds grow now: only while a search runs on a kind that has searched for less than `seconds`. The GPU
   *  searches only when no CPU worker is free (EnginePool.dispatch): once the workers have their seconds, a search on a
   *  worker alone adds none.
   *  After abandon(), the wait never resolves, and `onMeasuring` hears nothing more. */
  measured(seconds: number, onMeasuring?: (measuring: boolean) => void): Promise<{ cpu: number; gpu: number }> {
    return new Promise(resolve => {
      this.waiting.push({ seconds, resolve, onMeasuring, measuring: null });
      this.check();
    });
  }
}
