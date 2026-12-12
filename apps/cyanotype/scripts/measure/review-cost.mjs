// What parts of Cyanotype's review cost the page's main thread, on a production preview, off the GPU: the browser takes
// the chromium project's launch options (playwright.config.ts: no WebGPU flag), and the page's engine settings are
// LITE's (the GPU off) with 2 workers, or the engine off. No search of 32 visits or more reaches the engine: the stored
// reviews of the test game (apps/hedgeschool/tests/cyanotype-fixture.ts) answer in its place. The engine's workers
// still get every other message, such as the rules' checks (a search of 1 visit). Two games: the test game to turn 20
// (39 moves, STORED) and whole (120 moves, WHOLE_STORED), where the rules end every game. Run it in apps/hedgeschool,
// with Cyanotype built with `npm run build -- --sourcemap` (the maps serve --profile) and served by its preview:
//
//   CYANOTYPE_BASE_URL=http://127.0.0.1:4186 node ../cyanotype/scripts/measure/review-cost.mjs CASE [--runs 5]
//     [--rate 1,4] [--game short,long] [--pace 150] [--profile] [--json FILE] [the case's own options]
//
// CASE:
// - results: the review of a game with no stored result. A worker of this script answers each search with the stored
//   result (and at 256 visits before 512, as the engine's slices do), one answer each --pace ms (twice as long at a
//   rate of 2 or more), so that each makes a batch of its own (analysis.svelte.ts, BATCH_MS).
// - board: the analysis page with the game's line and its stored results, at 1024 visits: the engine's answers for the
//   position on screen, a slice each, 30 of them. --debug prints, after 30 s, what the page's workers got and the
//   page's text, then ends the script.
// - calibrate: a fixed loop, to read what --rate does to the CPU and the wall time.
// - start: the same review up to its first search: the time from the engine's manifest to the pool and to the search.
// - again: a review snapshot (an earlier engine's review), then Review again: the heap after a garbage collection.
//   --heap also writes the heap's snapshot after the review, to open in the browser's tools.
// - games: the Review tab with each count of --games (10,100,500) of kept games of 120 moves, in place of --game. With
//   --reopen, its second opening: the tab, About, then the tab again.
// - steps: STEPS steps through a done review, one each 500 ms: the work in the 200 ms of the win chance's transition.
//   With --mistak, Mistak's stored review on MISTAK_BASE_URL: its bar has three parts (ShareBar.svelte, `draw`).
//   --phone takes a phone's viewport (390 x 844), and --still turns every transition of the page off.
//
// The CPU time is the main thread's (a trace's `tdur`, thread ticks), the wall time the task's (`dur`). Each case runs
// RUNS times at each rate, and prints each figure's median and range. Run it as a job of scripts/machine run: a busy
// machine moves the figures by 20% and more between runs on different hours, so compare a base and a change measured
// in one job. --profile gives the functions' shares in place of a trace: each function's time with what it calls, by
// its place in the source (the build's source maps), and PARTS' times.
//
// The 4x caution on Windows. --rate slows the page's CPU (Emulation.setCPUThrottlingRate). On Windows the browser
// slows the thread by suspending it: a task's CPU time stays about the same and its wall time grows. The calibrate
// case measured a fixed loop at 377 ms of CPU and 403 ms of wall at 1x, and at 398 ms of CPU and 1753 ms of wall at 4x.
// So at 4x hold the wall time (or 4.3 times the CPU time) against a limit, such as the Long Tasks API's 50 ms, and not
// the CPU time. Measure the calibrate case again on another machine before you compare its 4x figures with these.
import { chromium } from "@playwright/test";
import { readFileSync, writeFileSync } from "node:fs";
import { SourceMap } from "node:module";
import { readAnalysisKey } from "@abstractclass/analysis/cache.ts";
import { STORES, NAME } from "@abstractclass/storage/db.ts";
import config from "../../../hedgeschool/playwright.config.ts";
import { CYANOTYPE, LITE, STORED, WHOLE_STORED, putResults, readStored, testRecord }
  from "../../../hedgeschool/tests/cyanotype-review.ts";
import { earlierReview, loadReviewFile } from "../../../hedgeschool/tests/review-file.ts";
import { moveName } from "../../src/lib/game/notation.ts";
import { DISPLAY_KEY, ENGINE_KEY } from "../../src/lib/site.ts";

const args = process.argv.slice(2), CASE = args[0];
const option = (name, fallback) => { const k = args.indexOf(`--${name}`); return k < 0 ? fallback : args[k + 1]; };
const RUNS = Number(option("runs", "5")),
  RATES = option("rate", "1,4").split(",").map(Number), PROFILE = args.includes("--profile");
const PACE = Number(option("pace", "150")), STEPS = 30, GAMES = option("games", "10,100,500").split(",").map(Number);
const ON_MISTAK = args.includes("--mistak"), SITE = ON_MISTAK ? process.env.MISTAK_BASE_URL : CYANOTYPE;

// The two games with their results. WHOLE_STORED holds no ownership, which a real result has: each
// takes one of STORED's.
const short = readStored(STORED).analyses, maps = short.map(([, a]) => a.ownership).filter(Boolean);
const GAME = {
  short: { record: testRecord(20), results: short.filter(([k]) => !readAnalysisKey(k).map) },
  long: { record: testRecord(Infinity),
    results: readStored(WHOLE_STORED).analyses.map(([k, a], i) => [k, { ...a, ownership: maps[i % maps.length] }]) },
};
const names = option("game", "short,long").split(",");

/** A stored result as the engine's reply that gave it (reply.ts, toAnalysis, the other way). */
function replyOf(a) {
  const name = m => (m === null ? "pass" : moveName(m)), n = a.ownership?.length;
  return { id: "a", isDuringSearch: false,
    rootInfo: { currentPlayer: "b", visits: a.visits, winrate: a.blueWin, scoreLead: a.lead,
      scoreSelfplay: a.margin, scoreStdev: a.spread },
    moveInfos: a.candidates.map((c, order) => ({ move: name(c.edge), order, visits: c.visits,
      edgeVisits: c.visits, winrate: c.blueWin, scoreLead: c.lead, scoreSelfplay: c.margin, scoreStdev: 0,
      prior: c.prior, lcb: c.blueWin, utility: 0, pv: c.line.map(name),
      ...(c.lineVisits ? { pvVisits: c.lineVisits, pvEdgeVisits: c.lineVisits } : {}),
      ...(c.twinOf !== undefined ? { isSymmetryOf: name(c.twinOf) } : {}) })),
    ...(n ? { ownership: a.ownership.slice(0, n - 3).map(v => v / 100),
              view: { q: a.ownership[n - 3], r: a.ownership[n - 2], orientation: a.ownership[n - 1], radius: 33 } }
          : {}) };
}
/** The replies by position, then by visits. */
function replies(results) {
  const out = {};
  for (const [key, a] of results) { const k = readAnalysisKey(key); (out[k.moves] ??= {})[k.visits] = replyOf(a); }
  return out;
}

/** In the page: the search workers' searches go to one worker that answers from `table`, one answer each `pace` ms. */
function replay({ table, pace }) {
  const Real = window.Worker, t = window.__cost = { workers: [], first: 0, answers: 0, unknown: 0, seen: [] };
  const code = `const table = ${JSON.stringify(table)}, queue = []; let timer = null;
    const next = () => { const m = queue.shift(); if (!m) { timer = null; return; }
      postMessage(m); timer = setTimeout(next, ${pace}); };
    const put = m => { queue.push(m); timer ??= setTimeout(next, ${pace}); };
    onmessage = ({ data: { w, m } }) => {
      const q = m.request, at = table[(q.moves ?? []).join(" ")], deep = at && (at[q.maxVisits] ?? at[512] ?? at[32]);
      const of = visits => ({ ...deep, rootInfo: { ...deep.rootInfo, visits } });
      if (!deep) {
        put({ w, data: { type: "reply", id: m.id, reply: { id: "a", error: "no stored result" }, ms: 1, memory: 1 } });
        return;
      }
      if (q.slice) for (let v = q.slice.visits; v < q.maxVisits; v += q.slice.visits)
        put({ w, data: { type: "partial", id: m.id, reply: of(v), ms: 1 } });
      put({ w, data: { type: "reply", id: m.id, reply: of(q.maxVisits), ms: 1, memory: 1 } });
    };`;
  let stub = null;
  const all = [];
  window.Worker = class extends Real {
    constructor(url, options) { super(url, options); this.n = all.push(this) - 1; t.workers.push(performance.now()); }
    postMessage(m, ...rest) {
      if (t.seen.length < 60)
        t.seen.push(`${this.n} ${m?.type} ${m?.request?.action ?? ""} ${m?.request?.maxVisits ?? ""}`);
      // The rules' checks (a search of 1 visit, such as the line's check) go to the engine, as do all but searches
      if (!(m?.request?.maxVisits >= 32)) { if (m?.type !== "stop") super.postMessage(m, ...rest); return; }
      t.first ||= performance.now();
      if (!stub) {
        stub = new Real(URL.createObjectURL(new Blob([code])));
        stub.onmessage = ({ data }) => {
          t.answers++;
          if (data.data.reply.error) t.unknown++;
          performance.mark("answer");
          all[data.w].dispatchEvent(new MessageEvent("message", { data: data.data }));
        };
      }
      stub.postMessage({ w: this.n, m });
    }
  };
}

const browser = await chromium.launch(config.projects.find(p => p.name === "chromium").use.launchOptions);
const out = [];
const median = v => v.length ? [...v].sort((a, b) => a - b)[Math.floor((v.length - 1) / 2)] : NaN;
const sum = v => v.reduce((s, x) => s + x, 0);
const said = v => `${median(v).toFixed(1)} (${Math.min(...v).toFixed(1)}-${Math.max(...v).toFixed(1)})`;

/** A page of a new context with the engine's settings kept, and with the games and results in its store. */
async function open(engine, display, games, results, viewport = { width: 1376, height: 952 }) {
  const page = await (await browser.newContext({ viewport })).newPage();
  // An error of the page ends the script: its figures would be of a review that never ends
  page.on("pageerror", e => { console.error(`page error: ${e.stack ?? e}`);
    void browser.close().finally(() => process.exit(1)); });
  await page.goto(new URL("/about", SITE).href);
  await page.evaluate(([e, d, s, v]) => { localStorage.setItem(e, s); localStorage.setItem(d, v); },
    [ENGINE_KEY, DISPLAY_KEY, JSON.stringify({ ...LITE, workers: 2, ...engine }), JSON.stringify(display)]);
  await putResults(page, results);
  await page.evaluate(([name, store, games]) => new Promise((resolve, reject) => {
    const o = indexedDB.open(name);
    o.onsuccess = () => {
      const tx = o.result.transaction(store, "readwrite");
      for (const g of games) tx.objectStore(store).put(g, g.id);
      tx.oncomplete = () => { o.result.close(); resolve(); };
      tx.onerror = () => reject(tx.error);
    };
  }), [NAME, STORES.games, games]);
  const cdp = await page.context().newCDPSession(page);
  return { page, cdp };
}
const stored = (id, record) => ({ version: 1, id, record, added: new Date(1.79e12 + id.length * 1e6).toISOString() });
const slow = (cdp, rate) => cdp.send("Emulation.setCPUThrottlingRate", { rate });

/** Runs `work` with a trace or a CPU profile of the page's main thread. */
async function watch({ page, cdp }, work) {
  if (PROFILE) {
    await cdp.send("Profiler.enable");
    await cdp.send("Profiler.setSamplingInterval", { interval: 200 });
    await cdp.send("Profiler.start");
    await work();
    return { profile: (await cdp.send("Profiler.stop")).profile };
  }
  await browser.startTracing(page, { categories: ["devtools.timeline", "disabled-by-default-devtools.timeline",
    "toplevel", "blink.user_timing"] });
  await work();
  return { trace: JSON.parse(String(await browser.stopTracing())).traceEvents };
}

/** The main thread's tasks of the trace: each one's start, wall and CPU time in ms, and the page's marks. */
function tasksOf(trace) {
  const mains = trace.filter(e => e.name === "thread_name" && e.args.name === "CrRendererMain")
    .map(e => `${e.pid} ${e.tid}`);
  const by = new Map(mains.map(k => [k, []]));
  for (const e of trace) if (e.ph === "X" && /RunTask$/.test(e.name)) by.get(`${e.pid} ${e.tid}`)?.push(e);
  const [main, events] = [...by].sort((a, b) => sum(b[1].map(e => e.dur)) - sum(a[1].map(e => e.dur)))[0];
  const ms = e => ({ at: e.ts / 1000, wall: (e.dur ?? 0) / 1000, cpu: (e.tdur ?? 0) / 1000 });
  const on = trace.filter(e => `${e.pid} ${e.tid}` === main);
  return { tasks: events.map(ms).sort((a, b) => a.at - b.at),
           marks: on.filter(e => e.cat?.includes("blink.user_timing"))
             .map(e => ({ name: e.name, at: e.ts / 1000 })).sort((a, b) => a.at - b.at),
           of: name => on.filter(e => e.ph === "X" && e.name === name).map(ms) };
}

// The parts that a profile names, each by the text of its line in the source
const PARTS = {
  data: /const data = \$derived\(game\?\.data\(/,
  review: /\? review\(blueprints, data|data && review\(blueprints, data/,
  deeperPositions: /const deeperPositions = /, warmCache: /function warmCache\b/,
  listGames: /(function|const) listGames\b/,
  readGames: /(function|const) readGames\b/, applyBatch: /applyBatch\(.*\{/,
};
const sourceMaps = new Map();
const partOf = new Map(); // a place's part
const lineText = (map, e) => map.payload.sourcesContent?.[map.payload.sources.indexOf(e.originalSource)]
  ?.split("\n")[e.originalLine] ?? "";
/** Each function's time with what it calls, in ms, by its place in the source, the largest first. */
async function inclusive({ nodes, samples, timeDeltas }) {
  const parent = new Map(), node = new Map(nodes.map(n => [n.id, n]));
  for (const n of nodes) for (const c of n.children ?? []) parent.set(c, n.id);
  const place = new Map();
  for (const n of nodes) {
    const { url, lineNumber, columnNumber, functionName } = n.callFrame;
    if (!url.startsWith("http")) { place.set(n.id, functionName || "?"); continue; }
    if (!sourceMaps.has(url)) sourceMaps.set(url, await fetch(`${url}.map`)
      .then(r => r.json()).then(m => new SourceMap(m), () => null));
    const map = sourceMaps.get(url), e = map?.findEntry(lineNumber, columnNumber);
    place.set(n.id, e?.originalSource ? `${e.originalSource.split("/").slice(-2).join("/")}:${e.originalLine + 1}`
      : `${url.split("/").at(-1)} ${functionName}`);
    if (e?.originalSource && !partOf.has(place.get(n.id)))
      partOf.set(place.get(n.id), Object.keys(PARTS).find(k => PARTS[k].test(lineText(map, e))));
  }
  const total = new Map();
  samples.forEach((id, i) => {
    const seen = new Set();
    for (let n = id; n !== undefined; n = parent.get(n)) seen.add(place.get(n));
    for (const p of seen) total.set(p, (total.get(p) ?? 0) + timeDeltas[i] / 1000);
  });
  return [...total].sort((a, b) => b[1] - a[1]);
}
const show = async (label, profile) => {
  const list = await inclusive(profile);
  writeFileSync(`${option("json", "cost")}-${label.replaceAll(/\W+/g, "-")}.profile.json`, JSON.stringify(list));
  const parts = Object.fromEntries(Object.keys(PARTS).map(k => [k, 0]));
  for (const [p, t] of list) if (partOf.get(p)) parts[partOf.get(p)] = Math.max(parts[partOf.get(p)], t);
  const time = name => list.find(([p]) => p === name)?.[1] ?? 0;
  return { ...parts, busy: time("(root)") - time("(idle)") };
};
const note = (label, values) => { out.push({ label, ...values });
  console.log(label, Object.entries(values).map(([k, v]) => `${k} ${Array.isArray(v) ? said(v) : v}`).join(", ")); };
const runs = async (label, run) => {
  const all = {};
  for (let i = 0; i < RUNS; i++)
    for (const [k, v] of Object.entries((await run(`${label} run ${i + 1}`)) ?? {})) (all[k] ??= []).push(v);
  note(label, all);
};
const reviewed = page => page.getByText(/^Review done/).waitFor({ timeout: 6 * 60_000 });

/** Waits until the answers stop, or `most` of them came. It asks once a second: Playwright's own waits read the page in
 *  each frame, which would count as the page's work. */
async function answered(page, most = Infinity) {
  for (let last = -1, still = 0, waited = 0; still < 5; waited++) {
    if (waited > 600 || (waited > 120 && last <= 0)) throw new Error(`the engine's answers: ${last} after ${waited} s`);
    await new Promise(r => setTimeout(r, 1000));
    const n = await page.evaluate(() => window.__cost?.answers ?? 0);
    if (n >= most) return;
    still = n > 0 && n === last ? still + 1 : 0;
    last = n;
  }
}
/** The work of each answer: the tasks from its mark to the next one's, at most `pace` ms. */
function perAnswer(trace, pace) {
  const { tasks, marks } = tasksOf(trace), at = marks.filter(m => m.name === "answer").map(m => m.at);
  const each = at.map((from, i) => tasks.filter(t => t.at + t.wall >= from
    && t.at + t.wall < Math.min(at[i + 1] ?? Infinity, from + pace)));
  const cpu = each.map(t => sum(t.map(x => x.cpu))), most = k => each.map(t => Math.max(0, ...t.map(x => x[k])));
  return { cpuPerAnswer: median(cpu), cpuMost: Math.max(...cpu),
           taskCpuMedian: median(most("cpu")), taskCpuMost: Math.max(...most("cpu")),
           taskWallMedian: median(most("wall")), taskWallMost: Math.max(...most("wall")),
           over50: most("wall").filter(x => x > 50).length,
           over50Cpu: most("cpu").filter(x => x > 50).length, cpuAll: sum(cpu) };
}
/** What a case of the engine's answers gives: their count, and the profile's parts or the work of each answer. */
async function answersOf(p, seen, label, pace) {
  const { answers, unknown } = await p.page.evaluate(() => window.__cost);
  await p.page.context().close();
  return { answers, unknown, ...(seen.profile ? await show(label, seen.profile) : perAnswer(seen.trace, pace)) };
}

const cases = {
  async calibrate(_, rate) {
    const p = await open({ on: false }, {}, [], []);
    await slow(p.cdp, rate);
    const seen = await watch(p, () => p.page.evaluate(() => new Promise(done => setTimeout(() => {
      performance.mark("answer");
      let x = 0;
      for (let i = 0; i < 1e8; i++) x = (x * 31 + i) | 0;
      done(x);
    }))));
    await p.page.context().close();
    const { tasks } = tasksOf(seen.trace), t = tasks.reduce((a, b) => (b.wall > a.wall ? b : a));
    return { cpu: t.cpu, wall: t.wall };
  },
  async board(name, rate, label) {
    // The board searches the position on screen past its stored result (512 visits), in slices: each slice an answer
    const p = await open({ on: true, visits: 1024 }, {}, [], GAME[name].results), pace = PACE * Math.min(rate, 2);
    await p.page.addInitScript(replay, { table: replies(GAME[name].results), pace });
    await slow(p.cdp, rate);
    const seen = await watch(p, async () => {
      await p.page.goto(new URL(`/analysis#${new URLSearchParams({ record: GAME[name].record })}`, SITE).href);
      if (args.includes("--debug")) {
        await p.page.waitForTimeout(30_000);
        console.log(JSON.stringify(await p.page.evaluate(() => window.__cost)),
          (await p.page.locator("main").innerText()).slice(0, 600));
        process.exit(0);
      }
      await answered(p.page, 30);
    });
    return answersOf(p, seen, label, pace);
  },
  async results(name, rate, label) {
    const p = await open({ on: true }, {}, [stored("cost", GAME[name].record)], []);
    const pace = PACE * Math.min(rate, 2);
    await p.page.addInitScript(replay, { table: replies(GAME[name].results), pace });
    await slow(p.cdp, rate);
    const seen = await watch(p, async () => {
      await p.page.goto(new URL("/review#game=cost", SITE).href);
      await answered(p.page);
    });
    await reviewed(p.page); // the whole review ran
    return answersOf(p, seen, label, pace);
  },
  async start(name, rate, label) {
    const p = await open({ on: true }, {}, [stored("cost", GAME[name].record)], []);
    await p.page.addInitScript(replay, { table: replies(GAME[name].results), pace: PACE });
    await slow(p.cdp, rate);
    const seen = await watch(p, async () => {
      await p.page.goto(new URL("/review#game=cost", SITE).href);
      await p.page.waitForFunction(() => window.__cost.first > 0, null, { timeout: 120_000 });
    });
    const t = await p.page.evaluate(() => ({ ...window.__cost,
      manifest: performance.getEntriesByName(new URL("/engine/manifest.json", location.href).href)[0]?.responseEnd }));
    await p.page.context().close();
    if (seen.profile) return show(label, seen.profile);
    const { tasks } = tasksOf(seen.trace);
    return { rulesWorker: t.workers[0], searchWorker: t.workers[1], firstSearch: t.first, manifest: t.manifest,
             manifestToPool: t.workers[1] - t.manifest, poolToSearch: t.first - t.workers[1],
             longestTask: Math.max(...tasks.map(x => x.wall)) };
  },
  async again(name, rate) {
    const file = JSON.parse(readFileSync(STORED, "utf8"));
    const path = `${option("json", "cost")}-${name}-file.json`;
    writeFileSync(path, JSON.stringify({ ...file, record: name === "short" ? file.record : GAME.long.record,
      analyses: GAME[name].results }));
    const p = await open({ on: true }, {}, [], []);
    await p.page.addInitScript(replay, { table: replies(GAME[name].results), pace: 20 });
    await slow(p.cdp, rate);
    await p.page.goto(new URL("/review", SITE).href);
    await loadReviewFile(p.page, earlierReview(path));
    await p.page.waitForURL(/#game=/, { timeout: 60_000 });
    const again = p.page.getByRole("button", { name: "Review again" });
    await again.waitFor({ timeout: 120_000 });
    const heap = async () => {
      await p.page.waitForTimeout(1500);
      for (let i = 0; i < 3; i++) await p.cdp.send("HeapProfiler.collectGarbage");
      return (await p.cdp.send("Runtime.getHeapUsage")).usedSize / 1e6;
    };
    const snapshotMB = await heap();
    await again.click();
    await reviewed(p.page);
    const doneMB = await heap();
    if (args.includes("--heap")) {
      const parts = [];
      p.cdp.on("HeapProfiler.addHeapSnapshotChunk", ({ chunk }) => parts.push(chunk));
      await p.cdp.send("HeapProfiler.takeHeapSnapshot", { reportProgress: false });
      writeFileSync(`${option("json", "cost")}-${name}.heapsnapshot`, parts.join(""));
    }
    // The same review opened again from the store, with no snapshot before it
    await p.page.reload();
    await reviewed(p.page);
    const freshMB = await heap();
    await p.page.context().close();
    return { snapshotMB, doneMB, freshMB };
  },
  async games(count, rate, label) {
    const tags = i => GAME.long.record.replace(/\[Event "[^"]*"\]/, `[Event "Game ${i}"]`);
    const p = await open({ on: false }, {}, Array.from({ length: count }, (_, i) => stored(`cost${i}`, tags(i))), []);
    await slow(p.cdp, rate);
    let wall = 0;
    // It shows once the list does (ReviewHome.svelte).
    const listed = () => p.page.locator("footer").waitFor({ timeout: 120_000 });
    const nav = name => p.page.getByRole("navigation").getByRole("link", { name, exact: true }).first();
    if (args.includes("--reopen")) {
      await p.page.goto(new URL("/review", SITE).href);
      await listed();
      await nav("About").click();
      await p.page.waitForURL(/\/about/);
      await p.page.waitForTimeout(500);
    }
    const seen = await watch(p, async () => {
      const from = await p.page.evaluate(() => performance.now());
      if (args.includes("--reopen")) await nav("Review").click();
      else await p.page.goto(new URL("/review", SITE).href);
      await p.page.waitForURL(/\/review/);
      await listed();
      wall = await p.page.evaluate(() => performance.now()) - (args.includes("--reopen") ? from : 0);
      await p.page.waitForTimeout(500);
    });
    await p.page.context().close();
    if (seen.profile) return show(label, seen.profile);
    const { tasks } = tasksOf(seen.trace);
    return { cpuAll: sum(tasks.map(t => t.cpu)), longestTask: Math.max(...tasks.map(t => t.wall)),
             longestCpu: Math.max(...tasks.map(t => t.cpu)), toList: wall };
  },
  async steps(name, rate, label) {
    const phone = args.includes("--phone");
    if (ON_MISTAK) name = "short"; // its one stored review, from its file
    const p = await open({ on: false }, {}, [stored("cost", GAME[name].record)], GAME[name].results,
      phone ? { width: 390, height: 844 } : undefined);
    if (args.includes("--still")) await p.page.addInitScript(() => addEventListener("DOMContentLoaded", () => {
      document.head.append(Object.assign(document.createElement("style"),
        { textContent: "*{transition:none!important}" }));
    }));
    if (ON_MISTAK) {
      await p.page.evaluate(() => localStorage.setItem("mistak:engine:1", JSON.stringify({ on: false, gpu: "off" })));
      await p.page.goto(new URL("/review", SITE).href);
      await loadReviewFile(p.page, "tests/fixtures/mistak-review.json");
      await p.page.waitForURL(/#game=/, { timeout: 60_000 });
      await p.page.getByText(/^Review done|^Reviewed on /).waitFor({ timeout: 120_000 });
    } else {
      await p.page.goto(new URL("/review#game=cost", SITE).href);
      await reviewed(p.page);
    }
    await p.page.waitForTimeout(1000);
    await slow(p.cdp, rate);
    await p.page.evaluate(() => {
      window.__widths = 0;
      document.addEventListener("transitionrun", e => { if (e.propertyName === "width" || e.propertyName === "height")
        window.__widths++; }, true);
    });
    const seen = await watch(p, () => p.page.evaluate(async n => {
      for (let i = 0; i < n; i++) {
        performance.mark("step");
        const key = i % 28 < 14 ? "ArrowRight" : "ArrowLeft"; // Mistak's game has 15 plies: forward, then back
        document.body.dispatchEvent(new KeyboardEvent("keydown", { key, code: key, bubbles: true }));
        await new Promise(r => setTimeout(r, 500));
      }
    }, STEPS));
    const transitions = await p.page.evaluate(() => window.__widths);
    await p.page.context().close();
    if (seen.profile) return show(label, seen.profile);
    return { transitions, ...framesOf(seen.trace) };
  },
};
/** The frames of the 300 ms after each step, but the step's own work (its first 60 ms, 4 times as long when slowed). */
function framesOf(trace) {
  const { tasks, marks, of } = tasksOf(trace), steps = marks.filter(m => m.name === "step").map(m => m.at);
  const between = (list, a, b) => list.filter(t => t.at >= a && t.at < b);
  const first = steps.map(s => between(tasks, s - 20, s + 60)),
    rest = steps.map(s => between(tasks, s + 60, s + 300).filter(t => t.wall > 0.2));
  const layouts = steps.map(s => between(of("Layout"), s + 60, s + 300).length);
  return { stepTask: median(first.map(t => Math.max(0, ...t.map(x => x.wall)))),
           frames: median(rest.map(t => t.length)),
           frameCpu: median(rest.flat().map(t => t.cpu)), frameWall: median(rest.flat().map(t => t.wall)),
           frameMost: Math.max(0, ...rest.flat().map(t => t.wall)),
           transitionCpu: median(rest.map(t => sum(t.map(x => x.cpu)))), layouts: median(layouts) };
}

try {
  for (const name of CASE === "games" ? GAMES : names) for (const rate of RATES) {
    const label = `${CASE} ${name} at 1/${rate} speed`;
    await runs(label, run => cases[CASE](name, rate, run));
  }
  const json = option("json", "");
  if (json) writeFileSync(`${json}-${CASE}${PROFILE ? "-parts" : ""}.json`, JSON.stringify(out));
} finally {
  await browser.close();
}
