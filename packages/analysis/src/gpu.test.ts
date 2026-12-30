// Checks the engine settings' line during the GPU's first-use test (GpuControl, gpuStatusText), in a real pool with
// fake search engines and a fake GPU worker: no GPU runs. While a search that the test needs runs, the line says that
// the test measures the GPU's speed. While none runs, the test waits, and the line says that it continues with the next
// searches. The line follows the test to its end. Once the GPU has left the pool, or the control has ended, the test's
// searches change the line no more. Under On the test goes on, and the line does not show it. A change between Auto and
// On while the GPU loads keeps the one load. A GPU that loads during the pool's idle release ends, and the line waits
// for more work. A GPU that did not start stays off through the idle releases, until the setting changes.
// A GPU that was lost while it ran starts again after a release, and a second loss keeps it off in the same way.
// The parts that the engine measure takes from here too: the GPU's start, the ratio, and the adapter's facts and name.
// Run: npm test.
import { mock, test } from "node:test";
import assert from "node:assert/strict";
import "./testing/svelteModules.ts";
import type { Manifest } from "@abstractclass/engine/client.ts";
import type { SpeedMeter } from "@abstractclass/engine/pool.ts";
import type { GpuMode } from "./settings.ts";

/** A worker that does nothing: the pool's rules worker and the GPU worker's channel take one. */
class FakeWorker {
  onmessage: unknown = null;
  onerror: unknown = null;
  postMessage() {}
  terminate() {}
}
globalThis.Worker = FakeWorker as unknown as typeof Worker;
const stored = new Map<string, string>(); // the browser's localStorage, where the test's result goes
Object.defineProperty(globalThis, "localStorage", { configurable: true, value: {
  getItem: (k: string) => stored.get(k) ?? null, setItem: (k: string, v: string) => stored.set(k, v),
  removeItem: (k: string) => stored.delete(k),
} });
// A computer with two GPUs, as a browser on battery gives them: the low-power one by default, and the one that searches
// for a request with the preference "high-performance".
Object.defineProperty(navigator, "gpu", { configurable: true, value: {
  requestAdapter: async (options?: { powerPreference?: string }) =>
    ({ info: { vendor: options?.powerPreference === "high-performance" ? "test" : "low-power", architecture: "gpu" } }),
} });

const { EngineError } = await import("@abstractclass/engine/channel.ts");
const { EngineWorker } = await import("@abstractclass/engine/client.ts");
const { EnginePool } = await import("@abstractclass/engine/pool.ts");
const { GpuEngines } = await import("@abstractclass/engine/gpuClient.ts");
const { GpuControl, adapterFacts, gpuAdapterName, gpuRatio, gpuStatusText, saveGpuTest, startGpu } = await import("./gpu.svelte.ts");

const MEASURING = "In use. Testing its speed against a worker…";
const WAITING = "In use. The speed test continues with the next searches.";
const ON = "In use, test gpu.";
const TESTED = "In use, test gpu: 3 times a worker's speed.";
const NO_BACKLOG = "Waiting: it starts when there is more work than the workers can take.";
const LOADING = "Loading the GPU's files…";
const FAILED = "Off: the GPU did not start. The workers do all the searches.";
const LOST = "Off: the GPU failed during a search. The workers do all the searches. " +
  "The page tries the GPU again after a pause in the searches.";
const LOST_AGAIN = "Off: the GPU failed again during a search. The workers do all the searches. " +
  "To try the GPU again, change this setting.";
const SLOWER = "Off: test gpu is slower than a worker (0.5 times its speed).";
const MANIFEST = { artifacts: [{ kind: "gpu-module", id: "gpu-module" }] } as unknown as Manifest;

/** The searches that run, oldest first: `end(ms)` ends one with `ms` of search time and a visit each 10 ms, `fail` with
 *  an error. */
const runs: { kind: "cpu" | "gpu"; end: (ms: number) => void; fail: (e: Error) => void }[] = [];
const engine = (kind: "cpu" | "gpu") => ({ kind, terminate() {}, analyse: () => ({ stop() {},
  done: new Promise((resolve, fail) => runs.push({ kind, fail, end: ms => resolve({ ms, reply: { rootInfo: { visits: ms / 10 } } }) })) }) });

// The GPU worker starts once `loaded` resolves (at once, unless a test holds it), with one engine, in the workers'
// search, or in `gpuSearch`. `starts` counts the GPU workers that a test starts, `ends` those that end, and `onEnd`
// runs as one ends.
let loaded = Promise.resolve(), gpuSearch = "the search", starts = 0, ends = 0, onEnd = () => {};
mock.method(GpuEngines.prototype, "start", async function (this: InstanceType<typeof GpuEngines>) {
  starts++;
  await loaded;
  this.slots.push(engine("gpu") as never);
  this.version = { search: gpuSearch } as never;
});
mock.method(GpuEngines.prototype, "evaluations", async () => 0);
mock.method(GpuEngines.prototype, "terminate", () => { ends++; onEnd(); });

const settle = async () => { for (let k = 0; k < 5; k++) await new Promise(r => setImmediate(r)); };

/** The running GPU is lost under its search. */
async function loseGpu() {
  runs.find(r => r.kind === "gpu")!.fail(new Error("the device was lost"));
  await settle();
}

/** The network, the GPU and the GPU module that a stored result belongs to here. */
const TEST_FOR = { network: "net", adapter: "test gpu", module: "gpu-module" };
/** Stores a test that found the GPU slower than a worker. */
const storeSlower = () => saveGpuTest(TEST_FOR, { gpu: 5, cpu: 10, at: "" });

/** A pool of two CPU workers, Auto's control of its GPU, and the test's clock. */
function setup() {
  runs.length = 0;
  loaded = Promise.resolve();
  gpuSearch = "the search";
  starts = ends = 0;
  onEnd = () => {};
  stored.clear();
  const pool = new EnginePool(0, new EngineWorker());
  pool.search = "the search";
  const internals = pool as unknown as { speed: SpeedMeter; free: unknown[] };
  const addWorkers = () => { internals.free.push(engine("cpu"), engine("cpu")); };
  addWorkers();
  const tracked: string[] = [];
  const control = new GpuControl(pool, MANIFEST, "net", { track: name => tracked.push(name),
                                                                   engineError: () => tracked.push("engine_error"),
                                                                   networkName: id => id });
  const clock = performance.now;
  let now = 0, evaluations = 0;
  performance.now = () => now;
  return {
    pool, control, tracked,
    /** Two CPU workers again, after a release ended them: the pool's own size is 0. */
    addWorkers,
    line: () => gpuStatusText(control.status),
    /** Starts `n` searches: the CPU workers take the first two, the GPU the next. */
    search: async (n: number) => {
      for (let k = 0; k < n; k++) void pool.run(0, "t", e => e.analyse({} as never).done).catch(() => {});
      await settle();
    },
    /** Ends the searches that run, each with `seconds` of search time. */
    end: async (seconds: number) => {
      for (const r of runs.splice(0)) r.end(seconds * 1000);
      await settle();
    },
    /** `seconds` of the GPU's samples, once a second, each 300 evaluations more: the test counts them only while the
     *  GPU searches. A new GPU's first sample only starts its count. */
    tick: (seconds: number) => { for (let s = 0; s < seconds; s++) { now += 1000; internals.speed.gpuSample(evaluations += 300); } },
    done: () => { pool.terminate(); performance.now = clock; },
  };
}

test("the line follows the first-use test: it measures while a search that the test needs runs, and waits between",
     async () => {
  const t = setup();
  try {
    await t.control.apply("auto");
    assert.equal(t.control.status.state, "waiting"); // the GPU starts when there is more work than the workers take
    await t.search(3);
    assert.equal(t.line(), MEASURING);
    t.tick(7); // the GPU's first sample, then 6 s
    await t.end(6); // a short review: the workers 12 s of their 20, the GPU 6 s
    assert.equal(t.line(), WAITING);
    await t.search(1);
    assert.equal(t.line(), MEASURING); // a worker searches, and the workers need seconds
    runs.splice(0)[0].fail(new Error("the search failed"));
    await settle();
    assert.equal(t.line(), WAITING); // a search that fails ends its count too
    await t.search(1);
    await t.end(8); // the workers have their 20 s
    await t.search(1);
    assert.equal(t.line(), WAITING); // a worker alone: the GPU needs seconds, and it searches only when no worker is free
    await t.end(5);
    await t.search(3);
    assert.equal(t.line(), MEASURING);
    t.tick(14); // the GPU's 20 s end the test while its search runs
    await settle();
    assert.equal(t.line(), TESTED);
    assert.equal(stored.size, 1); // the result, stored
    assert.deepEqual(t.tracked, ["gpu_test"]);
    await t.end(14);
    assert.equal(t.control.status.state, "on"); // the searches that end after the test change nothing
  } finally {
    t.done();
  }
});

test("the line stays once the GPU has left the pool (lost, or Off), or the control has ended", async () => {
  const t = setup();
  try {
    await t.control.apply("auto");
    await t.search(3);
    runs.find(r => r.kind === "gpu")!.fail(new EngineError({ id: "a", error: "the engine refused the search" }));
    await t.end(10); // the workers have their 20 s
    assert.equal(t.line(), WAITING); // a GPU search that the engine refused: the GPU stays, and its count falls
    await t.search(3);
    assert.equal(t.line(), MEASURING);
    await loseGpu();
    assert.equal(t.line(), LOST);
    assert.deepEqual(t.tracked, ["engine_error"]); // the lost GPU's error goes into one report: the line does not show it
    await t.end(10); // the workers' searches end, and the GPU's search runs again on a worker
    await t.end(10);
    assert.equal(t.line(), LOST);

    await t.control.apply("auto"); // the setting again: a new GPU at the next backlog, and its test
    await t.search(3);
    assert.equal(t.line(), MEASURING);
    await t.control.apply("off");
    await t.end(10);
    assert.equal(t.control.status.state, "off");

    await t.control.apply("auto");
    await t.search(3);
    assert.equal(t.line(), MEASURING);
    t.control.end(); // another pool takes over, or the page closes
    await t.end(10);
    assert.equal(t.line(), MEASURING); // an ended control's line does not change
  } finally {
    t.done();
  }
});

test("the idle release in a hidden page, while the test waits: the line waits for more work", async () => {
  const t = setup();
  let onVisibility = () => {};
  const page = { visibilityState: "visible", addEventListener(_: string, f: () => void) { onVisibility = f; }, removeEventListener() {} };
  Object.assign(globalThis, { document: page });
  try {
    t.pool.releaseWhenIdle({ shown: 60_000, hidden: 0 });
    await t.control.apply("auto");
    await t.search(3);
    await t.end(6);
    assert.equal(t.line(), WAITING);
    page.visibilityState = "hidden"; // the page hides: the pool releases its idle engines at once, the GPU too
    onVisibility();
    await new Promise(r => setTimeout(r, 5));
    await settle();
    assert.equal(t.line(), NO_BACKLOG);
    page.visibilityState = "visible"; // and shows again
    onVisibility();
    await settle();
    assert.equal(t.control.status.state, "waiting");
  } finally {
    t.done();
    Reflect.deleteProperty(globalThis, "document");
  }
});

/** Auto's first-use test, begun: it measures now, or it waits for searches. */
async function begin(t: ReturnType<typeof setup>, measuring: boolean) {
  await t.control.apply("auto");
  await t.search(3);
  if (!measuring) {
    t.tick(7);
    await t.end(6);
  }
  assert.equal(t.line(), measuring ? MEASURING : WAITING);
}

/** The test's other phase: the searches that run end, or new ones start. */
const turn = (t: ReturnType<typeof setup>, measuring: boolean) => measuring ? t.end(6) : t.search(3);

/** Searches until each kind has its 20 s: the test ends. */
async function finish(t: ReturnType<typeof setup>) {
  await t.end(20);
  await t.search(3);
  await t.end(20);
  await t.search(3);
  t.tick(25);
  await settle();
}

for (const measuring of [true, false]) {
  const phase = measuring ? "measures" : "waits";

  test(`Auto to On while the test ${phase}: its line ends at once, and the test goes on to its result`, async () => {
    const t = setup();
    try {
      await begin(t, measuring);
      await t.control.apply("on");
      assert.equal(t.line(), ON);
      await turn(t, measuring); // the test's next reports do not bring its line back
      assert.equal(t.line(), ON);
      await turn(t, !measuring);
      assert.equal(t.line(), ON);
      await finish(t);
      assert.equal(t.line(), TESTED);
      assert.equal(stored.size, 1); // the result, stored for Auto
      assert.deepEqual(t.tracked, ["gpu_test"]);
      await t.control.apply("auto");
      assert.equal(t.line(), TESTED); // the test has ended: Auto does not show it again
    } finally {
      t.done();
    }
  });

  test(`Auto to Off while the test ${phase}: its line ends at once, and the test with it`, async () => {
    const t = setup();
    try {
      await begin(t, measuring);
      await t.control.apply("off");
      assert.equal(t.line(), "");
      await turn(t, measuring);
      assert.equal(t.line(), "");
      await finish(t);
      assert.equal(t.line(), "");
      assert.equal(stored.size, 0);
    } finally {
      t.done();
    }
  });

  test(`On to Auto while Auto's earlier test ${phase}: the line shows the test again, as it is now`, async () => {
    const t = setup();
    try {
      await begin(t, !measuring);
      await t.control.apply("on");
      await turn(t, !measuring); // the phase changes under On
      assert.equal(t.line(), ON);
      await t.control.apply("auto");
      assert.equal(t.line(), measuring ? MEASURING : WAITING);
      await turn(t, measuring);
      assert.equal(t.line(), measuring ? WAITING : MEASURING);
      await finish(t);
      assert.equal(t.line(), TESTED);
      assert.deepEqual(t.tracked, ["gpu_test"]); // one test, not two
    } finally {
      t.done();
    }
  });
}

/** The GPU loads, started under `mode`: with a backlog (a search still waits), or without one (the workers took it).
 *  `load` ends the load, `fail` with an error. */
async function beginLoad(t: ReturnType<typeof setup>, mode: "auto" | "on", backlog: boolean) {
  let load = () => {}, fail = (_: Error) => {};
  loaded = new Promise((resolve, reject) => { load = resolve; fail = reject; });
  await t.control.apply(mode);
  await t.search(3);
  if (!backlog) await t.end(1);
  assert.equal(t.pool.backlogged, backlog);
  assert.equal(t.line(), LOADING);
  return { load: async () => { load(); await settle(); }, fail: async () => { fail(new Error("no GPU")); await settle(); } };
}

for (const backlog of [true, false]) {
  const pool = backlog ? "with a backlog" : "with no backlog";

  for (const [from, to] of [["auto", "on"], ["on", "auto"]] as const) {
    test(`${from} to ${to} while the GPU loads, ${pool}: one load, its line stays, and the test runs`, async () => {
      const t = setup();
      try {
        const { load } = await beginLoad(t, from, backlog);
        await t.control.apply(to);
        assert.equal(t.line(), LOADING);
        await load();
        await t.search(6); // more than the workers and the GPU take: a backlog
        assert.equal(t.line(), to === "on" ? ON : MEASURING);
        await t.control.apply(from); // and again during the test: it stays one test
        await t.control.apply(to);
        await finish(t);
        assert.equal(t.line(), TESTED);
        assert.deepEqual(t.tracked, ["gpu_test"]);
        assert.equal(stored.size, 1);
        assert.deepEqual({ starts, ends }, { starts: 1, ends: 0 });
      } finally {
        t.done();
      }
    });
  }

  test(`Off while the GPU loads, ${pool}: the GPU ends once it has loaded, and no other starts`, async () => {
    const t = setup();
    try {
      const { load } = await beginLoad(t, "auto", backlog);
      await t.control.apply("off");
      assert.equal(t.line(), "");
      await load();
      await t.search(6);
      assert.equal(t.line(), "");
      assert.equal(t.pool.hasGpu, false);
      assert.deepEqual({ starts, ends }, { starts: 1, ends: 1 });
    } finally {
      t.done();
    }
  });

  test(`Off and back to Auto while the GPU loads, ${pool}: the line shows the load again, and it is the one load`,
       async () => {
    const t = setup();
    try {
      const { load } = await beginLoad(t, "auto", backlog);
      await t.control.apply("off");
      await t.control.apply("auto");
      assert.equal(t.line(), LOADING);
      await load();
      await t.search(6);
      assert.equal(t.line(), MEASURING);
      assert.deepEqual({ starts, ends }, { starts: 1, ends: 0 });
    } finally {
      t.done();
    }
  });
}

test("On to Auto while a GPU loads that an earlier test found slower: it ends once it has loaded", async () => {
  const t = setup();
  try {
    storeSlower();
    const { load } = await beginLoad(t, "on", true);
    await t.control.apply("auto");
    assert.equal(t.line(), SLOWER);
    await load();
    assert.equal(t.line(), SLOWER);
    assert.equal(t.pool.hasGpu, false);
    assert.deepEqual({ starts, ends }, { starts: 1, ends: 1 });
  } finally {
    t.done();
  }
});

test("a result that another tab stores while the GPU loads: the GPU joins with it, and no test runs here", async () => {
  const t = setup();
  try {
    const { load } = await beginLoad(t, "auto", true);
    saveGpuTest(TEST_FOR, { gpu: 30, cpu: 10, at: "" });
    await load();
    assert.equal(t.line(), TESTED);
    await finish(t);
    assert.deepEqual(t.tracked, []);
  } finally {
    t.done();
  }
});

test("two GPUs: the line and the stored test name the high-performance one, and a test under the other's name stays",
     async () => {
  const t = setup();
  try {
    const old = { gpu: 5, cpu: 10, at: "" }; // slower than a worker: Auto would keep the GPU off
    saveGpuTest({ ...TEST_FOR, adapter: "low-power gpu" }, old);
    await begin(t, true); // it does not count for the GPU that searches: that one has its own test
    await finish(t);
    assert.equal(t.line(), TESTED);
    const tests = JSON.parse([...stored.values()][0]);
    assert.deepEqual(Object.keys(tests), ["net low-power gpu gpu-module", "net test gpu gpu-module"]);
    assert.deepEqual(tests["net low-power gpu gpu-module"], old);
  } finally {
    t.done();
  }
});

type Setup = ReturnType<typeof setup>;
type Load = Awaited<ReturnType<typeof beginLoad>>;

/** Runs `body` with a setup in a page in view, which the pool's idle release needs. */
async function inPage(body: (t: Setup) => Promise<void>) {
  const t = setup();
  const page = { visibilityState: "visible", addEventListener() {}, removeEventListener() {} };
  Object.assign(globalThis, { document: page });
  try {
    await body(t);
  } finally {
    t.done();
    Reflect.deleteProperty(globalThis, "document");
  }
}

/** The searches that run end, and the pool releases its engines once. No other release comes by itself. */
async function idleRelease(t: Setup) {
  while (runs.length) await t.end(1);
  let released = 0;
  const onRelease = t.pool.onRelease!;
  t.pool.onRelease = () => { released++; onRelease(); };
  t.pool.releaseWhenIdle({ shown: 0, hidden: 0 });
  await new Promise(r => setTimeout(r, 5));
  await settle();
  assert.equal(released, 1);
  t.pool.onRelease = onRelease;
  t.pool.releaseWhenIdle({ shown: 60_000, hidden: 60_000 });
}

/** The idle release while the GPU loads, as beginLoad gives it with no backlog. The line keeps the load. `body` goes on
 *  from there. */
const releasedInLoad = (mode: "auto" | "on", body: (t: Setup, l: Load) => Promise<void>) => inPage(async t => {
  const l = await beginLoad(t, mode, false);
  await idleRelease(t);
  assert.equal(t.line(), LOADING);
  await body(t, l);
});

test("the idle release while the GPU loads, then a backlog before it has loaded: it joins, and no other starts", () =>
  releasedInLoad("auto", async (t, { load }) => {
    await t.search(3);
    assert.equal(t.pool.backlogged, true);
    assert.equal(t.line(), LOADING);
    await load();
    assert.equal(t.line(), MEASURING);
    assert.deepEqual({ starts, ends }, { starts: 1, ends: 0 });
  }));

// The settings from the load's start, the later ones after the release, and the line of the GPU that starts next.
for (const { settings, line } of [
  { settings: ["auto"], line: MEASURING },
  { settings: ["on"], line: ON },
  { settings: ["auto", "on"], line: ON },
  { settings: ["on", "auto"], line: MEASURING },
  { settings: ["auto", "off", "auto"], line: MEASURING },
] as { settings: ["auto" | "on", ...GpuMode[]]; line: string }[]) {
  test(`the idle release while the GPU loads, the setting ${settings.join(", then ")}: the GPU ends once it has ` +
       "loaded, and the next backlog starts one", () => releasedInLoad(settings[0], async (t, { load }) => {
    for (const s of settings.slice(1)) await t.control.apply(s);
    assert.equal(t.line(), LOADING);
    await load();
    assert.equal(t.pool.hasGpu, false);
    assert.equal(t.line(), NO_BACKLOG);
    assert.deepEqual({ starts, ends }, { starts: 1, ends: 1 });
    await t.search(3);
    assert.equal(t.line(), line);
    assert.equal(t.pool.hasGpu, true);
    assert.deepEqual({ starts, ends }, { starts: 2, ends: 1 });
    assert.deepEqual(t.tracked, []);
  }));
}

test("the idle release while the GPU loads, then searches as that GPU ends: one other GPU starts for them", () =>
  releasedInLoad("auto", async (t, { load }) => {
    onEnd = () => { onEnd = () => {}; void t.search(3); };
    await load();
    assert.equal(t.line(), MEASURING);
    assert.equal(t.pool.hasGpu, true);
    assert.deepEqual({ starts, ends }, { starts: 2, ends: 1 });
  }));

test("the idle release while the GPU loads, then Off: the GPU ends once it has loaded, and no other starts", () =>
  releasedInLoad("auto", async (t, { load }) => {
    await t.control.apply("off");
    await load();
    await t.search(3);
    assert.equal(t.line(), "");
    assert.equal(t.pool.hasGpu, false);
    assert.deepEqual({ starts, ends }, { starts: 1, ends: 1 });
  }));

test("the idle release while the GPU loads, then a load that fails: one error report, and no other GPU starts", () =>
  releasedInLoad("auto", async (t, { fail }) => {
    await fail();
    assert.equal(t.line(), FAILED);
    await t.search(3);
    assert.equal(t.line(), FAILED);
    assert.deepEqual(t.tracked, ["engine_error"]);
    assert.deepEqual({ starts, ends }, { starts: 1, ends: 1 });
  }));

/** Two idle releases, each with a backlog after it: the line stays `line`, and no GPU starts. */
async function staysOff(t: Setup, line: string) {
  const before = starts;
  for (let k = 0; k < 2; k++) {
    await idleRelease(t);
    assert.equal(t.line(), line);
    t.addWorkers();
    await t.search(3);
    assert.equal(t.pool.backlogged, true);
    assert.equal(t.line(), line);
  }
  assert.equal(starts, before);
}

for (const mode of ["auto", "on"] as const) {
  test(`a GPU that did not start, under ${mode}: it stays off through the idle releases, with one error report, and ` +
       "a change of the setting tries again", () => inPage(async t => {
    const { fail } = await beginLoad(t, mode, false);
    await fail();
    await staysOff(t, FAILED);
    assert.deepEqual(t.tracked, ["engine_error"]);
    await t.control.apply(mode === "auto" ? "on" : "auto"); // the GPU fails again, with the backlog that waits
    await settle();
    assert.equal(starts, 2);
    await staysOff(t, FAILED);
    assert.deepEqual(t.tracked, ["engine_error", "engine_error"]);
    loaded = Promise.resolve();
    await t.control.apply(mode);
    await settle();
    assert.equal(t.line(), mode === "auto" ? MEASURING : ON);
    assert.equal(starts, 3);
    await idleRelease(t); // a GPU that started: the next backlog starts it again
    assert.equal(t.line(), NO_BACKLOG);
  }));
}

test("a GPU module of another search than the workers': it stays off through the idle releases, with one report", () =>
  inPage(async t => {
    gpuSearch = "another search";
    await t.control.apply("auto");
    await t.search(3);
    assert.equal(t.line(), FAILED);
    await staysOff(t, FAILED);
    assert.deepEqual(t.tracked, ["engine_error"]);
    assert.deepEqual({ starts, ends }, { starts: 1, ends: 1 });
  }));

test("Off while a GPU module of another search loads: the GPU ends, and no error goes into the report", () =>
  releasedInLoad("auto", async (t, { load }) => {
    gpuSearch = "another search";
    await t.control.apply("off");
    await load();
    assert.equal(t.line(), "");
    assert.deepEqual(t.tracked, []);
    assert.deepEqual({ starts, ends }, { starts: 1, ends: 1 });
  }));

// The control hears of the failure some microtasks after it, and the release's own step takes one: they can interleave.
for (const microtasks of [0, 1, 2, 3, 4, 5]) {
  test(`a load that fails ${microtasks} microtasks before the release: no other GPU starts`, () => inPage(async t => {
    const { fail } = await beginLoad(t, "auto", false);
    const failing = fail();
    for (let k = 0; k < microtasks; k++) await null;
    t.pool.onRelease!();
    await failing;
    assert.equal(t.line(), FAILED);
    await t.search(3);
    assert.equal(t.line(), FAILED);
    assert.equal(starts, 1);
    assert.deepEqual(t.tracked, ["engine_error"]);
  }));
}

// The same for a load that ends well: the release comes before the GPU joins the pool, or after it.
for (const microtasks of [0, 1, 2, 3, 4, 5]) {
  test(`a load that ends ${microtasks} microtasks before the release: that GPU ends, and the next backlog starts one`, () =>
    inPage(async t => {
      const { load } = await beginLoad(t, "auto", false);
      while (runs.length) await t.end(1); // the pool releases its engines only while no search runs
      const loading = load();
      for (let k = 0; k < microtasks; k++) await null;
      (t.pool as unknown as { release(): void }).release();
      await loading;
      assert.equal(t.line(), NO_BACKLOG);
      assert.deepEqual({ starts, ends }, { starts: 1, ends: 1 });
      await t.search(3);
      assert.equal(t.line(), MEASURING);
      assert.deepEqual({ starts, ends }, { starts: 2, ends: 1 });
      assert.deepEqual(t.tracked, []);
    }));
}

test("a GPU that an earlier test found slower stays off through the idle releases", () => inPage(async t => {
  storeSlower();
  await t.control.apply("auto");
  await staysOff(t, SLOWER);
}));

/** An idle release, after which the line waits, then a backlog. */
async function nextBacklog(t: Setup) {
  await idleRelease(t);
  assert.equal(t.line(), NO_BACKLOG);
  t.addWorkers();
  await t.search(3);
}

for (const mode of ["auto", "on"] as const) {
  const running = mode === "auto" ? MEASURING : ON;

  test(`a GPU that is lost while it runs, under ${mode}: it starts again after a release, a second loss keeps it off ` +
       "with no more error reports, and a change of the setting tries again", () => inPage(async t => {
    await t.control.apply(mode);
    await t.search(3);
    assert.equal(t.line(), running);
    await loseGpu();
    assert.equal(t.line(), LOST);
    await t.search(3); // a backlog with no release before it: the GPU stays off
    assert.equal(t.line(), LOST);
    assert.equal(starts, 1);
    await nextBacklog(t);
    assert.equal(t.line(), running);
    assert.equal(starts, 2);
    assert.deepEqual(t.tracked, ["engine_error"]);

    await loseGpu();
    assert.equal(t.line(), LOST_AGAIN);
    await staysOff(t, LOST_AGAIN);
    assert.equal(starts, 2);
    assert.deepEqual(t.tracked, ["engine_error", "engine_error"]); // one for each loss

    const other = mode === "auto" ? "on" : "auto"; // the backlog waits: the GPU starts at once
    await t.control.apply(other);
    await settle();
    assert.equal(t.line(), other === "auto" ? MEASURING : ON);
    assert.equal(starts, 3);
    await loseGpu(); // the first loss under the new setting
    assert.equal(t.line(), LOST);
    await nextBacklog(t);
    assert.equal(starts, 4);
    assert.equal(t.pool.hasGpu, true);
  }));
}

// The control hears of the loss some microtasks after the search fails. With 0, it hears of it after the change of the
// setting, before the control has the adapter's name.
for (const microtasks of [0, 1, 2, 3]) {
  test(`a second loss ${microtasks} microtasks before a change of the setting: the change tries the GPU again`, () =>
    inPage(async t => {
      await t.control.apply("auto");
      await t.search(3);
      await loseGpu();
      await nextBacklog(t);
      const losing = loseGpu();
      for (let k = 0; k < microtasks; k++) await null;
      await t.control.apply("on");
      await losing;
      assert.equal(t.line(), ON);
      assert.equal(starts, 3);
      assert.deepEqual(t.tracked, ["engine_error", "engine_error"]);
    }));
}

test("a GPU that is lost and then does not start: it stays off, and its line says that it did not start", () =>
  inPage(async t => {
    await t.control.apply("on");
    await t.search(3);
    await loseGpu();
    loaded = Promise.reject(new Error("no GPU"));
    loaded.catch(() => {}); // no unhandled rejection before the next GPU loads
    await nextBacklog(t);
    assert.equal(t.line(), FAILED);
    await staysOff(t, FAILED);
    assert.equal(starts, 2);
    assert.deepEqual(t.tracked, ["engine_error", "engine_error"]);
  }));

test("a GPU that no search loses starts again after each release, with no error report", () => inPage(async t => {
  await t.control.apply("on");
  await t.search(3);
  for (let k = 2; k <= 4; k++) {
    await nextBacklog(t);
    assert.equal(t.line(), ON);
    assert.equal(starts, k);
  }
  assert.deepEqual(t.tracked, []);
}));

/** The pool's end while the GPU loads, as the session ends both (EngineSession: the control, then the pool). */
async function endedInLoad(t: Setup, { load }: Load) {
  t.control.end();
  t.pool.terminate();
  await load();
  assert.equal(t.pool.hasGpu, false);
  assert.deepEqual(t.tracked, []);
  assert.deepEqual({ starts, ends }, { starts: 1, ends: 1 });
}

test("the pool ends while the GPU loads: the GPU ends once it has loaded", async () => {
  const t = setup();
  try {
    await endedInLoad(t, await beginLoad(t, "auto", false));
  } finally {
    t.done();
  }
});

test("the pool ends after its idle release, while the GPU loads: the GPU ends once it has loaded", () =>
  releasedInLoad("auto", endedInLoad));

// The settings from the load's start to its failure, and the line then. The error goes into the report each time, and no
// later backlog starts another GPU.
const failures: { settings: ["auto" | "on", ...GpuMode[]]; slower?: boolean; line: string }[] = [
  { settings: ["auto"], line: FAILED },
  { settings: ["auto", "on"], line: FAILED },
  { settings: ["on", "auto"], line: FAILED },
  { settings: ["auto", "off", "auto"], line: FAILED },
  { settings: ["auto", "off", "on"], line: FAILED },
  { settings: ["auto", "off"], line: "" }, // the GPU is off by the setting, not by the failure
  { settings: ["on", "off"], line: "" },
  { settings: ["on", "auto"], slower: true, line: SLOWER }, // and here by the stored test
];
for (const { settings, slower, line } of failures) {
  test(`a load that fails, the setting ${settings.join(", then ")}${slower ? " (an earlier test: slower)" : ""}: ` +
       `the line says "${line}"`, async () => {
    const t = setup();
    try {
      if (slower) storeSlower();
      const { fail } = await beginLoad(t, settings[0], false);
      for (const s of settings.slice(1)) await t.control.apply(s);
      await fail();
      assert.equal(t.line(), line);
      assert.deepEqual(t.tracked, ["engine_error"]);
      await t.search(6);
      assert.equal(t.line(), line);
      assert.deepEqual({ starts, ends }, { starts: 1, ends: 1 });
    } finally {
      t.done();
    }
  });
}

test("the GPU's searches fail after Off ended it: the line stays empty, and no error goes into the report", async () => {
  const t = setup();
  try {
    await begin(t, true);
    const search = runs.find(r => r.kind === "gpu")!;
    await t.control.apply("off");
    search.fail(new Error("the worker ended"));
    await settle();
    assert.equal(t.line(), "");
    assert.deepEqual(t.tracked, []);
  } finally {
    t.done();
  }
});

for (const left of ["Off", "lost"]) {
  test(`a GPU that leaves during its test (${left}), then a new one under Auto: only the new one's test ends`, async () => {
    const t = setup();
    try {
      await begin(t, true);
      t.tick(7); // 6 s of the first GPU
      if (left === "Off") await t.control.apply("off");
      else await loseGpu();
      await t.end(20); // the workers' searches end after their GPU left: they have their 20 s
      await t.end(6); // the lost GPU's search, run again on a worker
      t.tracked.length = 0; // the lost GPU's report
      await t.control.apply("auto");
      assert.equal(t.control.status.state, "waiting");
      await t.search(3);
      assert.equal(t.line(), MEASURING); // the new GPU's test
      t.tick(14); // the new GPU's first sample, then 13 s: 19 s with the first GPU's
      await settle();
      assert.equal(t.line(), MEASURING);
      assert.equal(stored.size, 0);
      t.tick(1); // the test goes on from the first GPU's seconds
      await settle();
      assert.equal(t.line(), TESTED);
      assert.equal(stored.size, 1);
      assert.deepEqual(t.tracked, ["gpu_test"]); // one result: the first GPU's test never ended
    } finally {
      t.done();
    }
  });
}

test("a new GPU under On, after Off ended Auto's test: the line shows no test, under Auto too", async () => {
  const t = setup();
  try {
    await begin(t, true);
    await t.control.apply("off");
    await t.end(6);
    await t.control.apply("on");
    await t.search(3);
    assert.equal(t.line(), ON);
    await t.control.apply("auto");
    assert.equal(t.line(), ON);
  } finally {
    t.done();
  }
});

test("a GPU that did not start says so without the code's message", () => {
  const line = gpuStatusText({ state: "failed" });
  assert.equal(line, FAILED);
});

test("the GPU's start gives the error of a module of another search, null for the pool's, and rejects a failed load",
     async () => {
  const pool = new EnginePool(0, new EngineWorker());
  pool.search = "the search";
  const start = () => startGpu(new GpuEngines(), MANIFEST, "net", pool);
  try {
    loaded = Promise.resolve();
    gpuSearch = "the search";
    ends = 0;
    assert.equal(await start(), null);
    gpuSearch = "another search";
    assert.equal((await start())?.message, "the GPU module searches as another search, the workers as the search");
    loaded = Promise.reject(new Error("no device"));
    await assert.rejects(start(), /no device/);
    assert.equal(ends, 0); // the caller ends the worker
  } finally {
    loaded = Promise.resolve();
    pool.terminate();
  }
});

test("the GPU's speed as a multiple of a worker's has two figures", () => {
  assert.deepEqual([[960, 100], [94, 100], [1234, 100], [400, 100]].map(([gpu, cpu]) => gpuRatio({ gpu, cpu })),
                   ["9.6", "0.94", "12", "4"]);
});

const NO_FACTS = { vendor: "", architecture: "", device: "", description: "", fallback: false };
const FULL = { vendor: "nvidia", architecture: "blackwell", device: "0x2c02", description: "a GPU" };
/** The options of the page's request: ONNX Runtime asks with the same preference in the GPU worker. */
const HIGH = { powerPreference: "high-performance" };
/** What WebGPU gives the page, and the facts and the name that follow. */
const ADAPTERS: { name: string; gpu: unknown; facts: unknown; adapterName: string | null }[] = [
  { name: "a full adapter", gpu: { requestAdapter: async () => ({ info: { ...FULL, isFallbackAdapter: false } }) },
    facts: { ...FULL, fallback: false }, adapterName: "nvidia blackwell" },
  { name: "a vendor alone", gpu: { requestAdapter: async () => ({ info: { vendor: "apple", architecture: "" } }) },
    facts: { ...NO_FACTS, vendor: "apple" }, adapterName: "apple" },
  { name: "the software adapter", gpu: { requestAdapter: async () => ({ info: { vendor: "google", architecture: "swiftshader", isFallbackAdapter: true } }) },
    facts: { ...NO_FACTS, vendor: "google", architecture: "swiftshader", fallback: true }, adapterName: "google swiftshader" },
  { name: "an older browser's software adapter", gpu: { requestAdapter: async () => ({ info: {}, isFallbackAdapter: true }) },
    facts: { ...NO_FACTS, fallback: true }, adapterName: "unnamed GPU" },
  { name: "an adapter with no info", gpu: { requestAdapter: async () => ({}) }, facts: NO_FACTS, adapterName: "unnamed GPU" },
  { name: "no adapter", gpu: { requestAdapter: async () => null }, facts: "no adapter", adapterName: null },
  { name: "a request that fails", gpu: { requestAdapter: async () => { throw new Error("no"); } }, facts: "no adapter", adapterName: null },
  { name: "no WebGPU", gpu: undefined, facts: "none", adapterName: null },
];
for (const { name, gpu, facts, adapterName } of ADAPTERS) {
  test(`the adapter's facts and name: ${name}`, async () => {
    const before = Object.getOwnPropertyDescriptor(navigator, "gpu")!;
    const asked: unknown[][] = []; // each request's options
    const watched = gpu && { requestAdapter: (...options: unknown[]) => {
      asked.push(options);
      return (gpu as { requestAdapter(): Promise<unknown> }).requestAdapter();
    } };
    Object.defineProperty(navigator, "gpu", { configurable: true, value: watched });
    try {
      assert.deepEqual(await adapterFacts(), facts);
      assert.equal(await gpuAdapterName(), adapterName);
      assert.deepEqual(asked, gpu ? [[HIGH], [HIGH]] : []);
    } finally {
      Object.defineProperty(navigator, "gpu", before);
    }
  });
}
