// Checks the search of a try in learning from mistakes (analysis.svelte.ts, playTry;
// docs/design/35-learning-from-mistakes.md, item 4): its two looks by the worker's clock, what it does while the engine
// is off, busy or failed, what a stop leaves for later, and that a try with no verdict reaches neither the player's tree
// nor the store. Run: npm test.
import { afterEach, beforeEach, mock, test } from "node:test";
import assert from "node:assert/strict";
import "./testing/svelteModules.ts";
import type { EnginePool } from "@abstractclass/engine/pool.ts";
import { STORES, dbGet, dbPut } from "@abstractclass/storage/db.ts";
import { memoryDb } from "@abstractclass/storage/memoryDb.ts";
import { LABEL_VISITS, MAP_VISITS, analysisKey, cachePut, keyMoves } from "./cache.ts";
import type { Game } from "./game.ts";
import type { KeptBranches, KeptNode } from "./kept.ts";
import { learnAfter, learnStart, momentOpen, momentsOf, type LearnEvent } from "./learn.ts";
import { review, type Analysis } from "./model.ts";
import { reply, wordFields, words, type Words } from "./testing/game.ts";
import { fakePool, turns } from "./testing/pool.ts";
import { moverOf, turnFromCount } from "./turns.ts";

memoryDb(queueMicrotask); // its transactions complete in microtasks: the tests mock setTimeout

const { BATCH_MS, GameAnalysis } = await import("./analysis.svelte.ts");

/** Enclosure's turns, with moves as words: Blue's a, Red's b c, then Blue's d e. Red's turn lost 0.30 of win chance: it is
 *  the moment, from position 1, where the engine's best turn is x y. */
const twos: Game<Words> = { ...words, turn: turnFromCount };
const GAME = ["a", "b", "c", "d", "e"];
const WINS = [0.5, 0.5, 0.5, 0.8, 0.8, 0.8]; // Blue's win chance at each position
const DEPTH = 512; // the review's
const GOOD = 0.52, BAD = 0.6; // Blue's win chance after a try that loses 0.02, and after one that loses 0.10

const analysis = (blueWin: number, visits = DEPTH, line = ["x", "y"]): Analysis<string> =>
  ({ blueWin, visits, candidates: [{ edge: line[0], visits, blueWin, line }] });
/** The engine's first choice d wins `blueWin` for Blue, and its second choice z 0.2 less. */
const onlyGood = (blueWin: number): Analysis<string> => {
  const choice = (edge: string, w: number) => ({ edge, visits: DEPTH / 2, blueWin: w, line: [edge] });
  return { ...analysis(blueWin), candidates: [choice("d", blueWin), choice("z", blueWin - 0.2)] };
};
const win = (visits: number, blueWin: number) => ({ rootInfo: { ...reply(visits).rootInfo, winrate: blueWin } });

/** The rules of the game: a line that ends with "end" ends the game, with Red ahead. `traps`: the lines at which the
 *  engine fails. `hold` keeps the answers back until `release`, or until the function that it gives is called. */
function rulesOf(traps: string[] = []) {
  let held: Promise<void> | null = null, release = () => {};
  return {
    hold() { held = new Promise(resolve => (release = resolve)); return release; },
    release() { held = null; release(); },
    async describeGame(q: { moves: string[] }, from = 0) {
      await held;
      if (traps.includes(q.moves.join(" "))) throw new Error("RuntimeError: unreachable");
      return { reply: { positions: Array.from({ length: q.moves.length + 1 - from }, (_, j) => {
        const k = from + j, over = q.moves[k - 1] === "end";
        return { ...wordFields(k, over), mover: moverOf(k).player, scores: (over ? [0, 9] : [0, 0]) as [number, number] };
      }) } };
    },
  };
}

let games = 0;
/** The game with its review done, on `engines` engines: each position's result is in the store. `kept`: the variations of
 *  an earlier visit. `on`: the engine's switch. `stored`: Blue's win chance and the visits of results in the store, by
 *  line. `wins`: Blue's win chance at each position of the game. Red's moment is open, and `play` tries a line from the
 *  start, as the page does: the mode's state (learn.ts) hears each event. `tree`: the variations on the screen. `own`:
 *  the player's, which the page's exports and links read. `kept`: those in the store. `great`: Blue's last turn, d e, is
 *  the only good one, so the review asks for its Great's confirmation, the search after z. */
async function opened({ engines, kept = [], on = true, stored = {}, traps = [], unit = "turn", wins = WINS, great = false }: {
  engines?: number; kept?: KeptNode[]; on?: boolean; stored?: Record<string, [number, number]>; traps?: string[];
  unit?: "turn" | "edge"; wins?: number[]; great?: boolean;
} = {}) {
  const { pool, searches } = fakePool(engines), rules = rulesOf(traps), id = `try${++games}`;
  Object.assign(pool, { rules });
  const put = (p: EnginePool, line: string[], a: Analysis<string>) =>
    cachePut(analysisKey(p.search!, p.model!.sha256, keyMoves(null, line, 0), a.visits), a);
  const reviewed = async (p: EnginePool) => {
    for (const [i, w] of wins.entries()) await put(p, GAME.slice(0, i), great && i === 3 ? onlyGood(w) : analysis(w));
  };
  await reviewed(pool);
  for (const [line, [w, visits]] of Object.entries(stored)) await put(pool, line.split(" "), analysis(w, visits));
  await dbPut(STORES.games, id, {});
  await dbPut(STORES.branches, id, { version: 2, nodes: kept } satisfies KeptBranches);
  const game = new GameAnalysis(twos, pool, GAME, id);
  game.setReview(DEPTH);
  game.setPaused(!on);
  await game.start();
  await game.sweep();
  assert.equal(searches.length, 0); // the store has the whole review
  const moments = momentsOf(review(twos, game.data({ blue: "Blue", red: "Red" })!, "lead", LABEL_VISITS), unit, 1);
  assert.equal(moments.length, 1);
  let state = learnStart(moments);
  const events: string[] = [];
  const tell = (e: LearnEvent<Words>) => {
    events.push(e.type === "engine" ? e.now : e.type === "judged" ? (e.verdict === "deeper" ? "deeper" : e.verdict.kind) : e.type);
    state = learnAfter(state, e);
  };
  game.openMoment(momentOpen(state));
  return {
    game, pool, searches, rules, events, reviewed, tell, moment: momentOpen(state),
    get step() { return state.step; },
    get verdict() { return state.verdict; },
    play: async (line: string) => { void game.playTry(line.split(" "), tell); await turns(); },
    back: () => { game.dropTry(); state = learnAfter(state, { type: "back" }); },
    tree: () => Object.keys(game.shownBranches).sort(),
    own: () => Object.keys(game.branches).sort(),
    kept: async () => { await turns(); return (await dbGet<KeptBranches & { version: 2 }>(STORES.branches, id))!.nodes.map(n => n[0]).sort(); },
  };
}
/** A result so far of a search: `visits` at Blue's win chance `blueWin`, `seconds` after its start in the worker. The
 *  page's timers do not run. */
async function slice(search: { partial(v: number, more: object, ms: number): void }, visits: number, blueWin: number, seconds: number) {
  search.partial(visits, win(visits, blueWin), seconds * 1000);
  await turns();
}
/** A search's end, by itself or by the page's stop. */
async function ends(search: { end(v: number, late: boolean, more: object, ms: number): void }, visits: number, blueWin: number, seconds: number) {
  search.end(visits, false, win(visits, blueWin), seconds * 1000);
  await turns();
}

beforeEach(() => mock.timers.enable({ apis: ["setTimeout"] }));
afterEach(() => mock.timers.reset());

test("a try from its first move to its verdict: accepted at the first look, it stays in the tree and is kept", async () => {
  const t = await opened();
  await t.play("a p");
  assert.deepEqual([t.step, t.searches.length], ["first", 0]); // a turn's first move has no verdict and no search
  await t.play("a p q");
  assert.equal(t.step, "evaluating");
  const [search] = t.searches;
  assert.deepEqual([search.moves, search.query.maxVisits], [["a", "p", "q"], DEPTH]);
  await slice(search, 480, GOOD, 9.9);
  mock.timers.tick(BATCH_MS);
  assert.equal(t.step, "evaluating"); // not before 10 seconds, however many visits
  assert.deepEqual([t.tree(), t.own(), await t.kept()], [["a p", "a p q"], [], []]);
  await slice(search, 496, GOOD, 10);
  assert.equal(t.step, "accepted");
  assert.ok(t.verdict?.kind === "accepted" && Math.abs(t.verdict.loss - 0.02) < 1e-9);
  assert.equal(search.stopped, true);
  for (const nodes of [t.tree(), t.own(), await t.kept()]) assert.deepEqual(nodes, ["a p", "a p q"]);
  assert.equal(t.game.branches["a p q"].analysis?.visits, 496); // with its analysis
  assert.deepEqual(t.events, ["play", "play", "waiting", "running", "accepted"]);
});

test("a try that the first look does not accept waits for the second, at the review's depth, and leaves when refused", async () => {
  const t = await opened();
  await t.play("a p");
  await t.play("a p q");
  await slice(t.searches[0], 288, BAD, 10);
  assert.equal(t.step, "deeper");
  await slice(t.searches[0], 352, GOOD, 15); // between the two looks, a result that is high by chance accepts nothing
  assert.equal(t.step, "deeper");
  await ends(t.searches[0], DEPTH, BAD, 22);
  assert.equal(t.step, "refused");
  assert.deepEqual([t.tree(), await t.kept()], [[], []]);
  assert.equal(t.game.analysisOf(["a", "p", "q"])?.blueWin, BAD); // for the answer to the refused turn
  assert.equal(t.searches.length, 1);
});

test("the second look is after 30 seconds where the review's depth takes longer, and the search ends there", async () => {
  const t = await opened();
  await t.play("a p q");
  await slice(t.searches[0], 256, BAD, 25);
  assert.equal(t.step, "deeper");
  await slice(t.searches[0], 288, BAD, 29.9);
  assert.equal(t.step, "deeper");
  await slice(t.searches[0], 320, BAD, 30);
  assert.deepEqual([t.step, t.searches[0].stopped], ["refused", true]);
});

test("a slow engine with 100 visits at 30 seconds searches on to 256, the least that gives a verdict", async () => {
  const t = await opened();
  await t.play("a p q");
  assert.equal(t.searches[0].maxMs, undefined); // the worker's time limit would end it short of them
  await slice(t.searches[0], 100, GOOD, 30);
  await slice(t.searches[0], 224, GOOD, 67);
  assert.deepEqual([t.step, t.searches[0].stopped], ["evaluating", false]);
  await slice(t.searches[0], 256, BAD, 77);
  assert.deepEqual([t.step, t.searches[0].stopped], ["refused", true]); // one look: both limits have passed
  assert.ok(!t.events.includes("deeper"));
});

test("a search that reaches the review's depth in the first 10 seconds gives its verdict at once", async () => {
  for (const [w, step] of [[GOOD, "accepted"], [BAD, "refused"]] as const) {
    const t = await opened();
    await t.play("a p q");
    await ends(t.searches[0], DEPTH, w, 7);
    assert.equal(t.step, step);
  }
});

test("a search that ends at its depth is judged by that result, not by the slice before it", async () => {
  const t = await opened();
  await t.play("a p q");
  await slice(t.searches[0], 496, GOOD, 9.9);
  mock.timers.tick(BATCH_MS);
  await ends(t.searches[0], DEPTH, BAD, 10.3); // the first look is due too, and that slice would pass it
  assert.equal(t.step, "refused");
});

test("a result in the store at the review's depth judges with no search, also with the engine off, and one under it does not", async () => {
  for (const on of [true, false]) {
    const t = await opened({ on, stored: { "a p q": [GOOD, DEPTH] } });
    await t.play("a p q");
    assert.deepEqual([t.step, t.searches.length], ["accepted", 0]);
    const u = await opened({ on, stored: { "a r s": [BAD, DEPTH], "a u v": [GOOD, DEPTH - 1] } });
    await u.play("a r s");
    assert.deepEqual([u.step, u.searches.length], ["refused", 0]);
    await u.play("a u v");
    assert.deepEqual([u.step, u.searches.length], on ? ["evaluating", 1] : ["off", 0]);
  }
});

test("with the engine off, no search starts, and the verdicts that need none still come", async () => {
  for (const [line, step] of [["a x y", "best"], ["a y x", "best"], ["a c b", "game"], ["a b c", "game"], ["a p end", "accepted"]]) {
    const t = await opened({ on: false });
    await t.play(line);
    assert.deepEqual([line, t.step], [line, step]);
    assert.ok(!t.events.includes("off"));
  }
  const t = await opened({ on: false });
  await t.play("a p q");
  assert.deepEqual([t.step, t.searches.length], ["off", 0]);
  t.game.setPaused(false);
  await turns();
  assert.deepEqual([t.step, t.searches.map(s => s.moves.join(" "))], ["evaluating", ["a p q"]]);
});

test("each edge the first choice of its own search is the engine's best turn: the position between them has its result", async () => {
  const t = await opened({ kept: [["a x", 0]], on: false });
  await t.game.fromStore(t.pool.search!, t.pool.model!.sha256);
  t.game.branches = { "a x": { ...t.game.branches["a x"], analysis: analysis(0.5, DEPTH, ["z"]) } };
  await t.play("a x z");
  assert.equal(t.step, "best");
});

test("by edge, one move is a whole try", async () => {
  // Red's first edge b lost 0.30, from position 1, and Red moves again after it
  const t = await opened({ unit: "edge", wins: [0.5, 0.5, 0.8, 0.8, 0.8, 0.8] });
  await t.play("a q");
  assert.deepEqual([t.step, t.searches[0].moves], ["evaluating", ["a", "q"]]);
  await ends(t.searches[0], DEPTH, GOOD, 7);
  assert.equal(t.step, "accepted");
});

test("a busy pool: the try waits first in the queue, and the wait is no part of its seconds", async () => {
  const t = await opened({ engines: 1 });
  const other = t.pool.run(2, "label", engine => engine.analyse({ moves: ["other"] } as never).done as Promise<unknown>);
  void t.pool.run(9, "ownership", engine => engine.analyse({ moves: ["map"] } as never).done as Promise<unknown>);
  await t.play("a p q");
  assert.deepEqual([t.step, t.searches.length], ["waiting", 1]);
  mock.timers.tick(60_000);
  await turns();
  assert.equal(t.game.trySeconds(["a", "p", "q"]), 0);
  t.searches[0].end(DEPTH);
  await other;
  await turns();
  assert.deepEqual([t.step, t.searches[1].moves], ["evaluating", ["a", "p", "q"]]); // before the map
  await slice(t.searches[1], 300, GOOD, 9);
  assert.equal(t.step, "evaluating");
  assert.equal(t.game.trySeconds(["a", "p", "q"]), 9);
});

for (const runs of ["before the moment opens", "while the moment is open"])
  test(`one engine: a Great's confirmation that starts ${runs} gives way to a try, and ends after it`, async () => {
    const t = await opened({ engines: 1, great: true });
    if (runs === "before the moment opens") t.game.openMoment(null);
    t.game.confirmGreats();
    await turns();
    t.game.openMoment(t.moment);
    assert.deepEqual([t.searches.length, t.searches[0].moves, t.game.greatChecks], [1, ["a", "b", "c", "z"], { total: 1, done: 0 }]);
    assert.equal(t.searches[0].stopped, false); // it goes on while the player thinks
    await t.play("a p q");
    assert.equal(t.searches[0].stopped, true, "the confirmation gives way");
    assert.deepEqual(t.searches[0].query.slice, { visits: 32 }); // at its slice's end: 4 seconds at 8.5 visits a second
    await ends(t.searches[0], 96, 0.6, 11);
    assert.deepEqual([t.step, t.searches[1].moves], ["evaluating", ["a", "p", "q"]]);
    await ends(t.searches[1], DEPTH, GOOD, 7);
    assert.equal(t.step, "accepted");
    assert.deepEqual([t.searches.length, t.searches[2].moves], [3, ["a", "b", "c", "z"]]); // it runs again
    t.game.openMoment(null);
    await ends(t.searches[2], DEPTH, 0.6, 60);
    mock.timers.tick(BATCH_MS);
    assert.deepEqual(t.game.greatChecks, { total: 1, done: 1 });
  });

test("a map that the page asks for while a moment is open stops a Great's confirmation, which runs again after it", async () => {
  const t = await opened({ engines: 1, great: true });
  t.game.confirmGreats();
  await turns();
  t.game.askOwnership([["a"]]);
  await turns();
  assert.equal(t.searches[0].stopped, true);
  await ends(t.searches[0], 96, 0.6, 11);
  assert.deepEqual(t.searches[1].moves, ["a"]);
  t.searches[1].end(MAP_VISITS, false, { ownership: [0.1] });
  await turns();
  assert.deepEqual([t.game.mapState(["a"]), t.searches.length, t.searches[2].moves], ["ready", 3, ["a", "b", "c", "z"]]);
});

test("a Great's confirmation that still runs as the moment ends stops once more at most, for the position on screen", async () => {
  const t = await opened({ engines: 1, great: true });
  t.game.confirmGreats();
  await turns();
  t.game.openMoment(null);
  t.game.focus(["a"]);
  await turns();
  assert.equal(t.searches[0].stopped, true);
  await ends(t.searches[0], 96, 0.6, 11);
  assert.deepEqual(t.searches[1].moves, ["a"]);
  t.game.focus(["a", "b"]); // the player steps on: the position's search ends, and the next one takes the engine first
  await ends(t.searches[1], 32, 0.5, 4);
  assert.deepEqual(t.searches[2].moves, ["a", "b"]);
  await ends(t.searches[2], t.game.focusVisits, 0.5, 60);
  assert.deepEqual(t.searches[3].moves, ["a", "b", "c", "z"]);
  t.game.focus(["a"]);
  await turns();
  assert.equal(t.searches[3].stopped, false); // no moment is open: nothing stops it now
});

test("the engine off while a moment is open stops a Great's confirmation, and the engine on asks for it again", async () => {
  const t = await opened({ engines: 1, great: true });
  t.game.confirmGreats();
  await turns();
  t.game.setPaused(true);
  assert.equal(t.searches[0].stopped, true);
  t.game.setPaused(false);
  t.game.confirmGreats(); // the page asks as the engine comes on, before the stopped search has ended
  await ends(t.searches[0], 96, 0.6, 11);
  assert.deepEqual([t.searches.length, t.searches[1].moves], [2, ["a", "b", "c", "z"]]);
  await ends(t.searches[1], DEPTH, 0.6, 60);
  mock.timers.tick(BATCH_MS);
  assert.deepEqual(t.game.greatChecks, { total: 1, done: 1 });
});

test("before the network has loaded, a try hears the engine's switch, and its search starts once the engine is ready", async () => {
  const t = await opened({ on: false });
  t.game.engineReady = false; // a review whose labels came from the store opens before the network loads
  await t.play("a p q");
  assert.equal(t.step, "off");
  t.game.setPaused(false);
  await turns();
  assert.deepEqual([t.step, t.searches.length], ["waiting", 0]);
  await t.game.sweep();
  await turns();
  assert.deepEqual([t.step, t.searches.length], ["evaluating", 1]);
});

test("a search that ends by itself gives the verdict, also where the review's depth has grown meanwhile", async () => {
  const t = await opened();
  await t.play("a p q");
  t.game.labelVisits = 2 * DEPTH;
  await ends(t.searches[0], DEPTH, GOOD, 7);
  assert.equal(t.step, "accepted");
});

test("a search that the engine switch stops goes on later: its seconds and its result count", async () => {
  const t = await opened();
  await t.play("a p q");
  await slice(t.searches[0], 288, GOOD, 6);
  t.game.setPaused(true);
  await turns();
  assert.deepEqual([t.step, t.searches[0].stopped], ["off", true]);
  await ends(t.searches[0], 300, GOOD, 6.5); // the slice that ran at the stop: the search has not ended by itself
  mock.timers.tick(BATCH_MS);
  assert.equal(t.step, "off");
  t.game.setPaused(false);
  await turns();
  assert.deepEqual([t.step, t.searches.length], ["evaluating", 2]);
  await slice(t.searches[1], 32, BAD, 3.4);
  assert.equal(t.step, "evaluating");
  await slice(t.searches[1], 64, BAD, 3.5); // 10 seconds in all, and the first search's 300 visits
  assert.equal(t.step, "accepted");
});

test("a first look taken before a stop is not taken again after it", async () => {
  const t = await opened();
  await t.play("a p q");
  await slice(t.searches[0], 288, BAD, 11);
  assert.equal(t.step, "deeper");
  t.game.setPaused(true);
  t.game.setPaused(false);
  await turns();
  assert.equal(t.step, "deeper");
  await slice(t.searches[1], 320, GOOD, 12); // 23 seconds in all
  assert.equal(t.step, "deeper");
  await slice(t.searches[1], 352, GOOD, 19);
  assert.equal(t.step, "accepted");
});

test("another pool: the try waits for it and goes on there, with its seconds and none of the old network's results", async () => {
  const t = await opened();
  await t.play("a p q");
  await slice(t.searches[0], 288, GOOD, 8);
  t.game.dropAnalysis();
  await turns();
  assert.deepEqual([t.step, t.searches[0].stopped], ["waiting", true]);
  await ends(t.searches[0], 300, GOOD, 9);
  const next = fakePool();
  Object.assign(next.pool, { rules: t.rules });
  await t.reviewed(next.pool);
  t.game.usePool(next.pool);
  assert.equal(next.searches.length, 0); // the page sweeps once the network is loaded
  await t.game.sweep();
  await turns();
  assert.deepEqual([t.step, next.searches.map(s => s.moves.join(" "))], ["evaluating", ["a p q"]]);
  await slice(next.searches[0], 64, GOOD, 5); // over 10 seconds in all, with 64 visits
  assert.equal(t.step, "evaluating");
  await slice(next.searches[0], 256, GOOD, 6);
  assert.equal(t.step, "accepted");
});

test("the area map's work asks for no second search of a try", async () => {
  const t = await opened();
  await t.play("a p q");
  t.game.askOwnership([["a", "b", "c"]]); // a map of the first hint, which gives up and is asked for again
  await turns();
  await t.game.sweep(); // the stages again, as another depth starts them
  await turns();
  assert.equal(t.searches.filter(s => s.moves.join(" ") === "a p q").length, 1);
  assert.equal(t.searches[0].stopped, false);
});

/** A try taken back at each step: how it comes there, and the step. */
const TAKEN: [string, (t: Awaited<ReturnType<typeof opened>>) => Promise<void>, { on?: boolean; engines?: number }?][] = [
  ["first", t => t.play("a p")],
  ["off", t => t.play("a p q"), { on: false }],
  ["waiting", async t => {
    void t.pool.run(20, "other", engine => engine.analyse({ moves: ["other"] } as never).done as Promise<unknown>);
    await t.play("a p q");
  }, { engines: 1 }],
  ["evaluating", async t => { await t.play("a p q"); await slice(t.searches[0], 480, GOOD, 9.9); }],
  ["deeper", async t => { await t.play("a p q"); await slice(t.searches[0], 288, BAD, 12); }],
];
for (const [step, reach, options] of TAKEN) {
  test(`a try taken back at the step "${step}" leaves the tree and its search stops, with no verdict after it`, async () => {
    const t = await opened({ ...options, kept: [["a k", 0]] });
    await reach(t);
    assert.equal(t.step, step);
    const heard = t.events.length;
    t.back();
    assert.deepEqual([t.step, t.tree()], ["find", ["a k"]]);
    for (const s of t.searches) await ends(s, DEPTH, GOOD, 40);
    mock.timers.tick(BATCH_MS);
    await turns();
    assert.equal(t.events.length, heard);
    assert.ok(t.searches.every(s => s.moves[0] === "other" || s.stopped));
    assert.deepEqual([t.searches.filter(s => s.moves[0] === "a").length <= 1, t.tree(), await t.kept()], [true, ["a k"], ["a k"]]);
  });
}

test("a try taken back while the rules answer its second move adds nothing", async () => {
  const t = await opened();
  await t.play("a p");
  t.rules.hold();
  await t.play("a p q");
  t.back();
  t.rules.release();
  await turns();
  assert.deepEqual([t.step, t.tree(), t.searches.length], ["find", [], 0]);
});

test("a move that waits for the rules comes through the engine's switch and a search asked for again", async () => {
  for (const meanwhile of [t => t.game.setPaused(true), t => void t.game.sweep()] as ((t: Awaited<ReturnType<typeof opened>>) => void)[]) {
    const t = await opened();
    await t.play("a p q");
    t.rules.hold();
    await t.play("a r");
    meanwhile(t);
    await turns();
    t.rules.release();
    await turns();
    assert.deepEqual([t.events.at(-1), t.tree(), t.searches.at(-1)!.stopped], ["play", ["a r"], true]);
  }
});

test("the player deletes a position of the try's line: the try ends, and the card does not wait for it", async () => {
  // The node above the try, the player's own, and then the try's last position
  for (const at of ["a p", "a p q"]) {
    const t = await opened({ kept: [["a k", 0], ["a p", 1]] });
    await t.play("a p q");
    await t.game.deleteFrom(["a", "k"]); // another line: the try goes on
    assert.equal(t.step, "evaluating");
    await t.game.deleteFrom(at.split(" "));
    const left = at === "a p" ? [] : ["a p"];
    assert.deepEqual([t.step, t.searches[0].stopped, t.tree(), await t.kept()], ["elsewhere", true, left, left]);
    const heard = t.events.length;
    await ends(t.searches[0], 300, GOOD, 7);
    assert.equal(t.events.length, heard);
    t.back();
    await t.play("a p q");
    assert.equal(t.step, "evaluating");
  }
});

test("a start of the try's line deleted while the rules answer leaves no position without it", async () => {
  const t = await opened({ kept: [["a p", 0]] });
  t.rules.hold();
  await t.play("a p q");
  await t.game.deleteFrom(["a", "p"]);
  t.rules.release();
  await turns();
  assert.deepEqual([t.step, t.tree()], ["find", []]);
});

test("the player's own line does not go on from a try's position, where its start was deleted while the rules answer", async () => {
  const t = await opened({ kept: [["a p", 0]] }), answer = t.rules.hold();
  const added = t.game.addLine(["a", "p", "q"]);
  await t.game.deleteFrom(["a", "p"]);
  t.rules.hold();
  t.rules.release(); // the rules answer the try at once
  await t.play("a p");
  answer();
  assert.equal(await added, false);
  assert.deepEqual([t.tree(), t.own(), await t.kept()], [["a p"], [], []]); // the try's position alone
});

test("the move list's edits of a try's position change nothing: it is not the player's yet", async () => {
  const t = await opened({ kept: [["a k", 0]] });
  await t.play("a p q");
  await t.game.promote(["a", "p", "q"]);
  await t.game.judge(["a", "p", "q"]);
  assert.deepEqual([t.game.turnKeys(["a", "p", "q"]), t.own(), await t.kept()], [[], ["a k"], ["a k"]]);
  assert.deepEqual([t.step, t.searches.length], ["evaluating", 1]);
});

test("a first look by turn is none by edge: one line can be a try of two moments", async () => {
  // By turn, Red's moment is b c. By edge, it is c alone, from position 2: b d is a try of both
  const t = await opened();
  await t.play("a b d");
  await slice(t.searches[0], 288, BAD, 12);
  assert.equal(t.step, "deeper");
  t.back();
  const [[turn], [edge]] = (["turn", "edge"] as const).map(unit =>
    momentsOf(review(twos, t.game.data({ blue: "Blue", red: "Red" })!, "lead", LABEL_VISITS), unit, 1));
  assert.deepEqual([edge.start, edge.moves], [2, ["c"]]);
  t.game.openMoment(edge);
  const heard: string[] = [];
  void t.game.playTry(["a", "b", "d"], e => heard.push(e.type === "judged" ? "judged" : e.type === "engine" ? e.now : e.type));
  await turns();
  assert.deepEqual([heard, t.game.trySeconds(["a", "b", "d"])], [["play", "waiting", "running"], 0]);
  t.game.openMoment(turn); // back by turn, that moment's own look and seconds are still there
  await t.play("a b d");
  assert.deepEqual([t.step, t.game.trySeconds(["a", "b", "d"])], ["deeper", 12]);
});

test("another line of the same moment replaces the try, and a shorter one takes a move back", async () => {
  const t = await opened();
  await t.play("a p q");
  await t.play("a p");
  assert.deepEqual([t.tree(), t.searches[0].stopped], [["a p"], true]);
  await t.play("a r");
  assert.deepEqual(t.tree(), ["a r"]);
});

test("a move of a try that the engine fails to play leaves the try as it was, and the page gets the failure", async () => {
  const t = await opened({ traps: ["a p q", "a p q r"] });
  await t.play("a p");
  await assert.rejects(t.game.playTry(["a", "p", "q"], t.tell), /unreachable/);
  assert.deepEqual([t.step, t.tree()], ["first", ["a p"]]);
  await t.play("a p s");
  await assert.rejects(t.game.playTry(["a", "p", "q", "r"], t.tell), /unreachable/);
  await turns();
  assert.equal(t.step, "evaluating"); // its search goes on
  assert.equal(t.searches.at(-1)!.stopped, false);
});

test("the same turn tried again goes on from its seconds, its result and its first look", async () => {
  const t = await opened();
  await t.play("a p q");
  await slice(t.searches[0], 288, BAD, 12);
  mock.timers.tick(BATCH_MS);
  t.back();
  await t.play("a p");
  await t.play("a p q");
  assert.equal(t.step, "deeper"); // no second first look
  await slice(t.searches[1], 32, GOOD, 17.9);
  assert.equal(t.step, "deeper");
  await slice(t.searches[1], 64, GOOD, 18); // 30 seconds in all, and the first search's 288 visits
  assert.equal(t.step, "refused");
});

test("a turn refused before gets its verdict again at once, with no search", async () => {
  const t = await opened();
  await t.play("a p q");
  await slice(t.searches[0], 300, BAD, 31); // short of the review's depth: the store has no result
  assert.equal(t.step, "refused");
  t.game.setPaused(true);
  await t.play("a p q");
  assert.deepEqual([t.events.at(-1), t.events.at(-2), t.searches.length], ["refused", "play", 1]);
  assert.deepEqual(t.tree(), []);
});

test("a refused turn takes away no node that the browser keeps from an earlier visit", async () => {
  for (const kept of [[["a p", 0]], [["a p", 0], ["a p q", 0], ["a p q r", 0]]] as KeptNode[][]) {
    const t = await opened({ kept, stored: { "a p q": [BAD, DEPTH] } }), before = kept.map(n => n[0]);
    await t.play("a p");
    await t.play("a p q");
    assert.equal(t.step, "refused");
    await t.game.addLine(["a", "o"]); // a write of the tree
    assert.deepEqual([t.tree(), await t.kept()], [["a o", ...before], ["a o", ...before]]);
  }
});

test("a try with no verdict yet reaches the store by no write of the tree, also after an engine failure", async () => {
  // With the trap, the engine failed to read the kept line a k l: the kept tree stays as it was (heldTree)
  for (const traps of [[], ["a k l"]]) {
    const kept: KeptNode[] = [["a k", 0], ["a k l", 0], ["b", 1]];
    const t = await opened({ kept, traps }), was = kept.map(n => n[0]);
    assert.equal(t.game.engineError !== "", traps.length > 0);
    await t.play("a p");
    await t.game.addLine(["a", "o"]);
    assert.deepEqual(await t.kept(), [...was.slice(0, 2), "a o", "b"]);
    await t.play("a p q");
    await t.game.promote(["b"]);
    await t.game.judge(["a", "o"]);
    await t.game.deleteFrom(["a", "o"]);
    assert.deepEqual(await t.kept(), was);
    const search = t.searches.find(s => s.moves.join(" ") === "a p q")!;
    await ends(search, DEPTH, BAD, 7);
    assert.equal(t.step, "refused");
    await t.game.addLine(["a", "o"]);
    assert.deepEqual(await t.kept(), [...was.slice(0, 2), "a o", "b"]);
  }
});

test("a turn of the held tree, tried and refused after an engine failure, stays in the store", async () => {
  const kept: KeptNode[] = [["a p", 0], ["a p q", 0], ["a p q r", 0]];
  const t = await opened({ kept, traps: ["a p q r"], stored: { "a p q": [BAD, DEPTH] } });
  assert.deepEqual(t.tree(), []); // the engine did not read them
  await t.play("a p");
  await t.play("a p q");
  assert.equal(t.step, "refused");
  await t.game.addLine(["a", "o"]);
  assert.deepEqual([t.tree(), await t.kept()], [["a o"], ["a o", "a p", "a p q", "a p q r"]]);
});

test("an accepted turn after an engine failure joins the held tree", async () => {
  const t = await opened({ kept: [["a k", 0]], traps: ["a k"], stored: { "a p q": [GOOD, DEPTH] } });
  await t.play("a p q");
  assert.equal(t.step, "accepted");
  assert.deepEqual(await t.kept(), ["a k", "a p", "a p q"]);
});

test("a move that the player adds after a try makes the try's nodes the player's: none of them leaves alone", async () => {
  const t = await opened();
  await t.play("a p q");
  await t.game.addLine(["a", "p", "q", "r"]);
  t.back();
  assert.deepEqual([t.tree(), await t.kept()], [["a p", "a p q", "a p q r"], ["a p", "a p q", "a p q r"]]);
});

test("an engine failure in a try's search: the panel shows it, the try waits with no verdict, and the engine on searches again", async () => {
  const t = await opened();
  await t.play("a p q");
  await slice(t.searches[0], 288, GOOD, 6);
  t.searches[0].fail(new Error("RuntimeError: unreachable"));
  await turns();
  assert.deepEqual([t.step, t.events.at(-1)], ["waiting", "waiting"]);
  assert.match(t.game.engineError, /unreachable/);
  assert.equal(t.game.tryError(["a", "p", "q"]), t.game.engineError);
  assert.equal(t.searches.length, 1); // it does not run again by itself
  t.game.setPaused(true);
  t.game.setPaused(false);
  await turns();
  assert.deepEqual([t.step, t.searches.length, t.game.engineError], ["evaluating", 2, ""]);
  t.searches[1].fail(new Error("RuntimeError: unreachable"));
  await turns();
  t.back();
  assert.deepEqual([t.step, t.game.engineError], ["find", ""]); // the failure goes with the try, and another can come
  await t.play("a r s");
  assert.equal(t.step, "evaluating");
});

test("the page tells the try's own failure from a wait, and from another search's failure on the panel", async () => {
  const t = await opened({ engines: 1 }), path = ["a", "p", "q"];
  t.game.askOwnership([["a", "b", "c"]]);
  await turns();
  t.searches[0].fail(new Error("RuntimeError: another search"));
  await turns();
  const heard: string[] = [];
  const play = () => t.game.playTry(path, e => { if (e.type === "engine") heard.push(`${e.now}: ${t.game.tryError(path)}`); });
  void play();
  await turns();
  assert.match(t.game.engineError, /another search/);
  t.searches[1].fail(new Error("RuntimeError: this one"));
  await turns();
  void play(); // the turn played again: its earlier failure holds no more
  await turns();
  assert.deepEqual(heard, ["waiting: ", "running: ", "waiting: RuntimeError: this one", "waiting: ", "running: "]);
});

test("the opening book's values judge a try with no search, once the book answers", async () => {
  const t = await opened({ on: false });
  let answer = (_: Analysis<string> | undefined) => {};
  t.game.useBook([], () => new Promise(resolve => (answer = resolve)));
  await t.play("a p q");
  assert.equal(t.step, "off");
  answer({ blueWin: GOOD, visits: 512, candidates: [], book: true });
  await turns();
  assert.equal(t.step, "accepted");
});

test("while a moment is open, the focus and the threat stay off, and the review's own searches go on", async () => {
  const t = await opened();
  t.game.openMoment(null);
  t.game.setDepth(1024, 30);
  t.game.focus(["a"]);
  t.game.askThreat(["a"]);
  await turns();
  const [focus, threat] = t.searches;
  assert.deepEqual([focus.moves, threat.moves], [["a"], ["a", "pass"]]);
  const [moment] = momentsOf(review(twos, t.game.data({ blue: "Blue", red: "Red" })!, "lead", LABEL_VISITS), "turn", 1);
  t.game.openMoment(moment);
  assert.deepEqual([focus.stopped, threat.stopped, t.game.learning, t.game.focusing], [true, true, true, null]);
  t.game.setDepth(2048, 30);
  t.game.focus(["a", "b"]);
  t.game.askThreat(["a", "b"]);
  await turns();
  assert.equal(t.searches.length, 2);
  t.game.askOwnership([["a", "b", "c"]]); // the map of the first hint, where an older review lacks it
  await turns();
  assert.deepEqual(t.searches.slice(2).map(s => s.moves), [["a", "b", "c"]]);
  t.game.openMoment(null);
  await turns();
  assert.deepEqual(t.searches.slice(3).map(s => s.moves), [["a", "b", "pass"]]); // the threat that the page asked for last
  t.game.focus(["a", "b"]);
  await turns();
  assert.deepEqual(t.searches.at(-1)!.moves, ["a", "b"]);
});

test("a try with no verdict ends with its moment: the solution shown, the next moment or the mode closed", async () => {
  const t = await opened();
  await t.play("a p q");
  t.game.openMoment(null);
  assert.deepEqual([t.tree(), t.searches[0].stopped], [[], true]);
  await t.play("a p q"); // no moment is open: nothing is tried
  assert.deepEqual([t.tree(), t.searches.length], [[], 1]);
});
