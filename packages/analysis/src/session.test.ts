// Checks the session's change of network while a review starts its pool (EngineSession.start): on a review snapshot's Review
// again, before the review's analysis shows, and while its first network loads. The network chosen is the one that
// searches the review, the session names it (the game's mark, markReviewed, reads it), no other analysis searches,
// and the GPU's control goes to that network's pool alone. Run: npm test.
import { afterEach, beforeEach, mock, test, type TestContext } from "node:test";
import assert from "node:assert/strict";
import "./testing/svelteModules.ts";
import type { EnginePool, TaskEnd, Work } from "@abstractclass/engine/pool.ts";
import { Stopped, type Manifest } from "@abstractclass/engine/client.ts";
import type { PositionQuery } from "@abstractclass/engine/protocol.ts";
import { reply, wordRules, words, type Words } from "./testing/game.ts";
import { readAnalysisKey } from "./cache.ts";
import { boardChoice, changeOwn, reviewChoice } from "./settings.ts";
import type { EngineSettings, GpuMode, OwnSettings } from "./settings.ts";
import type { GameSettings } from "./games.ts";
import { STORES } from "@abstractclass/storage/db.ts";
import { memoryDb } from "@abstractclass/storage/memoryDb.ts";

const store = memoryDb(queueMicrotask); // its transactions complete in microtasks: the tests mock setTimeout

const { GameAnalysis } = await import("./analysis.svelte.ts");
const { GpuControl } = await import("./gpu.svelte.ts");
const { TestPage } = await import("./testing/page.svelte.ts");
type Analysis = InstanceType<typeof GameAnalysis<Words>>;

const MOVES = ["a", "b", "c"]; // a game of the test game (testing/game.ts)
const MANIFEST: Manifest = { artifacts: [] }; // the test's pools read none of it

/** A pool in EnginePool's place. Its rules work at once, and its network loads when the test says (`load`), or fails
 *  (`fail`). Each engine search waits for the test (`searches`, which end it). It keeps what the session asked of it:
 *  its release when idle, its end, its number of workers (`size`), and the GPU's control (gpu.svelte.ts, GpuControl),
 *  which sets its `onGpuLost`. */
class FakePool {
  size: number;
  readonly search = "test";
  model: { sha256: string } | null = null;
  searches: (() => void)[] = [];
  asked: string[] = []; // each search's task tag and its position's moves, in the order that they came
  released = false;
  terminated = false;
  gpuDrops = 0; // the times that the GPU's control took the GPU out of the pool
  onGpuLost: ((error: unknown) => void) | null = null;
  onWorkerLost: ((error: unknown, rerun: TaskEnd | null) => void) | null = null; // the session sets it (#newPool)
  private sha: (network: string) => string;
  private rulesWorker: Promise<void> | undefined;
  private loaded: Promise<void>;
  private settle!: { load(): void; fail(e: Error): void };

  /** A pool of `size` search workers. A network's SHA-256 is `sha` of its id. `rulesWorker` settles as the rules
   *  worker starts or fails: with none, the rules work at once. */
  constructor(size: number, sha: (network: string) => string, rulesWorker?: Promise<void>) {
    this.size = size;
    this.sha = sha;
    this.rulesWorker = rulesWorker;
    this.loaded = new Promise((load, fail) => { this.settle = { load, fail }; });
  }

  async start(_manifest: Manifest, network: string, onRules?: () => Promise<void>) {
    await Promise.all([
      this.rulesWorker ? this.rulesWorker.then(onRules) : onRules?.(),
      this.size ? this.loaded.then(() => { this.model = { sha256: this.sha(network) }; }) : undefined,
    ]);
  }
  load() { this.settle.load(); }
  fail(e: Error) { this.settle.fail(e); }

  /** The rules, until the pool ends: a question after it fails, as its worker's does (channel.ts, Stopped). */
  readonly rules = { describeGame: async (q: PositionQuery) => {
    if (this.terminated) throw new Error("the engine worker ended");
    return wordRules.describeGame(q);
  } };
  private engine = (tag: string) => ({
    analyse: (query: { maxVisits: number; moves: string[] }) => {
      this.asked.push([tag, ...query.moves].join(" "));
      let end!: () => void;
      const done = new Promise(resolve => { end = () => resolve({ reply: reply(query.maxVisits) }); });
      this.searches.push(end);
      return { done, stop() {} };
    },
  });
  run<T>(_priority: number, tag: string, work: Work<T>): Promise<T> {
    return work(this.engine(tag) as never, () => {});
  }
  readonly waiting = 0; // each task runs at once
  cancel() {}
  halt() {}
  dropGpu() { this.gpuDrops++; }
  resize(size: number) { this.size = size; }
  releaseWhenIdle() { this.released = true; }
  terminate() { this.terminated = true; }
}

const asPool = (p: FakePool) => p as unknown as EnginePool;

/** Lets the promises and the tasks in flight settle: the rules' answers, and the store's reads and writes. */
const turns = async () => { for (let k = 0; k < 20; k++) await new Promise(resolve => setImmediate(resolve)); };

let pages = 0;
/** A page whose settings name the network n1, with the manifest read, and the pools that its session makes. Each page's
 *  networks have SHA-256s of their own (`sha`): the store's results outlive a test. `written` gives the networks of
 *  the page's results written to the store, by their SHA-256. `errors` keeps the engine's failures that the session
 *  reported to the analytics: each one's message, kind and parameters. `rulesWorker` is each pool's (FakePool). */
function page(rulesWorker?: Promise<void>) {
  const pools: FakePool[] = [], n = ++pages, sha = (network: string) => `${network}p${n}`;
  const errors: [string, string, unknown][] = [];
  const p = new TestPage("n1", size => {
    const pool = new FakePool(size, sha, rulesWorker);
    pools.push(pool);
    return asPool(pool);
  }, { track: () => {}, networkName: id => id,
       engineError: (e, kind, params) => errors.push([(e as Error).message, kind, params]) });
  p.session.manifest = MANIFEST;
  const written = () => new Set(store.puts(STORES.analysis).map(k => readAnalysisKey(String(k)).model).filter(m => m.endsWith(`p${n}`)));
  return { page: p, pools, sha, written, errors };
}

/** A review by an earlier engine shown as it was (design 20): the rules alone, no network, as the review's page opens
 *  it (openSnapshot). */
async function openSnapshot(p: InstanceType<typeof TestPage>): Promise<Analysis> {
  const rules = new FakePool(0, network => network);
  await rules.start(MANIFEST, p.settings.network);
  const g = new GameAnalysis(words, asPool(rules), MOVES, "g");
  await g.start();
  p.session.pool = asPool(rules);
  p.session.network = p.settings.network;
  p.show(g, true);
  return g;
}

/** The review's start, as the review's page runs it (startReview): the analysis shows once the rules work and `shown`
 *  settles (the page's reads of the store), with the changes made on the old board meanwhile. The page's start work
 *  (`started` counts it) and its first sweep run once the session answers the analysis. */
function startReview(p: InstanceType<typeof TestPage>, shown = Promise.resolve()) {
  let made: Analysis | null = null, started = 0;
  const answered = p.session.start(pool => (made = new GameAnalysis(words, pool, MOVES, "g")), async g => {
    await g.start();
    await shown;
    if (p.game) await g.takeFrom(p.game);
    p.show(g);
  }).then(g => {
    if (g) {
      started++;
      void p.session.sweep(g);
    }
    return g;
  });
  return { answered, made: () => made!, started: () => started };
}

beforeEach(() => mock.timers.enable({ apis: ["setTimeout"] }));
afterEach(() => { mock.timers.reset(); store.release(); });

test("a network chosen while the review starts its pool searches the review, and the session names it", async () => {
  // On a review snapshot's Review again, or on the review's first start: before the review's analysis shows. Either pool's
  // network can load first.
  for (const snapshot of [true, false]) for (const firstLoads of [true, false]) {
    const at = `${snapshot ? "Review again" : "the first start"}, the ${firstLoads ? "first" : "next"} pool loaded first`;
    const { page: p, pools, sha, written } = page();
    const shown = snapshot ? await openSnapshot(p) : null;
    if (shown) p.reviewAgain();
    const review = startReview(p);
    p.choose("n2"); // the review's analysis does not show yet
    await turns();
    const g = review.made();
    assert.equal(p.game, g, at);
    assert.equal(pools.length, 2, at); // the first pool, with n1, and the next, with n2
    const [first, next] = pools;
    for (const pool of firstLoads ? [first, next] : [next, first]) {
      pool.load();
      await turns();
    }
    // The page's start work runs once, whichever network loads first: the session answers the analysis shown.
    assert.equal(await review.answered, g, at);
    assert.equal(review.started(), 1, at);
    // The review snapshot's analysis searches nothing. The review's searches every position, and the position on screen, with
    // n2 alone.
    assert.deepEqual([shown?.engineReady ?? false, g.engineReady], [false, true], at);
    assert.deepEqual([first.searches.length, next.searches.length], [0, g.passCount + 1], at);
    assert.deepEqual([p.session.pool, p.session.network], [asPool(next), "n2"], at);
    for (const end of next.searches) end();
    await turns();
    assert.deepEqual(written(), new Set([sha("n2")]), at);
    p.end();
  }
});

test("a network chosen after the review shows, while the first network loads: the start work runs once", async () => {
  // Either network can load first: the chosen one, for example, from the browser's cache. The page's start work runs
  // once, with the analysis shown, and the next pool's sweep alone searches the positions.
  for (const firstLoads of [true, false]) {
    const at = `the ${firstLoads ? "first" : "next"} pool loaded first`;
    const { page: p, pools } = page();
    const review = startReview(p);
    await turns();
    const g = review.made();
    p.choose("n2");
    await turns();
    const [first, next] = pools;
    for (const pool of firstLoads ? [first, next] : [next, first]) {
      pool.load();
      await turns();
    }
    assert.equal(await review.answered, g, at);
    assert.equal(review.started(), 1, at);
    assert.deepEqual([first.searches.length, next.searches.length], [0, g.passCount + 1], at);
    assert.deepEqual([p.session.pool, p.session.network, g.engineReady], [asPool(next), "n2", true], at);
    p.end();
  }
});

test("the network chosen loads while the first still loads: the start answers as the next pool takes over", async () => {
  // The first network's download goes on after its pool ends. The page's start work must not wait for it: the next
  // pool's sweep could end the review first, and the page would count the review as done before it opened.
  const { page: p, pools } = page();
  const review = startReview(p);
  await turns();
  const g = review.made();
  p.choose("n2");
  await turns();
  const [first, next] = pools;
  next.load();
  await turns();
  assert.equal(review.started(), 1); // the first network still loads
  assert.equal(await review.answered, g);
  assert.deepEqual([first.terminated, first.searches.length, next.searches.length], [true, 0, g.passCount + 1]);
  assert.equal(g.analysis.filter(Boolean).length, 0); // no search has ended: the start work came first
  first.load();
  await turns();
  assert.equal(review.started(), 1);
  assert.deepEqual([p.session.pool, p.session.network, first.released], [asPool(next), "n2", false]);
  p.end();
});

test("another network chosen, then the first again, while the first loads: only the last pool sweeps", async () => {
  // A third pool loads the first network again, and sweeps the analysis once it takes over. The first pool's start
  // answers on the settings' network, but the page's sweep must not search too, even when it comes after the takeover
  // (the Analysis board waits for its own reads between the two).
  const { page: p, pools } = page();
  let sweep!: () => void;
  const swept = new Promise<void>(resolve => (sweep = resolve));
  let made: Analysis | null = null;
  const answered = p.session.start(pool => (made = new GameAnalysis(words, pool, MOVES, "g")), async g => {
    await g.start();
    p.show(g);
  }).then(async g => {
    await swept;
    if (g) void p.session.sweep(g);
    return g;
  });
  await turns();
  p.choose("n2");
  await turns();
  p.choose("n1");
  await turns();
  const [first, , last] = pools;
  first.load();
  await turns();
  last.load();
  await turns();
  sweep(); // the page's sweep, after the third pool's
  await turns();
  assert.equal(await answered, made);
  assert.deepEqual([first.searches.length, last.searches.length], [0, made!.passCount + 1]);
  assert.deepEqual([p.session.pool, p.session.network], [asPool(last), "n1"]);
  assert.deepEqual([first.onGpuLost, typeof last.onGpuLost], [null, "function"]); // the GPU joins the last pool alone
  p.end();
});

test("a network chosen while the first network loads: the GPU's control goes to the next pool alone", async () => {
  const { page: p, pools } = page();
  const review = startReview(p);
  await turns();
  const g = review.made();
  assert.equal(p.game, g); // the review shows, from the rules
  p.choose("n2");
  const [first, next] = pools;
  first.load();
  await turns();
  assert.equal(await review.answered, g);
  // The first pool releases its engines when idle, as before: they do not stay when the next network fails to load.
  assert.deepEqual([p.session.gpu, first.onGpuLost, first.released], [null, null, true]);
  next.load();
  await turns();
  assert.notEqual(next.onGpuLost, null); // the GPU's control is the next pool's
  assert.deepEqual([first.searches.length, next.searches.length, first.terminated], [0, g.passCount + 1, true]);
  assert.equal(p.session.network, "n2");
  p.end();
});

test("the first network failing to load after another was chosen is no error: the other takes over", async () => {
  const { page: p, pools } = page();
  const review = startReview(p);
  await turns();
  const g = review.made();
  p.choose("n2");
  const [first, next] = pools;
  first.fail(new Error("n1 did not load"));
  await turns();
  assert.equal(await review.answered, g);
  next.load();
  await turns();
  assert.deepEqual([p.session.error, p.session.network, g.engineReady], ["", "n2", true]);
  assert.deepEqual([first.searches.length, next.searches.length], [0, g.passCount + 1]);
  p.end();
});

test("a failure of the network chosen shows: the analysis goes back to the network that it used before", async () => {
  const { page: p, pools, errors } = page();
  const review = startReview(p);
  await turns();
  const g = review.made(), [first] = pools;
  first.load();
  await turns();
  assert.equal(await review.answered, g);
  const swept = first.searches.length; // the review's sweep and the position on screen, on n1
  assert.equal(swept, g.passCount + 1);
  for (const end of first.searches) end(); // n1's results, in the store
  await turns();
  assert.equal(g.analysis.filter(Boolean).length, g.passCount);
  const before = first.searches.length; // the label stage's searches too, which wait
  p.choose("n2");
  const next = pools[1];
  assert.deepEqual([p.session.network, g.engineReady, g.analysis.filter(Boolean).length], ["n2", false, 0]);
  next.fail(new Error("n2 did not load"));
  await turns();
  // The error shows and goes in the report once. The old pool and its network are the analysis's again, the settings
  // name n1 again, and the GPU's control stays with the old pool.
  assert.match(p.session.error, /n2 did not load/);
  assert.deepEqual(errors, [["n2 did not load", "load", undefined]]);
  assert.deepEqual([p.session.wentBack, p.session.pool, p.session.network, p.settings.network],
                   [true, asPool(first), "n1", "n1"]);
  assert.deepEqual([next.terminated, first.terminated, typeof first.onGpuLost], [true, false, "function"]);
  // The analysis sweeps again on the old pool: the results of n1's sweep and of the position on screen come from the
  // store, and only the label stage's searches, which had not ended, run again.
  assert.equal(g.engineReady, true);
  assert.equal(g.analysis.filter(Boolean).length, g.passCount);
  assert.equal(first.searches.length, before + (before - swept));
  p.end();
});

test("a failure of the network chosen while the first network loads: the first pool's start sweeps, with the GPU",
     async () => {
  const { page: p, pools, errors } = page();
  const review = startReview(p);
  await turns();
  const g = review.made();
  p.choose("n2");
  const [first, next] = pools;
  next.fail(new Error("n2 did not load"));
  await turns();
  assert.match(p.session.error, /n2 did not load/);
  assert.deepEqual([p.session.wentBack, p.session.network, p.settings.network], [true, "n1", "n1"]);
  assert.equal(review.started(), 0); // the start waits for n1
  first.load();
  await turns();
  assert.equal(await review.answered, g);
  assert.equal(review.started(), 1);
  assert.deepEqual([g.engineReady, first.searches.length, typeof first.onGpuLost], [true, g.passCount + 1, "function"]);
  assert.deepEqual([p.session.pool, p.session.network], [asPool(first), "n1"]);
  assert.equal(errors.length, 1);
  p.end();
});

test("a failure of the network chosen before the page's start work ends: the page's own sweep searches", async () => {
  // The first network loads and the start answers, then the player chooses n2, which fails before the page's sweep: the
  // page's start work still comes before the results, and the page's sweep searches once.
  const { page: p, pools } = page();
  let sweep!: () => void;
  const swept = new Promise<void>(resolve => (sweep = resolve));
  let made: Analysis | null = null;
  const answered = p.session.start(pool => (made = new GameAnalysis(words, pool, MOVES, "g")), async g => {
    await g.start();
    p.show(g);
  }).then(async g => {
    await swept;
    if (g) void p.session.sweep(g);
    return g;
  });
  await turns();
  const [first] = pools;
  first.load();
  await turns();
  p.choose("n2");
  pools[1].fail(new Error("n2 did not load"));
  await turns();
  assert.deepEqual([p.session.network, made!.engineReady, first.searches.length], ["n1", false, 0]);
  assert.equal(typeof first.onGpuLost, "function");
  sweep();
  await turns();
  assert.equal(await answered, made);
  assert.deepEqual([made!.engineReady, first.searches.length], [true, made!.passCount + 1]);
  p.end();
});

test("a network chosen again while the chosen one loads wins over its failure", async () => {
  for (const lastLoads of [true, false]) {
    const at = `the last network ${lastLoads ? "loads" : "fails too"}`;
    const { page: p, pools, errors } = page();
    const review = startReview(p);
    await turns();
    const g = review.made(), [first] = pools;
    first.load();
    await turns();
    assert.equal(await review.answered, g, at);
    p.choose("n2");
    p.choose("n3");
    const [, second, third] = pools;
    second.fail(new Error("n2 did not load"));
    await turns();
    // No error and nothing goes back: n3 still loads
    assert.deepEqual([p.session.error, p.session.wentBack, p.session.network, p.settings.network, errors.length],
                     ["", false, "n3", "n3", 0], at);
    if (lastLoads) third.load();
    else third.fail(new Error("n3 did not load"));
    await turns();
    const back = lastLoads ? "n3" : "n1";
    assert.deepEqual([p.session.network, p.settings.network, p.session.pool],
                     [back, back, asPool(lastLoads ? third : first)], at);
    assert.deepEqual([p.session.wentBack, errors.length, g.engineReady], [!lastLoads, lastLoads ? 0 : 1, true], at);
    p.end();
  }
});

/** A page whose review runs on n1 with the GPU's setting `mode`, and the settings that the GPU controls apply from then
 *  on, each by the control of n1's pool (`old`) or a later pool's (`next`). */
async function reviewWithGpu(t: TestContext, mode: GpuMode) {
  const { page: p, pools } = page();
  p.useGpu(mode);
  const review = startReview(p);
  await turns();
  pools[0].load();
  await turns();
  const g = await review.answered, control = p.session.gpu;
  assert.ok(g?.engineReady && control);
  const { mock: spy } = t.mock.method(GpuControl.prototype, "apply");
  const applied = () => spy.calls.map(c => [c.this === control ? "old" : "next", c.arguments[0]]);
  return { page: p, pools, g, control, applied };
}

test("the GPU's setting changed while a network loads that fails: the old pool's control takes it", async t => {
  // Off and back to On is two changes: a GPU that did not start gets another try, as at any other time
  const ways: GpuMode[][] = [["on", "off"], ["auto", "off"], ["off", "on"], ["off", "auto"], ["on", "off", "on"]];
  for (const [from, ...changes] of ways) {
    const at = [from, ...changes].join(" to "), last = changes.at(-1)!;
    const { page: p, pools, g, control, applied } = await reviewWithGpu(t, from);
    const drops = pools[0].gpuDrops, want = changes.map(mode => ["old", mode]);
    p.choose("n2");
    for (const mode of changes) p.useGpu(mode);
    assert.deepEqual(applied(), want, at); // at once: Off frees the GPU while n2 loads
    pools[1].fail(new Error("n2 did not load"));
    await turns();
    assert.deepEqual([p.session.gpu === control, g.engineReady], [true, true], at);
    assert.deepEqual(applied(), want, at);
    // Off takes the GPU out of the pool. This test's browser has no WebGPU, and On and Auto say so.
    assert.deepEqual([pools[0].gpuDrops - drops, control.status.state],
                     [changes.filter(mode => mode === "off").length, last === "off" ? "off" : "unsupported"], at);
    // Another network that fails, with no change of the setting, applies nothing: a GPU that did not start gets no new
    // try. A later change applies.
    p.choose("n3");
    pools[2].fail(new Error("n3 did not load"));
    await turns();
    assert.deepEqual(applied(), want, at);
    const later = last === "off" ? "on" : "off";
    p.useGpu(later);
    assert.deepEqual(applied(), [...want, ["old", later]], at);
    p.end();
  }
});

test("the GPU's setting changed while a network loads that works: the next pool's control starts with it", async t => {
  // The network chosen loads, or another one chosen in its place does
  for (const again of [false, true]) {
    const at = again ? "another network in its place" : "the network chosen";
    const { page: p, pools, g, control, applied } = await reviewWithGpu(t, "on");
    p.choose("n2");
    p.useGpu("off");
    if (again) {
      p.choose("n3");
      pools[1].fail(new Error("n2 did not load"));
      await turns();
    }
    assert.deepEqual(applied(), [["old", "off"]], at);
    pools.at(-1)!.load();
    await turns();
    assert.deepEqual([p.session.gpu !== control, g.engineReady], [true, true], at);
    assert.deepEqual(applied(), [["old", "off"], ["next", "off"]], at);
    p.end();
  }
});

test("the GPU's setting changed before the page's first sweep applies, once", async t => {
  const { page: p, pools } = page();
  const answered = p.session.start(pool => new GameAnalysis(words, pool, MOVES, "g"), async g => {
    await g.start();
    p.show(g);
  });
  await turns();
  pools[0].load();
  const g = await answered;
  const { mock: spy } = t.mock.method(GpuControl.prototype, "apply");
  p.useGpu("on"); // the page's start work still runs
  void p.session.sweep(g!);
  await turns();
  assert.deepEqual(spy.calls.map(c => c.arguments[0]), ["on"]);
  p.end();
});

test("the workers' number changed while a network loads: the pool that comes into use has it", async () => {
  // The network chosen loads, another one chosen in its place does, or it fails and the old pool stays in use
  for (const way of ["loads", "replaced", "fails"]) {
    const { page: p, pools } = page();
    const review = startReview(p);
    await turns();
    pools[0].load();
    await turns();
    await review.answered;
    p.choose("n2");
    p.useWorkers(5);
    assert.equal(pools[0].size, 5, way); // the pool in use takes it at once
    if (way === "replaced") {
      p.choose("n3"); // its pool starts with 5
      p.useWorkers(3);
    }
    const want = way === "replaced" ? 3 : 5, last = pools.at(-1)!;
    if (way === "fails") last.fail(new Error("n2 did not load"));
    else last.load();
    await turns();
    const used = way === "fails" ? pools[0] : last;
    assert.deepEqual([p.session.pool, used.size], [asPool(used), want], way);
    p.useWorkers(4); // a later change applies as before
    assert.equal(used.size, 4, way);
    p.end();
  }
});

test("the workers' number changed while the first network loads: the pool in use has it", async () => {
  // Before the analysis shows, and after. The first network loads, or the one chosen meanwhile takes over first.
  for (const snapshot of [true, false]) for (const takeover of [true, false]) {
    const at = `${snapshot ? "Review again" : "the first start"}, ${takeover ? "a takeover" : "the first network"}`;
    const { page: p, pools } = page();
    if (snapshot) {
      await openSnapshot(p);
      p.reviewAgain();
    }
    const review = startReview(p);
    p.useWorkers(5); // the analysis does not show yet
    assert.equal(pools[0].size, 5, at);
    await turns();
    if (takeover) p.choose("n2");
    p.useWorkers(3);
    const used = pools.at(-1)!;
    used.load();
    await turns();
    await review.answered;
    assert.deepEqual([p.session.pool, used.size], [asPool(used), 3], at);
    p.end();
  }
});

test("the workers' number changed on a review snapshot: its rules pool stays, and Review again takes it", async () => {
  const { page: p, pools } = page();
  await openSnapshot(p);
  const rules = p.session.pool as unknown as FakePool;
  p.useWorkers(5);
  p.choose("n2"); // no pool starts while the analysis is frozen
  assert.deepEqual([rules.size, pools.length], [0, 0]);
  p.reviewAgain();
  startReview(p);
  await turns();
  assert.deepEqual([rules.size, rules.terminated, pools.map(pool => pool.size)], [0, true, [5]]);
  p.end();
});

test("no earlier network: a failure of the first network ends the start, and nothing goes back", async () => {
  const { page: p, pools, errors } = page();
  const review = startReview(p);
  await turns();
  pools[0].fail(new Error("n1 did not load"));
  await assert.rejects(review.answered, /n1 did not load/); // the page shows the engine's failure line
  assert.deepEqual([p.session.error, p.session.wentBack, p.session.network, p.settings.network, errors.length],
                   ["", false, "n1", "n1", 0]);
  p.end();
});

test("a failure of the network chosen once the old network failed too: nothing to go back to", async () => {
  const { page: p, pools } = page();
  const review = startReview(p);
  await turns();
  const g = review.made();
  p.choose("n2");
  const [first, next] = pools;
  first.fail(new Error("n1 did not load")); // no error: n2 loads
  await turns();
  assert.equal(await review.answered, g);
  next.fail(new Error("n2 did not load"));
  await turns();
  assert.match(p.session.error, /n2 did not load/);
  assert.deepEqual([p.session.wentBack, p.session.network, p.settings.network, g.engineReady],
                   [false, "n2", "n2", false]);
  assert.deepEqual([first.searches.length, next.searches.length], [0, 0]);
  p.end();
});

test("a failure of the network chosen after the session ended starts nothing", async () => {
  const { page: p, pools } = page();
  const review = startReview(p);
  await turns();
  const g = review.made(), [first] = pools;
  first.load();
  await turns();
  assert.equal(await review.answered, g);
  const swept = first.searches.length;
  p.choose("n2");
  p.session.end(); // the page closed, or another tab took the game
  pools[1].fail(new Error("n2 did not load"));
  await turns();
  assert.deepEqual([p.session.wentBack, p.session.network, p.settings.network, g.engineReady],
                   [false, "n2", "n2", false]);
  assert.equal(first.searches.length, swept);
  p.end();
});

// The pages' choice that the session puts back (settings.ts, reviewChoice and boardChoice), as the pages wire it.
const BROWSER: EngineSettings = { on: true, visits: 1024, seconds: null, review: "lite", customReview: 512,
                                  network: "n1", workers: 2, gpu: "off" };

test("the review's choice put back: the game's own settings and the browser's network, with a change made since",
     () => {
  const engine = { ...BROWSER };
  // A game with the settings it came with: the network chosen is the game's, and the game stores it
  let own: OwnSettings | null = { settings: { network: "n1", visits: 512 }, from: "stored" };
  const stored: GameSettings[] = [];
  const hold = reviewChoice({ engine, own: () => own, setOwn: o => (own = o), store: s => stored.push(s) });
  let putBack = hold();
  own = changeOwn(own, engine, { network: "n2" }); // the player chooses n2 (the page's changeEngine)
  own = changeOwn(own, engine, { review: "standard" }); // then a Standard review, while n2 loads
  engine.visits = 2048; // and a deeper search of the position, in the browser's settings
  putBack();
  assert.deepEqual(own, { settings: { network: "n1", visits: 1024 }, from: "stored",
                          depthPerMove: { review: "standard", customReview: 512 } });
  assert.deepEqual(stored, [{ network: "n1", visits: 1024 }]);
  assert.deepEqual([engine.network, engine.visits], ["n1", 2048]);
  // A game whose own settings are its mark's: a network of the menu gave it the browser's settings, and the mark's
  // come back, with nothing stored
  const mark: OwnSettings = { settings: { network: "old", visits: 512 }, from: "mark" };
  own = mark;
  putBack = hold();
  own = null;
  engine.network = "n2";
  putBack();
  assert.deepEqual([own, engine.network, stored.length], [mark, "n1", 1]);
});

test("the board's choice put back: its own network, into its tree too, or none", () => {
  const engine = { ...BROWSER };
  let own: string | null = "file"; // an analysis file's network
  const kept: (string | null)[] = [];
  const hold = boardChoice({ engine, own: () => own, setOwn: n => (own = n), keep: n => kept.push(n) });
  let putBack = hold();
  own = "n2"; // the player chooses n2: the board's own (the page's changeEngine)
  putBack();
  assert.deepEqual([own, engine.network, kept], ["file", "n1", ["file"]]);
  // A board with no network of its own, which the start work gave one: the browser's network goes back, and the tree
  // keeps none
  own = null;
  putBack = hold();
  own = "n2";
  putBack();
  assert.deepEqual([own, engine.network, kept], [null, "n1", ["file", null]]);
});

test("the first network failing before the review shows, with another chosen, is no error: the other takes over", async () => {
  const { page: p, pools } = page();
  let show!: () => void;
  const review = startReview(p, new Promise<void>(resolve => { show = resolve; }));
  await turns();
  p.choose("n2"); // the review's analysis does not show yet
  const [first] = pools;
  first.fail(new Error("n1 did not load"));
  await turns();
  assert.equal(review.started(), 0); // no error: the start waits for the analysis
  show();
  await turns();
  const g = review.made(), next = pools[1];
  assert.equal(p.game, g);
  assert.equal(await review.answered, g); // the page's start work runs, with the analysis shown
  next.load();
  await turns();
  assert.deepEqual([p.session.error, p.session.network, g.engineReady], ["", "n2", true]);
  assert.deepEqual([first.searches.length, next.searches.length], [0, g.passCount + 1]);
  assert.equal(review.started(), 1);
  p.end();
});

test("Review again, the first network failing with another chosen: a move on the old board is in the review, whose "
     + "show ends the old pool", async () => {
  // The old board stays on the screen until the review shows, and its moves need its pool's rules
  const { page: p, pools } = page();
  await openSnapshot(p);
  const old = p.session.pool as unknown as FakePool;
  p.reviewAgain();
  let show!: () => void;
  const review = startReview(p, new Promise<void>(resolve => { show = resolve; }));
  await turns();
  p.choose("n2");
  pools[0].fail(new Error("n1 did not load"));
  await turns();
  assert.deepEqual([p.game === review.made(), old.terminated], [false, false]);
  assert.equal(await p.game!.addLine(["a", "n"]), true);
  show();
  await turns();
  assert.deepEqual([p.game === review.made(), old.terminated], [true, true]);
  assert.deepEqual(Object.keys(p.game!.branches), ["a n"]);
  assert.equal(await review.answered, review.made());
  p.end();
});

test("Review again: the old board's pool ends with the session, and with a start that fails", async () => {
  for (const ends of ["the session", "the start"]) {
    const { page: p, pools } = page();
    await openSnapshot(p);
    const old = p.session.pool as unknown as FakePool;
    p.reviewAgain();
    const review = startReview(p, new Promise<void>(() => {})); // the review never shows
    await turns();
    if (ends === "the session") {
      p.choose("n2");
      pools[0].fail(new Error("n1 did not load"));
      await turns();
      p.session.end(); // the page closed, or another tab took the game
    } else {
      pools[0].fail(new Error("n1 did not load")); // no other network: the page shows the failure in the board's place
      await assert.rejects(review.answered, /n1 did not load/);
    }
    assert.equal(old.terminated, true, ends);
    p.end();
  }
});

/** What can fail before the review shows, each with the start of its Review again: the failure comes with `fail`. */
const UNSHOWN: [string, (failure: Promise<never>) => { p: InstanceType<typeof TestPage>; start: () => Promise<unknown> }][] = [
  ["the rules worker", failure => {
    const { page: p } = page(failure);
    return { p, start: () => startReview(p).answered };
  }],
  ["the analysis's making", failure => {
    const { page: p } = page();
    return { p, start: () => p.session.start(() => failure, async () => {}) };
  }],
  ["the page's start work", failure => {
    const { page: p } = page();
    return { p, start: () => startReview(p, failure).answered };
  }],
];
for (const [what, unshown] of UNSHOWN) {
  test(`Review again: ${what} fails with another network chosen, and the start throws the failure`, async () => {
    let fail!: () => void;
    const { p, start } = unshown(new Promise((_, reject) => { fail = () => reject(new Error(`${what} failed`)); }));
    await openSnapshot(p);
    const old = p.session.pool as unknown as FakePool;
    p.reviewAgain();
    const answered = start();
    await turns();
    p.choose("n2");
    fail();
    await assert.rejects(answered, new RegExp(`${what} failed`));
    assert.equal(old.terminated, true);
    p.end();
  });
}

test("Review again: the first network fails with another chosen, then the start work: the start throws the work's "
     + "failure, or answers null once the session has ended", async () => {
  for (const ended of [false, true]) {
    const { page: p, pools } = page();
    await openSnapshot(p);
    p.reviewAgain();
    let fail!: () => void;
    const review = startReview(p, new Promise<void>((_, reject) => { fail = () => reject(new Error("no start work")); }));
    await turns();
    p.choose("n2");
    pools[0].fail(new Error("n1 did not load"));
    await turns();
    if (ended) p.session.end(); // the page closed, or another tab took the game
    fail();
    if (ended) assert.equal(await review.answered, null);
    else await assert.rejects(review.answered, /no start work/);
    p.end();
  }
});

test("a page that closes before its network loads: the start answers null, and not the end of its pool", async () => {
  for (const shows of [false, true]) { // before and after the page shows the analysis
    const { page: p, pools } = page();
    const { answered } = startReview(p, shows ? undefined : new Promise<void>(() => {}));
    await turns();
    p.session.end();
    pools[0].fail(new Stopped()); // as a worker that the pool ended rejects its load
    assert.equal(await answered, null);
    p.end();
  }
});

test("a network chosen while the review starts makes no pool once the session has ended", async () => {
  const { page: p, pools } = page();
  let show!: () => void;
  startReview(p, new Promise<void>(resolve => { show = resolve; }));
  await turns();
  p.choose("n2");
  p.session.end(); // the page closed, or another tab took the game
  show();
  await turns();
  assert.equal(pools.length, 1);
  p.end();
});

test("a search worker that each pool loses sends the error report of kind worker, with how its task ended", async () => {
  const { page: p, pools, errors } = page();
  const review = startReview(p);
  await turns();
  pools[0].load();
  await review.answered;
  const oom = new Error("the engine worker failed: Out of memory");
  pools[0].onWorkerLost!(oom, "succeeded");
  p.choose("n2"); // the next network's pool
  await turns();
  pools[1].onWorkerLost!(oom, "failed");
  pools[1].onWorkerLost!(oom, null); // one that failed as it started: no task ran on it
  assert.deepEqual(errors, [[oom.message, "worker", { rerun: "succeeded" }],
                            [oom.message, "worker", { rerun: "failed" }],
                            [oom.message, "worker", {}]]);
  p.end();
});

test("the position on screen is searched again once no moment of learning from mistakes is open", async () => {
  const { page: p, pools } = page();
  const review = startReview(p);
  pools[0].load();
  await turns();
  const g = review.made(), position = { player: 0, over: false, scores: [0, 0], count: 0 } as const;
  assert.equal(g.focusing, ""); // the start
  g.openMoment({ unit: "turn", player: 0, start: 0, end: 1, moves: ["a"], label: "blunder", loss: 0.3, best: ["x"],
                 position: { ...position, scores: [0, 0] }, analysis: { blueWin: 0.5, visits: 512, candidates: [] } });
  p.show(g); // runs the page's effects
  assert.equal(g.focusing, null);
  g.openMoment(null);
  p.show(g);
  assert.equal(g.focusing, "");
  p.end();
});

/** The Analysis board on a page, its engine ready: an analysis with the moves of MOVES, and what it asked its pool to
 *  search (FakePool's `asked`). `since` gives the searches asked since the last call. */
async function board(on = true) {
  const { page: p, pools } = page();
  p.turn(on);
  const answered = p.session.start(pool => new GameAnalysis(words, pool, MOVES, "board", null, { board: true }), async g => {
    await g.start();
    p.show(g);
  });
  pools[0].load();
  const g = (await answered)!;
  await p.session.sweep(g);
  await turns();
  const since = async () => {
    await turns();
    return pools[0].asked.splice(0);
  };
  return { p, g, since };
}

test("a page that holds no search: the order of the position's search, the threat's and an evaluated move's", async () => {
  const { p, g, since } = await board();
  assert.deepEqual(await since(), ["focus"]);
  p.go(["a"]);
  g.askThreat(["a"]);
  assert.deepEqual(await since(), ["focus a", "threat a pass"]);
  await g.judge(["a", "b"]);
  assert.deepEqual(await since(), ["judge a", "judge a b"]);
  p.turn(false);
  p.go(["a", "b"]);
  g.askThreat(["a", "b"]);
  assert.deepEqual(await since(), []);
  p.turn(true);
  assert.deepEqual(await since(), ["focus a b", "judge a", "judge a b", "threat a b pass"]);
  p.end();
});

test("a page that holds the position's search: the threat and a move evaluated are searched, and only they", async () => {
  const { p, g, since } = await board();
  await since(); // the start's search
  // The area map, before the page has its own: the view asks for it before the session holds the position. No short
  // search of the position held comes, then or when the map is asked for again.
  g.askOwnership([["a"]]);
  p.go(["a"], true);
  assert.deepEqual([await since(), g.paused, g.focusing, g.mapState(["a"])], [[], false, null, "waiting"]);
  g.askThreat(["a"]);
  assert.deepEqual(await since(), ["threat a pass"]);
  // A label needs the positions before and after its move: the position held is the one before, and gets a result
  await g.judge(["a", "b"]);
  assert.deepEqual(await since(), ["judge a", "judge a b"]);
  // Another position that the page holds, then one that it does not hold
  p.go(["a", "b"], true);
  assert.deepEqual(await since(), []);
  p.go(["a", "b", "c"]);
  assert.deepEqual(await since(), ["focus a b c"]);
  p.end();
});

test("a page that holds the position on screen while its search runs stops it, and searches it once it lets go", async () => {
  const { p, g, since } = await board();
  p.go(["a"]);
  assert.deepEqual([(await since()).at(-1), g.focusing], ["focus a", "a"]);
  p.go(["a"], true);
  assert.equal(g.focusing, null);
  // The engine off and on again: the position held still waits
  p.turn(false);
  p.turn(true);
  assert.deepEqual([await since(), g.focusing], [[], null]);
  p.go(["a"]);
  assert.deepEqual([await since(), g.focusing], [["focus a"], "a"]);
  p.end();
});
