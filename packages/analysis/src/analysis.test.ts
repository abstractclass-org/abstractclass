// Checks the analysis's batch (BATCH_MS in analysis.svelte.ts): a search's results so far and its final result are
// applied together, at most once a batch, the deepest for each position, with what follows a search's end (the stages'
// progress, its mark). And the order of a search's end: the engine takes its next search at once, and the result shows
// in the batch after its write to the store, or once it is stored when no search waits in the pool's queue or when it
// is the label stage's last. And another network: no stage searches on the old network's pool for the new network's
// analysis. And a focus's time limit, which the engine's worker keeps. And a search's budget and the review's steps, met
// only by a result that the store has: not by another search's results so far. And results of shape 5, with no
// ownership: the review opens with them and searches nothing, and the board's ownership comes from a short search of
// its own. Run: npm test.
import { afterEach, beforeEach, mock, test } from "node:test";
import assert from "node:assert/strict";
import "./testing/svelteModules.ts";
import type { AnalysisQuery, AnalysisReply, PositionQuery } from "@abstractclass/engine/protocol.ts";
import type { EnginePool, Work } from "@abstractclass/engine/pool.ts";
import { EngineError } from "@abstractclass/engine/client.ts";
import { BOARD_ID, type KeptBoard } from "./kept.ts";
import { reply, wordFields, wordRules, words } from "./testing/game.ts";
import { fakePool, settle, turns, turnsOfTwo } from "./testing/pool.ts";
import type { Player, PositionInfo } from "./game.ts";
import { LABEL_VISITS, MAP_SLICE, MAP_VISITS, SWEEP_VISITS, analysisKey, cachePut, keyMoves, parentKeyMoves, mapGet, mapPut,
         readAnalysisKey } from "./cache.ts";
import { judgeBranchMove, judgeTurn, review, valuesAfter, type Analysis } from "./model.ts";
import { toAnalysis } from "./reply.ts";
import { STORES, dbGet } from "@abstractclass/storage/db.ts";
import { memoryDb } from "@abstractclass/storage/memoryDb.ts";

const store = memoryDb(queueMicrotask); // its transactions complete in microtasks: the tests mock setTimeout

const { BATCH_MS, GameAnalysis } = await import("./analysis.svelte.ts");

const MOVES = ["a", "b", "c"]; // a game of the test game (testing/game.ts)
/** The rules for MOVES' line. With `over`, the game is over after its last move. */
const rulesOfLine = (over: boolean) => ({ describeGame: async (q: PositionQuery) =>
  ({ reply: { positions: Array.from({ length: q.moves.length + 1 }, (_, k) => wordFields(k, over && k === MOVES.length)) } }) });

/** A game whose sweep has started on `engines` engines: a search of each position, which waits for the test. */
async function sweeping(engines?: number) {
  const { pool, searches } = fakePool(engines);
  const game = new GameAnalysis(words, pool, MOVES, "g");
  await game.start();
  void game.sweep();
  await settle();
  return { game, pool, searches, written: () => store.puts(STORES.analysis).filter(k => readAnalysisKey(String(k)).model === pool.model!.sha256) };
}

beforeEach(() => mock.timers.enable({ apis: ["setTimeout"] }));
afterEach(() => { mock.timers.reset(); store.release(); });

test("a search's final results wait for the batch, and the sweep's progress comes with them", async () => {
  const { game, searches } = await sweeping(1); // the sweep's next searches wait for the engine
  searches[0].end(SWEEP_VISITS);
  await settle();
  searches[1].end(SWEEP_VISITS);
  await turns();
  assert.equal(game.analysis[0], undefined);
  assert.equal(game.swept, 0);
  mock.timers.tick(BATCH_MS);
  assert.deepEqual(game.analysis.slice(0, 2).map(a => a?.visits), [SWEEP_VISITS, SWEEP_VISITS]);
  assert.equal(game.swept, 2);
});

test("every search asks for the ownership of each point, for the area map", async () => {
  const { searches } = await sweeping();
  assert.ok(searches.length > 0);
  assert.ok(searches.every(s => s.query.includeOwnership));
});

test("results of shape 5 open the review with no search, and the board's ownership comes from a short search", async () => {
  const { pool, searches } = fakePool();
  const deep = 16384, model = pool.model!.sha256;
  // Every position at a deep budget, with no ownership, as the site before the area map stored it
  for (let i = 0; i <= MOVES.length; i++)
    await cachePut(analysisKey(pool.search!, model, MOVES.slice(0, i), deep), toAnalysis(words, reply(deep)));
  const game = new GameAnalysis(words, pool, MOVES, "g5");
  await game.start();
  await game.fromStore(pool.search!, model);
  void game.sweep();
  await turns();
  mock.timers.tick(BATCH_MS);
  assert.equal(searches.length, 0); // no review again
  assert.equal(game.labelled, game.passCount);
  assert.ok(game.analysis.slice(0, game.passCount).every(a => a?.visits === deep && !a.ownership));
  // The board shows the position after "a": one short search asks for its ownership alone
  const puts = store.puts(STORES.analysis).length;
  game.askOwnership([["a"]]);
  game.askOwnership([["a"]]); // asked again while it runs
  await turns();
  assert.deepEqual(searches.map(s => [s.query.moves, s.query.maxVisits, s.query.includeOwnership]), [[["a"], MAP_VISITS, true]]);
  searches[0].end(MAP_VISITS, false, { ownership: [0.5, -0.25] });
  await turns();
  assert.deepEqual(game.mapAt(["a"]), [50, -25]);
  assert.equal(game.analysis[1]?.visits, deep); // the result stays the position's
  // The store keeps the map beside the result, with its source
  assert.equal(store.puts(STORES.analysis).length, puts + 1);
  assert.deepEqual(await mapGet(pool.search!, model, ["a"]), { ownership: [50, -25], visits: MAP_VISITS, source: "short search" });
  game.askOwnership([["a"]]); // it has its ownership now
  await turns();
  assert.equal(searches.length, 1);
  // The position after a candidate of "a" that is not in the game: a short search too, as the candidate is pointed at
  game.askOwnership([["a"], ["a", "x"]]);
  await turns();
  assert.deepEqual(searches.at(-1)!.query.moves, ["a", "x"]);
  searches.at(-1)!.end(MAP_VISITS, false, { ownership: [-1, 1] });
  await turns();
  assert.deepEqual(game.mapAt(["a", "x"]), [-100, 100]);
  // A position of a line, two moves from the tree, and one that the engine does not search (an ended game): no map
  game.askOwnership([["a", "x", "y"], ["a", "x", "z"]]);
  await turns();
  const of = (last: string) => searches.find(s => s.query.moves.join(" ") === `a x ${last}`)!;
  of("y").end(MAP_VISITS, false, { ownership: [0, 0] });
  of("z").fail(new Error("the game is over"));
  await turns();
  assert.equal(game.engineError, ""); // not the panel's engine error
  assert.deepEqual(game.mapAt(["a", "x", "y"]), [0, 0]);
  assert.deepEqual([game.hasNoMap(["a", "x", "y"]), game.hasNoMap(["a", "x", "z"])], [false, true]);
  // The review opened again reads the maps from the store, with no search
  const again = new GameAnalysis(words, pool, MOVES, "g5");
  await again.start();
  await again.fromStore(pool.search!, model);
  void again.sweep();
  await turns();
  const before = searches.length;
  again.askOwnership([["a"], ["a", "x"]]);
  await turns();
  assert.equal(searches.length, before);
  assert.deepEqual([again.mapAt(["a"]), again.mapAt(["a", "x"])], [[50, -25], [-100, 100]]);
});

test("the store's result at a line's end is read where the game goes on there, and not where it is over", async () => {
  for (const over of [false, true]) {
    const { pool } = fakePool();
    Object.assign(pool, { rules: rulesOfLine(over) });
    const model = pool.model!.sha256;
    for (let i = 0; i <= MOVES.length; i++)
      await cachePut(analysisKey(pool.search!, model, MOVES.slice(0, i), LABEL_VISITS), toAnalysis(words, reply(LABEL_VISITS)));
    const game = new GameAnalysis(words, pool, MOVES, `end ${over}`);
    await game.start();
    await game.fromStore(pool.search!, model);
    // Each position before a move has its result, and the end only where its position's `over` is false
    assert.deepEqual(Array.from({ length: MOVES.length + 1 }, (_, i) => game.analysis[i]?.visits),
      [...MOVES.map(() => LABEL_VISITS), over ? undefined : LABEL_VISITS], `over: ${over}`);
  }
});

test("the map stage: once the review's stages are done, the maps of the game's positions, from the one on screen", async () => {
  const { pool, searches } = fakePool(1);
  const deep = 16384, model = pool.model!.sha256;
  // Results with no map (stored before the ownership), at every position but the game's end, which is not over
  for (let i = 0; i <= MOVES.length; i++)
    await cachePut(analysisKey(pool.search!, model, MOVES.slice(0, i), deep), toAnalysis(words, reply(deep)));
  const game = new GameAnalysis(words, pool, MOVES, "g6");
  await game.start();
  await game.fromStore(pool.search!, model);
  void game.sweep();
  await turns();
  assert.equal(searches.length, 0);
  assert.equal(game.mapState(["a"]), "unasked");
  game.passMaps(true, ["a", "b"]);
  await turns();
  assert.deepEqual(game.mapPass, { total: game.passCount, done: 0 });
  // The lowest priority, in slices, so that the pool can stop it for a search for the player
  const first = searches.at(-1)!;
  assert.deepEqual([first.query.moves, first.query.maxVisits, !!first.query.slice], [["a", "b"], MAP_VISITS, true]);
  assert.equal(game.mapState(["a", "b"]), "searching");
  assert.equal(game.mapState(["a", "b", "c"]), "waiting"); // queued behind it
  first.end(MAP_VISITS, false, { ownership: [0.5] });
  await turns();
  assert.deepEqual(game.mapAt(["a", "b"]), [50]);
  assert.equal(game.mapState(["a", "b"]), "ready");
  assert.deepEqual(game.mapPass, { total: game.passCount, done: 1 });
  // From the position on screen to the game's end, then back to its start
  assert.deepEqual(searches.at(-1)!.query.moves, ["a", "b", "c"]);
  searches.at(-1)!.end(MAP_VISITS, false, { ownership: [0.1] });
  await turns();
  assert.deepEqual(searches.at(-1)!.query.moves, ["a"]);
  // A search that the pool stopped to give way keeps no map: the pool runs it again
  searches.at(-1)!.stopped = true;
  searches.at(-1)!.end(MAP_VISITS, false, { ownership: [0.2] });
  await turns();
  assert.equal(game.mapAt(["a"]), undefined);
  // The map turned off: the stage stops, and the searches still queued end at once
  game.passMaps(false, ["a", "b"]);
  await turns();
  assert.equal(game.mapPass, null);
  const before = searches.length;
  await turns();
  assert.equal(searches.length, before);
});

/** A game whose results are all stored with no map (stored before the ownership), opened from the store: no search. */
async function noMaps(engines: number, id: string) {
  const { pool, searches, cpu } = fakePool(engines);
  const deep = 16384, model = pool.model!.sha256;
  for (let i = 0; i <= MOVES.length; i++)
    await cachePut(analysisKey(pool.search!, model, MOVES.slice(0, i), deep), toAnalysis(words, reply(deep)));
  const game = new GameAnalysis(words, pool, MOVES, id);
  await game.start();
  await game.fromStore(pool.search!, model);
  return { game, pool, searches, cpu };
}

test("every state of a map ends: a map asked for before the engine is ready waits, then comes", async () => {
  const { game, searches } = await noMaps(2, "g7");
  // The page asks before the engine's network has loaded (a reload): the map waits for the engine, not "unasked"
  game.askOwnership([["a"]]);
  game.passMaps(true, ["a"]);
  await turns();
  assert.equal(searches.length, 0);
  assert.equal(game.mapState(["a"]), "waiting");
  // The engine ready: the map is asked for, with no new call from the page, and the stage starts
  void game.sweep();
  await turns();
  const asked = searches.find(s => s.query.moves.join(" ") === "a" && !s.query.slice);
  assert.ok(asked, "the position's map is searched once the engine is ready");
  assert.ok(game.mapPass, "the map stage starts once the engine is ready");
  asked!.end(MAP_VISITS, false, { ownership: [0.3] });
  await turns();
  assert.equal(game.mapState(["a"]), "ready");
  // Nothing that nobody asks for shows as waiting
  game.passMaps(false, ["a"]);
  game.askOwnership([]);
  await turns();
  assert.equal(game.mapState(["a", "x"]), "unasked");
});

test("every state of a map ends: a map stage stopped and started again runs to its last map, whatever the old one's last task does", async () => {
  const { game, searches } = await noMaps(1, "g9");
  void game.sweep();
  await turns();
  game.passMaps(true, []); // from the start: "" runs, the others wait
  await turns();
  const old = searches.at(-1)!;
  assert.deepEqual(old.query.moves, []);
  game.passMaps(false, []); // the map off: the waiting ones go, the running one ends at its visits
  await turns();
  game.passMaps(true, []); // on again: a pass of the others
  await turns();
  old.end(MAP_VISITS, false, { ownership: [0.1] }); // the stopped stage's task ends late
  await turns();
  // Each search of the new stage ends: the stage runs, and shows its progress, until its last search ends
  for (let k = 1; k < game.passCount; k++) {
    const s = searches.at(-1)!;
    assert.deepEqual(s.query.moves, MOVES.slice(0, k));
    s.end(MAP_VISITS, false, { ownership: [0.2] });
    await turns();
    if (k < game.passCount - 1) assert.ok(game.mapPass, `the pass runs after its search ${k}`);
  }
  assert.equal(game.mapPass, null);
  for (let k = 0; k < game.passCount; k++) assert.equal(game.mapState(MOVES.slice(0, k)), "ready");
});

test("the map stage gives way to the player: a position that it holds in its queue is searched first for the page", async () => {
  const { game, searches } = await noMaps(1, "g11");
  void game.sweep();
  await turns();
  game.passMaps(true, []); // "" runs; "a", "a b" and "a b c" wait, in that order
  await turns();
  game.askOwnership([["a", "b", "c"]]); // the player steps to the last position, which the stage would search last
  await turns();
  assert.equal(searches[0].stopped, true); // the pass's search of "" gives way, and runs again after the others
  searches[0].end(MAP_SLICE);
  await turns();
  const asked = searches.at(-1)!;
  assert.deepEqual([asked.query.moves, !!asked.query.slice], [["a", "b", "c"], false]); // the page's own search, first
  asked.end(MAP_VISITS, false, { ownership: [0.5] });
  await turns();
  assert.equal(game.mapState(["a", "b", "c"]), "ready");
  // The stage searches the rest, and not "a b c" again
  for (const moves of [["a"], ["a", "b"], []]) {
    assert.deepEqual(searches.at(-1)!.query.moves, moves);
    searches.at(-1)!.end(MAP_VISITS, false, { ownership: [0.2] });
    await turns();
  }
  assert.equal(searches.length, 5);
  assert.equal(game.mapPass, null);
});

test("results that the area map's first builds stored as shape 6 open the review with no search, with their maps", async () => {
  const { pool, searches } = fakePool();
  const deep = 16384, model = pool.model!.sha256;
  for (let i = 0; i <= MOVES.length; i++)
    await cachePut(analysisKey(pool.search!, model, MOVES.slice(0, i), deep, 6), { ...toAnalysis(words, reply(deep)), ownership: [i] });
  const game = new GameAnalysis(words, pool, MOVES, "g12");
  await game.start();
  await game.fromStore(pool.search!, model);
  void game.sweep();
  await turns();
  mock.timers.tick(BATCH_MS);
  game.askOwnership([["a"]]);
  await turns();
  assert.equal(searches.length, 0); // no review again, and no map searched
  assert.equal(game.labelled, game.passCount);
  assert.deepEqual(game.mapAt(["a"]), [1]);
});

test("every state of a map ends: a variation's position that nothing searches gets a short search, not a wait", async () => {
  const { game, searches } = await noMaps(2, "g10");
  void game.sweep();
  await turns();
  await game.addLine(["a", "x"], false); // a variation's position, with no result: no search comes until the player looks
  game.askOwnership([["a", "x"]]);
  await turns();
  const s = searches.at(-1)!;
  assert.deepEqual([s.query.moves, s.query.maxVisits], [["a", "x"], MAP_VISITS]);
  assert.equal(game.mapState(["a", "x"]), "searching");
  s.end(MAP_VISITS, false, { ownership: [0.6] });
  await turns();
  assert.equal(game.mapState(["a", "x"]), "ready");
});

test("a map whose short search fails says so until a map comes, and only for its own position", async () => {
  const { game, searches } = await noMaps(2, "g14");
  void game.sweep();
  await turns();
  const failed = () => [["a"], ["a", "b"]].map(path => game.mapFailed(path));
  game.askOwnership([["a"], ["a", "b"]]);
  await turns();
  assert.deepEqual(failed(), [false, false]); // they run
  const [first, second] = searches.slice(-2);
  first.fail(new Error("the engine failed"));
  second.end(MAP_VISITS, false, { ownership: [0.5] });
  await turns();
  assert.deepEqual([game.mapState(["a"]), ...failed()], ["unasked", true, false]);
  game.askOwnership([["a"]]); // asked for again: it searches again
  await turns();
  searches.at(-1)!.end(MAP_VISITS, false, { ownership: [0.6] });
  await turns();
  assert.deepEqual([game.mapState(["a"]), ...failed()], ["ready", false, false]);
});

test("a variation's position on screen waits for its own search, which brings its map, and gets no short search", async () => {
  const { game, searches } = await noMaps(2, "g13");
  void game.sweep();
  await turns();
  await game.addLine(["a", "y"], false);
  game.focus(["a", "y"]); // the player steps to it: its search for the player comes
  game.askOwnership([["a", "y"]]);
  await turns();
  const own = searches.filter(s => s.query.moves.join(" ") === "a y");
  assert.equal(own.length, 1);
  assert.notEqual(own[0].query.maxVisits, MAP_VISITS);
  assert.equal(game.mapState(["a", "y"]), "waiting");
  own[0].end(own[0].query.maxVisits, false, { ownership: [0.7] });
  await turns();
  mock.timers.tick(BATCH_MS);
  assert.deepEqual(game.mapAt(["a", "y"]), [70]);
});

test("every state of a map ends: a map that the stage held and dropped is asked for again", async () => {
  const { game, searches } = await noMaps(1, "g8");
  void game.sweep();
  await turns();
  game.passMaps(true, []); // from the start: "" first, then "a", "a b", "a b c"
  await turns();
  assert.deepEqual(searches.at(-1)!.query.moves, []);
  game.askOwnership([["a", "b"]]); // the page wants a position that the stage holds in its queue: its own search too
  assert.equal(game.mapState(["a", "b"]), "waiting");
  game.passMaps(false, []); // the map stage stops: its queued search of "a b" ends with no map
  searches.at(-1)!.end(MAP_VISITS, false, { ownership: [0.1] });
  await turns();
  const again = searches.at(-1)!;
  assert.deepEqual([again.query.moves, !!again.query.slice], [["a", "b"], false]); // asked again, for the page
  again.end(MAP_VISITS, false, { ownership: [0.4] });
  await turns();
  assert.equal(game.mapState(["a", "b"]), "ready");
});

test("every state of a map ends: a review snapshot reads its stored maps with no network, and a map that it lacks cannot come", async () => {
  const { pool, searches } = fakePool();
  const visits = 512, search = "earlier", model = `earlier-${pool.model!.sha256}`;
  for (let i = 0; i <= MOVES.length; i++)
    await cachePut(analysisKey(search, model, MOVES.slice(0, i), visits), toAnalysis(words, reply(visits)));
  await mapPut(search, model, ["a"], { ownership: [50], visits: MAP_VISITS, source: "short search" });
  // As the review page opens a review snapshot (design 20): the rules alone, an earlier engine's results, no network
  const game = new GameAnalysis(words, pool, MOVES, "g14");
  game.setReview(visits);
  await game.start();
  await game.fromStore(search, model);
  game.freeze(search, model);
  game.askOwnership([["a"], ["a", "b"]]);
  await turns();
  assert.deepEqual(game.mapAt(["a"]), [50]);
  assert.deepEqual([game.mapState(["a"]), game.mapState(["a", "b"])], ["ready", "unavailable"]);
  game.passMaps(true, []);
  await turns();
  assert.deepEqual([searches.length, game.mapPass], [0, null]);
});

test("every state of a map ends: a map asked for on the old network is asked for again on the new one", async () => {
  const { game, searches } = await noMaps(2, "g15");
  void game.sweep();
  await turns();
  await game.addLine(["a", "x"], false);
  game.askOwnership([["a", "x"]]);
  await turns();
  const old = searches.at(-1)!;
  assert.deepEqual(old.query.moves, ["a", "x"]);
  // Another network, ready before the old network's search of the map ends
  game.dropAnalysis();
  const next = fakePool(2);
  game.usePool(next.pool);
  void game.sweep();
  await turns();
  old.end(MAP_VISITS, false, { ownership: [0.1] }); // dropped: the old network's
  await turns();
  const asked = next.searches.find(s => s.query.moves.join(" ") === "a x" && s.query.maxVisits === MAP_VISITS);
  assert.ok(asked, "the map is searched on the new network");
  asked.end(MAP_VISITS, false, { ownership: [0.2] });
  await turns();
  assert.deepEqual(game.mapAt(["a", "x"]), [20]);
});

test("every state of a map ends: a board position whose own search finds a stored result with no map gets a short search", async () => {
  const { pool, searches } = fakePool(2);
  await cachePut(analysisKey(pool.search!, pool.model!.sha256, ["a"], 16384), toAnalysis(words, reply(16384)));
  const game = new GameAnalysis(words, pool, MOVES, BOARD_ID);
  await game.start();
  void game.sweep();
  await turns();
  game.focus(["a"]); // the player steps to it: its own search comes, and finds the result stored before the maps
  game.askOwnership([["a"]]);
  assert.equal(game.mapState(["a"]), "waiting");
  await turns();
  mock.timers.tick(BATCH_MS);
  await turns();
  const asked = searches.find(s => s.query.moves.join(" ") === "a" && s.query.maxVisits === MAP_VISITS);
  assert.ok(asked, "the map gets a short search once the position's own result has none");
  asked.end(MAP_VISITS, false, { ownership: [0.3] });
  await turns();
  assert.equal(game.mapState(["a"]), "ready");
});

test("every state of a map ends: the engine off and on again while the map stage runs a search starts the stage again", async () => {
  const { game, searches } = await noMaps(1, "g16");
  void game.sweep();
  await turns();
  game.passMaps(true, []); // "" runs, the others wait
  await turns();
  const old = searches.at(-1)!;
  game.setPaused(true); // its search stops at the end of its slice, and the others go
  game.setPaused(false); // on again before that slice ends
  await turns();
  old.end(MAP_VISITS / 4); // the stopped slice ends, with no map
  await turns();
  assert.ok(game.mapPass, "the stage runs on");
  // The new stage's search of the same map holds its state: the stopped slice's task does not end it
  assert.equal(game.mapState([]), "searching");
  for (let k = 0; k < game.passCount; k++) {
    const s = searches.at(-1)!;
    assert.deepEqual(s.query.moves, MOVES.slice(0, k));
    s.end(MAP_VISITS, false, { ownership: [0.2] });
    await turns();
  }
  assert.equal(game.mapPass, null);
  for (let k = 0; k < game.passCount; k++) assert.equal(game.mapState(MOVES.slice(0, k)), "ready");
});

test("every state of a map ends: the game's last position, where it ends, has no map", async () => {
  const { pool, searches } = fakePool(2);
  Object.assign(pool, { rules: rulesOfLine(true) });
  const game = new GameAnalysis(words, pool, MOVES, "g17");
  await game.start();
  void game.sweep();
  await turns();
  game.askOwnership([MOVES]);
  await turns();
  assert.equal(searches.filter(s => s.query.moves.length === MOVES.length).length, 0);
  assert.deepEqual([game.mapState(MOVES), game.hasNoMap(MOVES)], ["none", true]);
});

test("every state of a map ends: a map asked for just before the engine goes off is searched once it is on again", async () => {
  const { game, searches } = await noMaps(2, "g18");
  void game.sweep();
  await turns();
  await game.addLine(["a", "x"], false);
  const map = () => searches.filter(s => s.query.moves.join(" ") === "a x" && s.query.maxVisits === MAP_VISITS);
  game.askOwnership([["a", "x"]]); // its task reads the store first
  game.setPaused(true); // off while it reads: no search starts while the engine is off
  await turns();
  assert.deepEqual([map().length, game.mapState(["a", "x"])], [0, "waiting"]);
  game.setPaused(false);
  await turns();
  assert.equal(map().length, 1);
  map()[0].end(MAP_VISITS, false, { ownership: [0.1] });
  await turns();
  assert.equal(game.mapState(["a", "x"]), "ready");
});

test("a final result is not replaced by a shallower result of the same batch", async () => {
  const { game, searches } = await sweeping(1);
  game.focus([]); // the start, on screen: it takes the engine after the sweep's search of it
  await settle();
  searches[0].end(SWEEP_VISITS);
  await turns();
  const focus = searches.at(-1)!;
  focus.partial(SWEEP_VISITS / 2); // the focus's first slice, after the sweep's final result
  mock.timers.tick(BATCH_MS);
  assert.equal(game.analysis[0]?.visits, SWEEP_VISITS);
});

test("a search of the previous network adds nothing to the analysis or the progress, and writes nothing", async () => {
  const { game, searches, written } = await sweeping();
  searches[0].end(SWEEP_VISITS); // before the change: its result waits for the batch
  await settle();
  game.dropAnalysis();
  searches[1].end(SWEEP_VISITS); // after it
  await settle();
  mock.timers.tick(BATCH_MS);
  assert.deepEqual(game.analysis.slice(0, 2), [undefined, undefined]);
  assert.equal(game.swept, 0);
  assert.equal(written().length, 1); // the first search's alone
});

test("the stages end with the old network: no label search starts on its pool or reads its results", async () => {
  const { game, pool, searches } = await sweeping();
  const n = game.passCount, visits = game.labelVisits;
  // The start's label result by the old network, in the store.
  await cachePut(analysisKey(pool.search!, pool.model!.sha256, [], visits), toAnalysis(words, reply(visits)));
  game.dropAnalysis();
  for (const s of searches) s.end(SWEEP_VISITS); // the sweep's searches finish their few visits, as a halt lets them
  await turns();
  mock.timers.tick(BATCH_MS);
  assert.equal(searches.length, n);
  assert.deepEqual([game.analysis.filter(a => a).length, game.labelled], [0, 0]);
  const next = fakePool(); // the next network's pool, loaded
  game.usePool(next.pool);
  void game.sweep();
  await settle();
  assert.equal(next.searches.length, n); // every position, the start too
});

test("a sweep after another network was chosen waits for that network's pool", async () => {
  for (const id of ["g", BOARD_ID]) { // the review's stages, and the board's searches
    const { pool, searches } = fakePool();
    const game = new GameAnalysis(words, pool, MOVES, id);
    await game.start();
    game.dropAnalysis(); // another network, chosen while the pool loads its first
    void game.sweep(); // the first network loaded
    game.focus([]);
    await settle();
    assert.deepEqual([searches.length, game.engineReady], [0, false], id);
    const next = fakePool();
    game.usePool(next.pool);
    void game.sweep();
    game.focus([]);
    await settle();
    // The focus's search, and the review's sweep of every position.
    assert.deepEqual([next.searches.length, game.engineReady], [game.board ? 1 : game.passCount + 1, true], id);
  }
});

test("the engine takes its next search while a result's write commits, and the result shows once it is stored", async () => {
  const { game, searches, written } = await sweeping(1);
  const shown = () => [game.analysis[0]?.visits, game.swept];
  assert.equal(searches.length, 1);
  store.hold();
  searches[0].end(SWEEP_VISITS);
  await settle();
  assert.equal(searches.length, 2);
  mock.timers.tick(BATCH_MS);
  assert.deepEqual(shown(), [undefined, 0]);
  store.release();
  await settle();
  assert.deepEqual(shown(), [undefined, 0]); // stored: the result and the sweep's progress wait for the batch
  mock.timers.tick(BATCH_MS);
  assert.deepEqual(shown(), [SWEEP_VISITS, 1]);
  assert.equal(written().length, 1);
});

test("a result whose write fails shows, with its progress", async () => {
  const { game, searches } = await sweeping();
  store.hold();
  searches[0].end(SWEEP_VISITS);
  await settle();
  store.release(false);
  await settle();
  mock.timers.tick(BATCH_MS);
  assert.equal(game.analysis[0]?.visits, SWEEP_VISITS);
  assert.equal(game.swept, 1);
});

test("a position stays pending, and its focus runs, until the batch after its result's write", async () => {
  const { pool, searches } = fakePool(1);
  const game = new GameAnalysis(words, pool, MOVES, BOARD_ID); // the board: only its searches make a position pending
  await game.start();
  await game.sweep();
  game.focus([]);
  await settle();
  // Two other tasks wait: once the focus ends, one of them still waits, and the result waits for the batch.
  for (let k = 0; k < 2; k++) void pool.run(0, "other", () => new Promise(() => {}));
  store.hold();
  searches[0].end(game.focusVisits);
  await settle();
  mock.timers.tick(BATCH_MS);
  const shown = () => [game.analysis[0]?.visits, game.pending([]), game.focusing];
  assert.deepEqual(shown(), [undefined, true, ""]);
  store.release();
  await settle();
  assert.deepEqual(shown(), [undefined, true, ""]);
  mock.timers.tick(BATCH_MS);
  assert.deepEqual(shown(), [game.focusVisits, false, null]);
});

test("a search that fails ends its marks in the next batch, and the page gets the error", async () => {
  const { pool, searches } = fakePool();
  const game = new GameAnalysis(words, pool, MOVES, BOARD_ID);
  await game.start();
  await game.sweep();
  game.focus([]);
  await settle();
  searches[0].fail(new Error("the engine failed"));
  await settle();
  const shown = () => [game.pending([]), game.focusing];
  assert.deepEqual(shown(), [true, ""]);
  mock.timers.tick(BATCH_MS);
  assert.deepEqual(shown(), [false, null]);
  assert.equal(game.analysis[0], undefined);
  assert.match(game.engineError, /the engine failed/);
});

test("a search on a worker that failed for good runs once more: no failure holds when the rerun ends, and none rejects unhandled",
     async () => {
  // As the pool does for a CPU worker that failed for good (pool.ts, replace): the task runs once more, and its promise
  // settles with that run
  const { pool, searches } = fakePool();
  const run = pool.run.bind(pool), dead = new Error("the engine worker failed: Out of memory");
  pool.run = ((priority: number, tag: string, work: Work<unknown>, opts?: { cpu?: boolean }) =>
    run(priority, tag, work, opts).catch(e => {
      if (e !== dead) throw e;
      return run(priority, tag, work, opts);
    })) as typeof pool.run;
  // A rejection that nothing handles is an error report of its own (posthog.ts, capture_unhandled_rejections)
  const unhandled: unknown[] = [], onUnhandled = (e: unknown) => unhandled.push(e);
  process.on("unhandledRejection", onUnhandled);
  try {
    const game = new GameAnalysis(words, pool, MOVES, "g-rerun");
    await game.start();
    void game.sweep();
    await settle();
    const swept = searches.length;
    searches[0].fail(dead);
    await turns();
    assert.deepEqual(searches.slice(swept).map(s => s.moves), [[]]); // its rerun
    for (const s of searches.slice(1)) s.end(SWEEP_VISITS);
    await turns();
    mock.timers.tick(BATCH_MS);
    assert.equal(game.analysis[0]?.visits, SWEEP_VISITS);
    assert.equal(game.engineError, "");
    // A search whose rerun fails too: its failure holds, as a search's does
    const labelled = searches.length;
    searches[labelled - 1].fail(dead);
    await turns();
    searches.at(-1)!.fail(dead);
    await turns();
    assert.equal(searches.length, labelled + 1);
    assert.equal(game.engineError, dead.message);
    assert.deepEqual(unhandled, []);
  } finally {
    process.off("unhandledRejection", onUnhandled);
  }
});

test("a failed search marks only the moves that its position judges, until a new search of the position runs", async () => {
  const { game, searches } = await greatBranch();
  await game.addLine(["a", "x"], false);
  await game.addLine(["a", "b", "y"], false);
  await game.judge(["a", "x"]);
  await game.judge(["a", "b", "y"]);
  await turns();
  const search = (moves: string) => searches.findLast(s => s.moves.join(" ") === moves)!;
  const failed = () => [game.judgeFailed("a x"), game.judgeFailed("a b y")];
  assert.deepEqual(failed(), [false, false]);
  search("a x").fail(new Error("the engine failed"));
  await turns();
  // The move into the failed position says so. The other move's searches run on: it does not.
  assert.deepEqual(failed(), [true, false]);
  assert.equal(game.engineError, "the engine failed"); // the panel's engine error
  // A new search of the failed position clears it while it runs: here the position on screen's.
  game.focus(["a", "x"]);
  await turns();
  assert.deepEqual(failed(), [false, false]);
  // A failure of the position before a move marks the move too, and another network clears every mark.
  search("a b").fail(new Error("the engine failed"));
  await turns();
  assert.deepEqual(failed(), [false, true]);
  game.dropAnalysis();
  assert.deepEqual(failed(), [false, false]);
});

test("a result of another search of the failed position clears its failure, also from a search that ran before", async () => {
  const { game, searches } = await greatBranch();
  await game.addLine(["a", "x"], false);
  await game.judge(["a", "x"]);
  await turns();
  const of = () => searches.filter(s => s.moves.join(" ") === "a x");
  const judged = of().at(-1)!;
  // The position on screen's search of the same position, which runs on while the move's own search fails
  game.focus(["a", "x"]);
  await turns();
  const focus = of().at(-1)!;
  assert.notEqual(focus, judged);
  judged.fail(new Error("the engine failed"));
  await turns();
  assert.equal(game.judgeFailed("a x"), true);
  focus.partial(32);
  await turns();
  assert.equal(game.judgeFailed("a x"), false);
});

test("the panel's engine error holds while a search's failure holds: a result of the position clears it", async () => {
  const { game, searches } = await greatBranch();
  await game.addLine(["a", "x"], false);
  await game.judge(["a", "x"]);
  await turns();
  const of = () => searches.filter(s => s.moves.join(" ") === "a x");
  const judged = of().at(-1)!;
  game.focus(["a", "x"]);
  await turns();
  const focus = of().at(-1)!;
  assert.equal(game.engineError, "");
  judged.fail(new Error("the engine failed"));
  await turns();
  assert.equal(game.engineError, "the engine failed");
  assert.equal(game.error, ""); // the rules took the game: the pages show the review
  focus.partial(32);
  await turns();
  assert.equal(game.engineError, ""); // no failure holds
});

test("the panel shows the latest failure that holds, and the rules' refusal of the game when none holds", async () => {
  const { game, searches } = await greatBranch();
  await game.addLine(["a", "x"], false);
  await game.addLine(["a", "b", "y"], false);
  await game.judge(["a", "x"]);
  await game.judge(["a", "b", "y"]);
  await turns();
  const last = (moves: string) => searches.findLast(s => s.moves.join(" ") === moves)!;
  last("a x").fail(new Error("the first failure"));
  last("a b y").fail(new Error("the second failure"));
  await turns();
  assert.equal(game.engineError, "the second failure");
  game.focus(["a", "b", "y"]); // a new search of the second's position
  await turns();
  assert.equal(game.engineError, "the first failure");
  game.error = "the rules refused the game";
  game.dropAnalysis(); // another network: no failure holds
  assert.equal(game.engineError, "the rules refused the game");
});

test("a move that waits for its Great's search says the error of that search", async () => {
  const { game, at, asked, searches, branchX } = await greatBranch();
  await branchX(at(0.6), true);
  // x is the only good move after a b, and the position before the other player's last turn ("a") has no result: the
  // move waits for its search.
  game.analysis = [at(0.5), undefined, at(0.6, [["x", 0.6], ["z", 0.45]]), at(0.6), at(0.6)];
  assert.ok((await asked()).includes("a"));
  assert.equal(game.awaitsGreat("a b x"), true);
  searches.findLast(s => s.moves.join(" ") === "a")!.fail(new Error("the engine failed"));
  await turns();
  assert.equal(game.judgeFailed("a b x"), true);
});

/** Ends the searches `from` to `to` (not included) one at a time, at `visits`, each once the engine has it. */
async function endEach(searches: { end(visits: number): void }[], from: number, to: number, visits: number) {
  for (let k = from; k < to; k++) {
    searches[k].end(visits);
    await turns();
  }
}

test("once no search waits, the results show when they are stored, without the batch's timer", async () => {
  const { game, searches } = await sweeping(1);
  const n = game.passCount;
  await endEach(searches, 0, n, SWEEP_VISITS);
  await endEach(searches, n, 2 * n - 2, game.labelVisits); // the label stage but its last two searches
  assert.equal(game.labelled, 0); // the label stage's next search waited for the engine: the results wait for the batch
  searches[2 * n - 2].end(game.labelVisits);
  await turns();
  assert.equal(game.labelled, n - 1); // its last search has the engine, and no search waits
});

test("once no search waits, a result shows without the batch's timer while a focus runs", async () => {
  const { game, searches } = await sweeping(2);
  const n = game.passCount;
  await endEach(searches, 0, n, SWEEP_VISITS);
  await endEach(searches, n, 2 * n - 2, game.labelVisits); // the label stage's last two searches have the engines
  game.focus(game.mainNames.slice(0, 1)); // the player looks at a position: its search waits for an engine
  await settle();
  searches[2 * n - 2].end(game.labelVisits);
  await turns();
  assert.equal(searches.length, 2 * n + 1); // the focus has the engine, and no search waits
  assert.equal(game.labelled, n - 1);
});

test("the label stage's last result shows without the batch's timer, though searches wait", async () => {
  const { game, pool, searches } = await sweeping(1);
  const n = game.passCount;
  await endEach(searches, 0, n, SWEEP_VISITS);
  await endEach(searches, n, 2 * n - 1, game.labelVisits); // the label stage but its last search, which has the engine
  // Two Greats' confirmations wait: once the label stage's last search ends, one of them takes the engine, one waits.
  for (let k = 0; k < 2; k++) void pool.run(0, "confirm", () => new Promise(() => {}));
  searches[2 * n - 1].end(game.labelVisits);
  await turns();
  assert.equal(game.labelled, n); // the review's last step, which waits for it, does not wait for the timer
});

test("a label search is met only by a result that the store has, not by the results so far of the position on screen", async () => {
  const { game, pool, searches, written } = await sweeping();
  const n = game.passCount, visits = game.labelVisits;
  game.setDepth(4096, null);
  game.focus([]); // the start on screen, searched deeper than the label budget
  await settle();
  const focus = searches[n];
  focus.partial(visits + 64);
  mock.timers.tick(BATCH_MS);
  await endEach(searches, 0, n, SWEEP_VISITS); // the label stage starts
  game.focus(game.mainNames.slice(0, 1)); // the player moves on: the start's search stops, and the store never gets it
  focus.end(visits + 96);
  await turns();
  mock.timers.tick(BATCH_MS);
  assert.deepEqual([game.analysis[0]?.visits, game.labelled], [visits + 96, 0]);
  await endEach(searches, n + 1, 2 * n + 1, visits); // the label stage, the start's search too
  mock.timers.tick(BATCH_MS);
  assert.deepEqual([game.analysis[0]?.visits, game.labelled], [visits + 96, n]); // the deeper result stays on screen
  assert.ok(written().includes(analysisKey(pool.search!, pool.model!.sha256, [], visits)));
});

test("a position whose result the store has, and the analysis lost, takes it from the store: a variation deleted and played again", async () => {
  const { game, searches } = await sweeping();
  const branch = ["b"], visits = game.focusVisits;
  await game.addLine(branch);
  game.focus(branch);
  await settle();
  searches.at(-1)!.end(visits);
  await turns();
  mock.timers.tick(BATCH_MS);
  await game.deleteFrom(branch);
  await game.addLine(branch);
  const before = searches.length;
  game.focus(branch);
  await turns();
  assert.deepEqual([game.analysisOf(branch)?.visits, searches.length], [visits, before]);
});

test("the board reads the stored results of every position of its lines when it opens, searches none and judges none", async () => {
  const { pool, searches } = fakePool();
  const game = new GameAnalysis(words, pool, [], BOARD_ID);
  await game.start();
  // The main line a b, and the variation a c b. Its end (a c b) is a position too, as the main line's (a b).
  await game.loadBoard({ version: 2, nodes: [["a", 0], ["a b", 0], ["a c", 1], ["a c b", 0]], main: ["a", "b"] });
  const lines = [[], ["a"], ["a", "b"], ["a", "c"], ["a", "c", "b"]];
  for (const p of lines) await cachePut(analysisKey(pool.search!, pool.model!.sha256, p, SWEEP_VISITS), toAnalysis(words, reply(SWEEP_VISITS)));
  await game.fromStore(pool.search!, pool.model!.sha256);
  assert.deepEqual(lines.map(p => game.analysisOf(p)?.visits), lines.map(() => SWEEP_VISITS));
  assert.equal(searches.length, 0);
  assert.deepEqual(game.judgedMain, {}); // the labels stay on the moves the player asks to evaluate (design 21)
  assert.ok(Object.values(game.branches).every(n => !n.judged));
});

test("a line gleams while a search of its position can change it: not for a label search below the visits on screen", async () => {
  const { game, searches } = await sweeping();
  const n = game.passCount, visits = game.labelVisits;
  game.setDepth(4096, null);
  game.focus([]);
  await settle();
  const focus = searches[n];
  focus.partial(visits + 64);
  mock.timers.tick(BATCH_MS);
  await endEach(searches, 0, n, SWEEP_VISITS); // the label stage starts: the start's label search runs with the focus
  assert.equal(game.pending([]), true);
  game.focus(game.mainNames.slice(0, 1)); // the player moves on: the start's search stops
  focus.end(visits + 96);
  await turns();
  mock.timers.tick(BATCH_MS);
  assert.deepEqual([game.analysis[0]?.visits, game.pending([])], [visits + 96, false]); // the label search runs on
});

test("the board keeps its own network with its tree, and a network chosen for it, so that a reload keeps it", async () => {
  // An analysis file's network (Hedge School's design 21), which the page searches with
  const { pool } = fakePool();
  const game = new GameAnalysis(words, pool, [], BOARD_ID);
  await game.start();
  await game.loadBoard({ version: 2, nodes: [["a", 0], ["a b", 0]], main: ["a", "b"], network: "the file's" });
  assert.equal(game.keptBoard().network, "the file's");
  await game.setBoardNetwork("another");
  assert.equal((await dbGet<KeptBoard>(STORES.branches, BOARD_ID))?.network, "another");
  // A board brought another way has none: the browser's network
  const fresh = new GameAnalysis(words, pool, [], BOARD_ID);
  await fresh.start();
  await fresh.loadBoard({ version: 2, nodes: [["a", 0]], main: ["a"] });
  assert.equal(fresh.keptBoard().network, undefined);
});

/** The board, its start on screen with a time limit of 2 seconds: the focus's search waits for the test. */
async function focusing() {
  const { pool, searches } = fakePool();
  const game = new GameAnalysis(words, pool, MOVES, BOARD_ID);
  await game.start();
  await game.sweep();
  game.setDepth(4096, 2);
  game.focus([]);
  await settle();
  return { game, pool, searches };
}

test("a focus gives its time limit to the engine, and a search that the limit ended shows as stopped there", async () => {
  const { game, searches } = await focusing();
  assert.equal(searches[0].maxMs, 2000);
  searches[0].partial(32);
  searches[0].end(64, true);
  await turns();
  mock.timers.tick(BATCH_MS);
  assert.equal(game.stoppedByTime([]), true);
  assert.equal(game.analysis[0]?.visits, 64);
});

test("a focus that stops before its time limit does not show as stopped there", async () => {
  const { game, searches } = await focusing();
  game.setDepth(4096, 10); // another time limit: the page stops the search
  assert.equal(searches[0].stopped, true);
  searches[0].end(64);
  await turns();
  mock.timers.tick(BATCH_MS);
  game.setDepth(4096, 2);
  assert.equal(game.stoppedByTime([]), false);
});

test("a Great's confirmation is asked for only where the only good move keeps what the other player's last turn gave", async () => {
  const { pool } = fakePool();
  const game = new GameAnalysis(words, pool, ["a", "b", "c", "d"], "g");
  await game.start();
  const at = (blueWin: number, candidates: [string, number][] = []) =>
    ({ blueWin, visits: game.labelVisits, candidates: candidates.map(([edge, w]) => ({ edge, visits: 10, blueWin: w })) });
  // The first player played c, its first choice at position 2, and its second choice x looks 0.15 worse there.
  const only = at(0.6, [["c", 0.6], ["x", 0.45]]);
  // Before the second player's last turn (b, from position 1) the first player had 0.5: b gave it 0.1. One search.
  game.analysis = [at(0.5), at(0.5), only, at(0.6), at(0.6)];
  assert.equal(game.earlierAt(["a", "b"], 0), game.analysis[1]);
  assert.equal(game.greatChecks.total, 1);
  // It had 0.58: c only holds the position, and cannot be Great. No search.
  game.analysis = [at(0.5), at(0.58), only, at(0.6), at(0.6)];
  assert.equal(game.greatChecks.total, 0);
  // The first move has no turn of the other player before it.
  assert.equal(game.earlierAt([], 0), undefined);
  // A variation: the position before the other player's last turn is the game's, or the variation's own.
  await game.addLine(["a", "b", "x", "y"], false);
  assert.equal(game.earlierAt(["a", "b", "x"], 1), game.analysis[2]);
});

test("a turn of two whose start keeps the gain asks for the search from its middle, though its middle does not", async () => {
  const { pool } = fakePool();
  Object.assign(pool, { rules: turnsOfTwo });
  const game = new GameAnalysis(words, pool, ["a", "b", "c", "d", "e"], "g");
  await game.start();
  const at = (blueWin: number, candidates: [string, number][] = []) =>
    ({ blueWin, visits: game.labelVisits, candidates: candidates.map(([edge, w]) => ({ edge, visits: 10, blueWin: w })) });
  // The second player's turn b c, from position 1: the only good turn (x looks 0.16 worse), and 0.06 better for it than
  // before the first player's turn (0.5). In its middle, c is the only good move, but only 0.04 better than 0.5.
  const start = at(0.44, [["b", 0.44], ["x", 0.6]]), middle = at(0.46, [["c", 0.46], ["y", 0.65]]);
  game.analysis = [at(0.5), start, middle, at(0.46), at(0.46), at(0.46)];
  assert.equal(game.earlierAt(["a", "b"], 1), game.analysis[0]);
  // The search after x (the turn's, and the edge b's), and the search after y, which only the turn reads.
  assert.equal(game.greatChecks.total, 2);
  // Before the first player's turn the second player had 0.52: neither the turn nor an edge keeps the gain.
  game.analysis = [at(0.48), start, middle, at(0.46), at(0.46), at(0.46)];
  assert.equal(game.greatChecks.total, 0);
});

/** The game `moves` under `id`, by default a b c d (the first player moves first, so a and c are the first player's),
 *  the rules of the test game unless `rules` are given, and a pool of `engines` engines (fakePool). The engine is
 *  ready. `asked` asks for the Greats' searches, as the page does at each result, and gives each search's moves.
 *  `branchX` adds the first player's move x after a b as a variation, with `analysis` after it. */
async function greatBranch(id = "g", { moves = ["a", "b", "c", "d"], rules, engines }: {
  moves?: string[]; rules?: typeof turnsOfTwo; engines?: number;
} = {}) {
  const { pool, searches } = fakePool(engines);
  if (rules) Object.assign(pool, { rules });
  const game = new GameAnalysis(words, pool, moves, id);
  await game.start();
  game.engineReady = true;
  const at = (blueWin: number, candidates: [string, number][] = [], visits = game.labelVisits) =>
    ({ blueWin, visits, candidates: candidates.map(([edge, w]) => ({ edge, visits: 10, blueWin: w })) });
  const asked = async () => { game.confirmGreats(); await turns(); return searches.map(s => s.moves.join(" ")); };
  const branchX = async (analysis: ReturnType<typeof at>, judged = false) => {
    await game.addLine(["a", "b", "x"], false);
    game.branches = { ...game.branches, "a b x": { ...game.branches["a b x"], analysis, ...(judged ? { judged } : {}) } };
  };
  return { game, pool, searches, at, asked, branchX };
}

test("Evaluate quality searches the position before the other player's last turn where the move is the only good move", async () => {
  const { game, at, asked, branchX } = await greatBranch();
  await branchX(at(0.6));
  // x is the first player's first choice after a b, and the second choice z looks 0.15 worse. Before b, the position
  // "a", the first player had 0.5 (searched below), so x keeps the 0.1 that b gave.
  const only = at(0.6, [["x", 0.6], ["z", 0.45]]);
  game.analysis = [at(0.5), undefined, only, at(0.6), at(0.6)];
  await game.judge(["a", "b", "x"]);
  await turns();
  // The move's label, as the review reads it (ReviewView, branchLabel).
  const node = () => game.branches["a b x"];
  const label = () => judgeBranchMove(words, game.analysisOf(["a", "b"]), valuesAfter(node().position, node().analysis, "lead", LABEL_VISITS),
                                      0, "x", "lead", LABEL_VISITS, game.secondAt(["a", "b"]), game.earlierAt(["a", "b"], 0));
  const own = (await asked()).length;
  assert.equal((await asked()).filter(m => m === "a").length, 1); // asked once, though the page asks again at each result
  // The move shows "Evaluating…", not the Best that its label gives until then.
  assert.deepEqual([game.awaitsGreat("a b x"), label()], [true, "best"]);
  assert.equal(game.greatChecks.total, 0); // the review's own steps do not count it
  // The search ends: the position keeps the gain, so the confirmation of the gap is asked for, and the move waits for it.
  game.analysis = [at(0.5), at(0.5), only, at(0.6), at(0.6)];
  assert.equal((await asked()).at(-1), "a b z");
  assert.equal(own + 1, (await asked()).length);
  assert.equal(game.awaitsGreat("a b x"), true);
  assert.equal(game.greatChecks.total, 0); // the confirmation is the player's evaluation too
  game.outside = { "a b z": at(0.4) };
  assert.deepEqual([game.awaitsGreat("a b x"), label()], [false, "great"]);
});

test("Evaluate quality asks for no search of the earlier position without the gap, or where it has its result", async () => {
  const { game, at, asked, branchX } = await greatBranch();
  await branchX(at(0.6));
  await game.judge(["a", "b", "x"]);
  const earlier = async () => (await asked()).filter(m => m === "a").length;
  // The second choice looks 0.05 worse: x is not the only good move.
  game.analysis = [at(0.5), undefined, at(0.6, [["x", 0.6], ["z", 0.55]]), at(0.6), at(0.6)];
  assert.deepEqual([await earlier(), game.awaitsGreat("a b x")], [0, false]);
  // x is not the first choice.
  game.analysis = [at(0.5), undefined, at(0.6, [["z", 0.6], ["x", 0.4]]), at(0.6), at(0.6)];
  assert.deepEqual([await earlier(), game.awaitsGreat("a b x")], [0, false]);
  // The search before the move is shallower than the label budget: it asks once that search has the budget.
  const only = [["x", 0.6], ["z", 0.45]] as [string, number][];
  game.analysis = [at(0.5), undefined, at(0.6, only, game.labelVisits / 2), at(0.6), at(0.6)];
  assert.deepEqual([await earlier(), game.awaitsGreat("a b x")], [0, false]);
  // The position before b has its result already, and x does not gain on it: no search, no wait, and no Great.
  game.analysis = [at(0.5), at(0.58), at(0.6, only), at(0.6), at(0.6)];
  assert.deepEqual([await earlier(), game.awaitsGreat("a b x")], [0, false]);
  assert.equal(game.greatChecks.total, 0);
  // A deeper result before the move changes its first choice and its gap: the analysis asks for the search then.
  game.analysis = [at(0.5), undefined, at(0.6, only), at(0.6), at(0.6)];
  assert.deepEqual([await earlier(), game.awaitsGreat("a b x")], [1, true]);
});

test("the Analysis board's moves evaluated ask for the earlier position too, and the review's game moves do not", async () => {
  const board = await greatBranch(BOARD_ID);
  const only = (g: typeof board) => g.at(0.6, [["c", 0.6], ["z", 0.45]]);
  board.game.analysis = [board.at(0.5), undefined, only(board), board.at(0.6), board.at(0.6)];
  assert.deepEqual([(await board.asked()).includes("a"), board.game.awaitsGreat("a b c")], [false, false]); // not asked to evaluate
  board.game.judgedMain = { "a b c": true };
  assert.deepEqual([(await board.asked()).filter(m => m === "a").length, board.game.awaitsGreat("a b c")], [1, true]);
  // A review's game move: its stages search the position, so the analysis asks for nothing.
  const review = await greatBranch();
  review.game.analysis = [review.at(0.5), undefined, only(review), review.at(0.6), review.at(0.6)];
  assert.deepEqual([(await review.asked()).includes("a"), review.game.awaitsGreat("a b c")], [false, false]);
  assert.equal(review.game.greatChecks.total, 0); // no earlier result, so no Great to confirm
});

test("a move that may be Great waits while the network loads, and not where no search can come", async () => {
  /** The game with x evaluated, which the kept results make the only good move, and the label that they give it. The
   *  position before b has no result, so the Great still asks for its search. */
  const opened = async () => {
    const { game, at, branchX } = await greatBranch();
    await branchX(at(0.6), true);
    game.analysis = [at(0.5), undefined, at(0.6, [["x", 0.6], ["z", 0.45]]), at(0.6), at(0.6)];
    game.engineReady = false; // the network loads
    return game;
  };
  const game = await opened();
  assert.equal(game.awaitsGreat("a b x"), true);
  assert.equal(game.awaitsGreat("a b c"), false); // the game's own move: not asked to evaluate
  // The engine off: no search starts once the network is loaded.
  game.setPaused(true);
  assert.equal(game.awaitsGreat("a b x"), false);
  game.setPaused(false);
  assert.equal(game.awaitsGreat("a b x"), true);
  // The network is loaded: the move waits on, until its searches end.
  game.engineReady = true;
  assert.equal(game.awaitsGreat("a b x"), true);
  // Another network is chosen and does not load: its choice dropped the results that the Great would rest on.
  game.dropAnalysis();
  assert.equal(game.awaitsGreat("a b x"), false);
  // A review snapshot never loads a network, and searches nothing.
  const snapshot = await opened();
  snapshot.freeze("test", "m");
  assert.equal(snapshot.awaitsGreat("a b x"), false);
});

test("a turn of two that the board evaluated waits for its Great while the network loads", async () => {
  const { game, at } = await greatBranch(BOARD_ID, { moves: ["a", "b", "c", "d", "e"], rules: turnsOfTwo });
  game.engineReady = false;
  // The turn b c is the only good turn from position 1, and the position before the turn a has no result.
  game.analysis = [undefined, at(0.44, [["b", 0.44], ["x", 0.6]]), at(0.46, [["c", 0.46], ["y", 0.5]]), at(0.46), at(0.46), at(0.46)];
  game.judgedMain = { "a b": true, "a b c": true };
  assert.deepEqual([game.awaitsGreat("a b c"), game.awaitsGreat("a b")], [true, true]);
});

test("a turn of two that the board evaluates asks for the position before the other player's last turn, and waits for it", async () => {
  const enclosure = { moves: ["a", "b", "c", "d", "e"], rules: turnsOfTwo };
  const { game, at, asked } = await greatBranch(BOARD_ID, enclosure);
  // The second player's turn b c from position 1 is the only good turn (x looks 0.16 worse), and the first player's
  // turn a, before it, has no search yet. In the turn's middle, c is not the only good move (y looks 0.04 worse): the
  // turn alone asks for that search for c.
  game.analysis = [undefined, at(0.44, [["b", 0.44], ["x", 0.6]]), at(0.46, [["c", 0.46], ["y", 0.5]]), at(0.46), at(0.46), at(0.46)];
  game.judgedMain = { "a b": true, "a b c": true }; // both edges of the turn, as Evaluate quality asks (turnKeys)
  assert.deepEqual(await asked(), [""]); // once, for the turn and for its edge b
  // The turn waits as a whole, at its last edge c, and the edge b for its own Great.
  assert.deepEqual([game.awaitsGreat("a b c"), game.awaitsGreat("a b")], [true, true]);
  // The board shows a turn's label only where each of its edges was evaluated: without c, the turn asks for nothing.
  const one = await greatBranch(BOARD_ID, enclosure);
  one.game.analysis = game.analysis;
  one.game.judgedMain = { "a b": true };
  await one.asked();
  assert.equal(one.game.awaitsGreat("a b c"), false);
});

test("a Great's confirmation that the player asked for comes before the review's label stage", async () => {
  const { game, pool, at, asked, searches, branchX } = await greatBranch("g", { engines: 1 });
  // x is the only good move after a b, and keeps the 0.1 that b gave: its confirmation, the position after z, is asked for.
  game.analysis = [at(0.5), at(0.5), at(0.6, [["x", 0.6], ["z", 0.45]]), at(0.6), at(0.6)];
  await branchX(at(0.6), true);
  // Two searches at the label stage's priority (2): the first takes the engine, and the second waits, as the
  // confirmation does.
  for (const moves of [["a", "b", "c"], []])
    void pool.run(2, "label", engine => engine.analyse({ moves } as unknown as AnalysisQuery).done).catch(() => {});
  await turns();
  assert.deepEqual(await asked(), ["a b c"]);
  assert.equal(game.awaitsGreat("a b x"), true);
  searches[0].end(game.labelVisits);
  await turns();
  assert.equal(searches[1].moves.join(" "), "a b z"); // "Evaluating…" waits for the confirmation alone
});

test("a Great's search that another review depth drops is asked for again, though its depth stays the same", async () => {
  const { game, at, asked, searches, branchX } = await greatBranch("g", { engines: 1 });
  game.labelVisits = 512;
  // x is the only good move after a b, and keeps the gain: its confirmation searches the position after z to 512 visits.
  game.analysis = [at(0.5), at(0.5), at(0.6, [["x", 0.6], ["z", 0.45]]), at(0.6), at(0.6)];
  await branchX(at(0.6), true);
  game.focus(["a", "b", "c"]); // the position on screen's search takes the engine, and the confirmation waits
  await turns();
  assert.deepEqual(await asked(), ["a b c"]);
  // A review of 256 visits drops the confirmation from the pool's queue. The confirmation still searches 512 visits, as
  // deep as the position after x. The page asks for it again in the same flush of its effects (session.svelte.ts),
  // before the drop's rejection has settled.
  game.setReview(256);
  game.confirmGreats();
  for (let k = 0; k < searches.length; k++) {
    searches[k].end(4096);
    await turns();
  }
  assert.ok(searches.some(s => s.moves.join(" ") === "a b z"));
});

/** Holds the one engine of a pool of fakePool(1) with a task of the test, which runs to its end though the engine goes
 *  off, as a search not in slices does (EnginePool.halt). The searches asked for meanwhile wait in the pool's queue.
 *  Gives the call that ends the task. */
function holdEngine(pool: EnginePool) {
  let free!: () => void;
  void pool.run(2, "hold", () => new Promise<void>(resolve => { free = resolve; }));
  return () => free();
}

/** The engine off, which drops the searches that wait in the pool's queue: each ends with no result. Then the engine
 *  on again before those ends have settled, and the page's effect asks for the Greats as it comes on (session.svelte.ts).
 *  The analysis does not change after that, so the page asks for them again only at a later change. */
function offAndOn(game: { setPaused(paused: boolean): void; confirmGreats(): void }) {
  game.setPaused(true);
  game.setPaused(false);
  game.confirmGreats();
}

/** A review opened from the store, on a pool of one engine: c, the first player's first choice after a b, is the only
 *  good move (z looks 0.15 worse), and keeps the 0.1 that b gave. The review's last step confirms it with the search
 *  after z. `confirms` gives the engine's searches of that position, and `end` ends the first with its result and
 *  shows the result's batch. */
async function storedGreat() {
  const moves = ["a", "b", "c", "d"];
  const { game, pool, searches, at } = await greatBranch("g", { moves, engines: 1 });
  const results = [at(0.5), at(0.5), at(0.6, [["c", 0.6], ["z", 0.45]]), at(0.6), at(0.6)];
  for (const [i, a] of results.entries())
    await cachePut(analysisKey(pool.search!, pool.model!.sha256, moves.slice(0, i), game.labelVisits), a as unknown as Analysis<string>);
  await game.fromStore(pool.search!, pool.model!.sha256);
  assert.deepEqual([game.labelled, game.greatChecks], [game.passCount, { total: 1, done: 0 }]);
  const confirms = () => searches.filter(s => s.moves.join(" ") === "a b z");
  const end = async () => {
    confirms()[0].end(game.labelVisits);
    await turns();
    mock.timers.tick(BATCH_MS);
  };
  return { game, pool, searches, confirms, end };
}

test("the engine off and on again before a Great's confirmation ends: it is asked for again, and Review done comes", async () => {
  const { game, pool, confirms, end } = await storedGreat();
  const free = holdEngine(pool);
  game.confirmGreats();
  await turns();
  assert.equal(pool.waiting, 1); // the confirmation waits for the engine
  offAndOn(game);
  await turns();
  free();
  await turns();
  assert.equal(confirms().length, 1, "the confirmation is asked for again");
  await end();
  // Review done (ReviewBar): each position has the label stage's result, and each Great's search its own.
  assert.deepEqual([game.labelled, game.greatChecks], [game.passCount, { total: 1, done: 1 }]);
});

test("two engine offs while a Great's confirmation waits: it is asked for again once", async () => {
  const { game, pool, confirms, end } = await storedGreat();
  const free = holdEngine(pool);
  game.confirmGreats();
  await turns();
  offAndOn(game);
  offAndOn(game);
  await turns();
  free();
  await turns();
  assert.deepEqual([confirms().length, pool.waiting], [1, 0]);
  await end();
  assert.deepEqual([confirms().length, game.greatChecks], [1, { total: 1, done: 1 }]);
});

test("a Great's confirmation that runs while the engine goes off and on ends with its result, and runs no more", async () => {
  const { game, pool, confirms, end } = await storedGreat();
  game.confirmGreats();
  await turns();
  assert.equal(confirms().length, 1); // it runs: the engine off lets it end (EnginePool.halt)
  offAndOn(game);
  await turns();
  await end();
  game.confirmGreats(); // the page asks again at the result
  await turns();
  assert.deepEqual([confirms().length, pool.waiting, game.greatChecks], [1, 0, { total: 1, done: 1 }]);
});

/** Another network that does not load: the analysis goes back to the pool in use, and its results come back from the
 *  store (session.svelte.ts, #goBack). The page's effect then asks for the Greats. */
async function networkFails(game: { dropAnalysis(): void; keepPool(): void; sweep(): Promise<void>; confirmGreats(): void }) {
  game.dropAnalysis();
  await turns(); // the network loads, and fails
  game.keepPool();
  void game.sweep();
  await turns();
  game.confirmGreats();
  await turns();
}

test("another network that does not load while a Great's confirmation runs: it is asked for again once, and Review done comes", async () => {
  const { game, pool, searches, confirms } = await storedGreat();
  game.confirmGreats();
  await turns();
  assert.equal(confirms().length, 1); // it runs: the change of the network lets it end (EnginePool.halt)
  await networkFails(game);
  assert.deepEqual([game.labelled, game.greatChecks], [game.passCount, { total: 1, done: 0 }]);
  confirms()[0].end(game.labelVisits); // its result is dropped with the analysis that asked for it
  await turns();
  mock.timers.tick(BATCH_MS);
  assert.equal(game.greatChecks.done, 0);
  assert.equal(confirms().length, 2, "the confirmation is asked for again");
  game.confirmGreats(); // the page asks at another result, while it runs
  await turns();
  confirms()[1].end(game.labelVisits);
  await turns();
  mock.timers.tick(BATCH_MS);
  game.confirmGreats(); // and at its own result
  await turns();
  assert.deepEqual([searches.length, pool.waiting, game.labelled, game.greatChecks], [2, 0, game.passCount, { total: 1, done: 1 }]);
});

test("two networks that do not load while a Great's confirmation runs: it is asked for again once", async () => {
  const { game, pool, confirms } = await storedGreat();
  game.confirmGreats();
  await turns();
  await networkFails(game);
  await networkFails(game); // drops the confirmation that waits for the engine
  assert.deepEqual([confirms().length, pool.waiting], [1, 1]);
  confirms()[0].end(game.labelVisits);
  await turns();
  confirms()[1].end(game.labelVisits);
  await turns();
  mock.timers.tick(BATCH_MS);
  assert.deepEqual([confirms().length, pool.waiting, game.greatChecks], [2, 0, { total: 1, done: 1 }]);
});

test("a normal review: the player's steps do not stop a Great's confirmation, and it shows no result under 256 visits", async () => {
  const { game, pool, searches, confirms, end } = await storedGreat();
  game.confirmGreats();
  await turns();
  for (const [k, path] of [["a"], ["a", "b"], ["a", "b", "c"]].entries()) {
    game.focus(path); // each position on screen asks for its search, with one engine
    confirms()[0].partial(32 * (k + 1));
    await turns();
    mock.timers.tick(BATCH_MS);
  }
  assert.deepEqual([searches.length, confirms()[0].stopped, pool.waiting], [1, false, 1]);
  assert.equal(game.analysisOf(["a", "b", "z"]), undefined);
  confirms()[0].partial(LABEL_VISITS);
  mock.timers.tick(BATCH_MS);
  assert.equal(game.analysisOf(["a", "b", "z"])?.visits, LABEL_VISITS);
  await end();
  assert.deepEqual([confirms().length, game.greatChecks], [1, { total: 1, done: 1 }]);
  assert.deepEqual(searches[1].moves, ["a", "b", "c"]); // then the position on screen's
});

test("a Great's confirmation that ends with the engine on runs no more, nor at an engine off and on after its end", async () => {
  const { game, pool, confirms, end } = await storedGreat();
  game.confirmGreats();
  await turns();
  await end();
  game.confirmGreats(); // the page asks again at the result
  await turns();
  offAndOn(game);
  await turns();
  assert.deepEqual([confirms().length, pool.waiting, game.greatChecks], [1, 0, { total: 1, done: 1 }]);
});

test("the engine off and on again before a Great's earlier search ends: it is asked for again, and the move's label comes", async () => {
  const { game, pool, searches, at } = await greatBranch(BOARD_ID, { engines: 1 });
  // The board's move c, evaluated: the first player's first choice after a b, and the only good move (z looks 0.15
  // worse). The position a, before the other player's last turn, has no result: the Great asks for its search.
  const only = at(0.6, [["c", 0.6], ["z", 0.45]]);
  game.analysis = [at(0.5), undefined, only, at(0.6), at(0.6)];
  game.judgedMain = { "a b c": true };
  // The store has the move's own results, before and after it: the engine on reads them, and searches them no more.
  for (const [line, a] of [[["a", "b"], only], [["a", "b", "c"], at(0.6)]] as const)
    await cachePut(analysisKey(pool.search!, pool.model!.sha256, [...line], game.labelVisits), a as unknown as Analysis<string>);
  const free = holdEngine(pool);
  game.confirmGreats();
  await turns();
  assert.deepEqual([pool.waiting, game.awaitsGreat("a b c")], [1, true]); // the search of a waits for the engine
  offAndOn(game);
  await turns();
  free();
  await turns();
  const earlier = searches.find(s => s.moves.join(" ") === "a");
  assert.ok(earlier, "the search of the position before b is asked for again");
  earlier.end(game.labelVisits); // a: 0.5, so c keeps the gain, and its confirmation after z comes next
  await turns();
  mock.timers.tick(BATCH_MS);
  game.confirmGreats(); // the page asks again at the result
  await turns();
  searches.find(s => s.moves.join(" ") === "a b z")!.end(game.labelVisits);
  await turns();
  mock.timers.tick(BATCH_MS);
  assert.equal(game.awaitsGreat("a b c"), false); // the move shows its label, not "Evaluating…"
});

test("a move that looks like the only good move in the shallower result that shows a label waits for the label budget", async () => {
  const { game, at, asked, branchX } = await greatBranch();
  game.labelVisits = 512; // the review's depth: labels show from 256 visits on (LABEL_VISITS)
  await branchX(at(0.6, [], 256));
  await game.judge(["a", "b", "x"]);
  const only = [["x", 0.6], ["z", 0.45]] as [string, number][];
  // At 256 visits the label would show Best: the move waits, and asks for no search of the earlier position yet.
  game.analysis = [at(0.5), undefined, at(0.6, only, 256), at(0.6), at(0.6)];
  assert.deepEqual([(await asked()).includes("a"), game.awaitsGreat("a b x")], [false, true]);
  // Another first choice at 256 visits: the label shows.
  game.analysis = [at(0.5), undefined, at(0.6, [["z", 0.6], ["x", 0.4]], 256), at(0.6), at(0.6)];
  assert.equal(game.awaitsGreat("a b x"), false);
  // At the label budget it asks for the earlier position, as before.
  game.analysis = [at(0.5), undefined, at(0.6, only, 512), at(0.6), at(0.6)];
  assert.deepEqual([(await asked()).includes("a"), game.awaitsGreat("a b x")], [true, true]);
});

test("the threat: a search of the position after a pass, to the focus's visits and time limit, shown as it comes", async () => {
  const { game, searches } = await focusing();
  game.askThreat(["a"]);
  await settle();
  const threat = searches.find(s => s.moves.join(" ") === "a pass")!;
  assert.deepEqual([threat.query.maxVisits, threat.maxMs, game.threatState(["a"])], [4096, 2000, "searching"]);
  threat.partial(32);
  await turns();
  mock.timers.tick(BATCH_MS);
  assert.deepEqual([game.threatAt(["a"])?.visits, game.threatState(["a"])], [32, "searching"]);
  threat.end(4096);
  await turns();
  mock.timers.tick(BATCH_MS);
  assert.deepEqual([game.threatAt(["a"])?.visits, game.threatState(["a"])], [4096, "ready"]);
});

test("the threat gives way to the search of the player's own position, and another position's threat replaces it", async () => {
  const { pool, searches } = fakePool(1);
  const game = new GameAnalysis(words, pool, MOVES, BOARD_ID);
  await game.start();
  await game.sweep();
  game.setDepth(1024, null);
  game.askThreat(["a"]); // asked first, searched after the focus
  game.focus(["a"]);
  await turns();
  assert.deepEqual([searches.map(s => s.moves.join(" ")), game.threatState(["a"])], [["a"], "waiting"]);
  game.askThreat(["a", "b"]);
  searches[0].end(1024);
  await turns();
  mock.timers.tick(BATCH_MS);
  assert.deepEqual(searches.map(s => s.moves.join(" ")), ["a", "a b pass"]);
  assert.deepEqual([game.threatState(["a"]), game.threatState(["a", "b"])], ["unasked", "searching"]);
});

test("a stored threat is read, not searched again, and a review snapshot reads its threats from the store alone", async () => {
  const { game, pool, searches } = await focusing();
  await cachePut(analysisKey(pool.search!, pool.model!.sha256, ["a", "pass"], 4096), toAnalysis(words, reply(4096)));
  game.askThreat(["a"]);
  await turns();
  mock.timers.tick(BATCH_MS);
  assert.deepEqual([searches.length, game.threatAt(["a"])?.visits, game.threatState(["a"])], [1, 4096, "ready"]);
  const frozen = new GameAnalysis(words, pool, MOVES, "g-threat");
  await frozen.start();
  frozen.freeze(pool.search!, pool.model!.sha256);
  frozen.askThreat(["a"]);
  frozen.askThreat(["a", "b"]);
  await turns();
  assert.deepEqual([frozen.threatAt(["a"])?.visits, frozen.threatState(["a"]), frozen.threatState(["a", "b"]), searches.length],
                   [4096, "ready", "unavailable", 1]);
});

test("where the pass ends the game there is no threat, and no search", async () => {
  const { pool, searches } = fakePool();
  // The rules of a game that a pass ends
  const describeGame = async (q: PositionQuery) => (q.moves.at(-1) === "pass"
    ? { reply: { positions: [wordFields(q.moves.length, true)] } } : wordRules.describeGame(q));
  Object.assign(pool, { rules: { describeGame } });
  const game = new GameAnalysis(words, pool, MOVES, BOARD_ID);
  await game.start();
  await game.sweep();
  game.askThreat(["a"]);
  await turns();
  mock.timers.tick(BATCH_MS);
  assert.deepEqual([searches.length, game.threatState(["a"])], [0, "none"]);
});

test("where the game's engine refuses the pass (Game.noPass) there is no threat, and no rules or search are asked", async () => {
  const { pool, searches } = fakePool();
  const asked: string[] = [];
  const describeGame = async (q: PositionQuery) => { asked.push(q.moves.join(" ")); return wordRules.describeGame(q); };
  Object.assign(pool, { rules: { describeGame } });
  // The pass of a game whose first two moves have none, as Tak's first two plies
  const noPass = (p: PositionInfo) => (p.count! < 2 ? "the first two moves have no pass" : undefined);
  const game = new GameAnalysis({ ...words, noPass }, pool, MOVES, BOARD_ID);
  await game.start();
  await game.sweep();
  game.setDepth(4096, 2);
  for (const path of [[], ["a"], ["a", "b"]]) {
    game.askThreat(path);
    await turns();
  }
  mock.timers.tick(BATCH_MS);
  const passes = (moves: string[]) => moves.filter(m => m.endsWith("pass"));
  assert.deepEqual([passes(asked), passes(searches.map(s => s.moves.join(" ")))], [["a b pass"], ["a b pass"]]);
  assert.deepEqual([game.threatState([]), game.threatState(["a"]), game.threatState(["a", "b"])],
                   ["none", "none", "searching"]);
});

test("the engine off stops the threat's search, and the engine on searches it again", async () => {
  const { game, searches } = await focusing();
  game.askThreat(["a"]);
  await turns();
  game.setPaused(true);
  assert.equal(searches[1].stopped, true);
  searches[1].end(64);
  await turns();
  mock.timers.tick(BATCH_MS);
  assert.equal(game.threatState(["a"]), "ready"); // its result so far stays
  game.setPaused(false);
  await turns();
  assert.deepEqual([searches.length, searches[2]?.moves.join(" "), game.threatState(["a"])], [3, "a pass", "searching"]);
});

test("the map of the threat's position waits for the threat's search, which brings it, and gets no short search", async () => {
  const { game, searches } = await focusing();
  game.askThreat(["a"]);
  await turns();
  game.askOwnership([["a", "pass"]]);
  await turns();
  assert.deepEqual([searches.length, game.mapState(["a", "pass"])], [2, "waiting"]);
  searches[1].end(4096, false, { ownership: [0.5] });
  await turns();
  mock.timers.tick(BATCH_MS);
  assert.deepEqual([searches.length, game.mapState(["a", "pass"])], [2, "ready"]);
});

/** A search's reply at `visits` visits with Blue's win chance `blueWin` and lead `lead`, and no candidate. */
function valued(visits: number, blueWin: number, lead: number): AnalysisReply {
  const r = reply(visits);
  return { ...r, rootInfo: { ...r.rootInfo, winrate: blueWin, scoreLead: lead } };
}

test("a position with a deeper stored result than the threat's gets its size from a search with the threat's settings", async () => {
  const { game, pool, searches } = await focusing(); // the Depth: 4,096 visits, 2 seconds
  // The position after "a", Red to move, holds a deeper result: Red's win chance 0.9 at 8,192 visits
  await cachePut(analysisKey(pool.search!, pool.model!.sha256, ["a"], 8192), toAnalysis(words, valued(8192, 0.1, -40)));
  game.focus(["a"]);
  await turns();
  assert.equal(game.analysisOf(["a"])?.visits, 8192);
  game.askThreat(["a"]);
  await turns();
  const own = searches.find(s => s.moves.join(" ") === "a")!, threat = searches.find(s => s.moves.join(" ") === "a pass")!;
  assert.deepEqual([own.query.maxVisits, own.maxMs], [4096, 2000]); // the position too, with the threat's settings
  own.end(4096, false, valued(4096, 0.3, -20)); // Red 0.7, lead Red +20
  threat.end(4096, false, valued(4096, 0.8, 30)); // after the pass: Red 0.2, lead Blue +30
  await turns();
  mock.timers.tick(BATCH_MS);
  const cost = game.threatCost(["a"]);
  assert.ok(cost && Math.abs(cost.win - 0.5) < 1e-9, `the cost ${cost?.win}, not 0.7 against the deeper result`);
  assert.equal(cost.points, 50);
  assert.equal(game.analysisOf(["a"])?.visits, 8192); // the position keeps its deepest result
  // The position's result with the threat's settings is stored, and read again, not searched
  const again = new GameAnalysis(words, pool, MOVES, BOARD_ID);
  await again.start();
  await again.sweep();
  again.setDepth(4096, 2);
  again.focus(["a"]);
  again.askThreat(["a"]);
  await turns();
  mock.timers.tick(BATCH_MS);
  assert.ok(Math.abs((again.threatCost(["a"])?.win ?? 0) - 0.5) < 1e-9);
  assert.equal(searches.length, 3); // the first game's focus of [] and its two searches above, and nothing again
});

test("a review snapshot's threat size compares the stored threat with the position's stored result as deep, with no search", async () => {
  const { pool, searches } = fakePool();
  const search = "earlier", model = `earlier-${pool.model!.sha256}`;
  for (let i = 0; i <= MOVES.length; i++) await cachePut(analysisKey(search, model, MOVES.slice(0, i), 8192), toAnalysis(words, valued(8192, 0.1, -40)));
  await cachePut(analysisKey(search, model, ["a"], 1024), toAnalysis(words, valued(1024, 0.3, -20)));
  await cachePut(analysisKey(search, model, ["a", "pass"], 1024), toAnalysis(words, valued(1024, 0.8, 30)));
  const game = new GameAnalysis(words, pool, MOVES, "g-threat-snapshot");
  game.setReview(8192);
  await game.start();
  await game.fromStore(search, model);
  game.freeze(search, model);
  game.askThreat(["a"]);
  await turns();
  assert.equal(game.analysisOf(["a"])?.visits, 8192);
  const cost = game.threatCost(["a"]);
  assert.ok(cost && Math.abs(cost.win - 0.5) < 1e-9, `the cost ${cost?.win}`);
  assert.deepEqual([cost.points, searches.length], [50, 0]);
});

test("a review snapshot gets the position after the pass from the rules: the threat's line, and no threat where it ends the game", async () => {
  const { pool, searches } = fakePool();
  const describeGame = async (q: PositionQuery) => (q.moves.join(" ") === "a b pass"
    ? { reply: { positions: [wordFields(q.moves.length, true)] } } : wordRules.describeGame(q));
  Object.assign(pool, { rules: { describeGame } });
  const search = "earlier", model = `earlier-${pool.model!.sha256}`;
  await cachePut(analysisKey(search, model, ["a", "pass"], 1024), toAnalysis(words, reply(1024)));
  const game = new GameAnalysis(words, pool, MOVES, "g-threat-rules");
  await game.start();
  game.freeze(search, model);
  game.askThreat(["a"]);
  await turns();
  game.askThreat(["a", "b"]);
  await turns();
  assert.deepEqual([!!game.passedAt(["a"]), game.threatState(["a"]), game.threatState(["a", "b"]), searches.length],
                   [true, "ready", "none", 0]);
});

/** The searches of the position with these moves to these visits. */
const searchesOf = <S extends { moves: string[]; query: AnalysisQuery }>(searches: S[], moves: string, visits: number) =>
  searches.filter(s => s.moves.join(" ") === moves && s.query.maxVisits === visits);

test("with the Depth lowered, the threat's size compares two searches at the new Depth, and the deeper results stay", async () => {
  const { game, searches } = await focusing(); // the Depth: 4,096 visits, 2 seconds
  game.focus(["a"]);
  game.askThreat(["a"]);
  await turns();
  searchesOf(searches, "a", 4096)[0].end(4096, false, valued(4096, 0.3, -20));
  searchesOf(searches, "a pass", 4096)[0].end(4096, false, valued(4096, 0.8, 30));
  await turns();
  mock.timers.tick(BATCH_MS);
  assert.ok(Math.abs((game.threatCost(["a"])?.win ?? 0) - 0.5) < 1e-9);
  game.setDepth(1024, 2);
  await turns();
  // Both positions hold 4,096 visits: each is searched to the new Depth for the size, which waits for them
  const [own, threat] = [searchesOf(searches, "a", 1024), searchesOf(searches, "a pass", 1024)];
  assert.deepEqual([game.threatCost(["a"]), own.length, threat.length, own[0]?.maxMs], [undefined, 1, 1, 2000]);
  own[0].end(1024, false, valued(1024, 0.4, -10)); // Red 0.6, lead Red +10
  threat[0].end(1024, false, valued(1024, 0.6, 10)); // after the pass: Red 0.4, lead Blue +10
  await turns();
  mock.timers.tick(BATCH_MS);
  const cost = game.threatCost(["a"]);
  assert.ok(cost && Math.abs(cost.win - 0.2) < 1e-9, `the cost ${cost?.win}, not against a result of 4,096 visits`);
  assert.equal(cost.points, 20);
  assert.deepEqual([game.analysisOf(["a"])?.visits, game.threatAt(["a"])?.visits], [4096, 4096]);
});

test("a size's search runs on when its threat is asked again, and its part gives no size once the engine is off", async () => {
  const { game, pool, searches } = await focusing();
  await cachePut(analysisKey(pool.search!, pool.model!.sha256, ["a"], 8192), toAnalysis(words, valued(8192, 0.1, -40)));
  game.focus(["a"]);
  await turns();
  game.askThreat(["a"]);
  await turns();
  const sized = () => searchesOf(searches, "a", 4096);
  searchesOf(searches, "a pass", 4096)[0].end(4096, false, valued(4096, 0.8, 30));
  sized()[0].partial(64);
  await turns();
  mock.timers.tick(BATCH_MS);
  assert.ok(game.threatCost(["a"])); // its results so far, as they come
  game.askThreat(["a"]); // asked again, as the engine's work asks again for what the page wants (askAgain)
  await turns();
  assert.deepEqual([sized().length, sized()[0].stopped], [1, false]);
  game.setPaused(true);
  sized()[0].end(64);
  await turns();
  mock.timers.tick(BATCH_MS);
  assert.equal(game.threatCost(["a"]), undefined);
  game.setPaused(false);
  await turns();
  assert.deepEqual([sized().length, sized()[1].stopped], [2, false]);
});

test("the size compares the focus's own search, which the time limit stopped short of the deeper result the tree holds", async () => {
  const { game, pool, searches } = await focusing(); // the Depth: 4,096 visits, 2 seconds
  await cachePut(analysisKey(pool.search!, pool.model!.sha256, ["a"], 512), toAnalysis(words, valued(512, 0.1, -40)));
  await game.fromStore(pool.search!, pool.model!.sha256); // a review's result of 512 visits
  game.focus(["a"]);
  game.askThreat(["a"]);
  await turns();
  // Both searches stop at the time limit short of 512 visits: the tree keeps the review's result
  searchesOf(searches, "a", 4096)[0].end(150, true, valued(150, 0.3, -20));
  searchesOf(searches, "a pass", 4096)[0].end(160, true, valued(160, 0.8, 30));
  await turns();
  mock.timers.tick(BATCH_MS);
  const cost = game.threatCost(["a"]);
  assert.equal(game.analysisOf(["a"])?.visits, 512);
  assert.ok(cost && Math.abs(cost.win - 0.5) < 1e-9, `the cost ${cost?.win}, not against the result of 512 visits`);
  // Another time limit: both are searched again, and the size waits for them
  game.setDepth(4096, 5);
  game.focus(["a"]);
  await turns();
  assert.deepEqual([game.threatCost(["a"]), searchesOf(searches, "a", 4096).length, searchesOf(searches, "a pass", 4096).length],
                   [undefined, 2, 2]);
});

test("where the pass ends the game, a position deeper than the threat's settings gets no search for a size", async () => {
  const { pool, searches } = fakePool();
  const describeGame = async (q: PositionQuery) => (q.moves.at(-1) === "pass"
    ? { reply: { positions: [wordFields(q.moves.length, true)] } } : wordRules.describeGame(q));
  Object.assign(pool, { rules: { describeGame } });
  await cachePut(analysisKey(pool.search!, pool.model!.sha256, ["a"], 8192), toAnalysis(words, valued(8192, 0.1, -40)));
  const game = new GameAnalysis(words, pool, MOVES, BOARD_ID);
  await game.start();
  await game.sweep();
  game.setDepth(1024, null);
  await game.fromStore(pool.search!, pool.model!.sha256);
  game.askThreat(["a"]);
  await turns();
  mock.timers.tick(BATCH_MS);
  assert.deepEqual([searches.length, game.threatState(["a"]), game.threatCost(["a"])], [0, "none", undefined]);
});

// The opening book's values (useBook, Hedge School's design 32): the review judges the positions that the book holds
// by them, and its stages search only the others.
/** A book position's values (model.ts, Analysis `book`): Blue's win chance, the visits of the book's searches. */
const bookAt = (blueWin: number): Analysis<string> => ({ blueWin, visits: 512, candidates: [], book: true });

test("the book's values: the review judges by them, the stages search only outside the book, and the engine's own results stay", async () => {
  const { pool, searches } = fakePool();
  const game = new GameAnalysis(words, pool, MOVES, "g");
  await game.start();
  game.useBook([bookAt(0.5), bookAt(0.55)]);
  void game.sweep();
  await settle();
  // The sweep: the positions after a b and after a b c only (passCount: an unfinished game's end too)
  assert.deepEqual(searches.map(s => s.moves.join(" ")), ["a b", "a b c"]);
  for (const s of searches) s.end(SWEEP_VISITS);
  await turns();
  mock.timers.tick(BATCH_MS);
  assert.equal(game.swept, 4); // the book's positions count as done
  assert.deepEqual(searches.slice(2).map(s => s.moves.join(" ")), ["a b", "a b c"]); // then the label stage
  for (const s of searches.slice(2)) s.end(game.labelVisits);
  await turns();
  mock.timers.tick(BATCH_MS);
  assert.equal(game.labelled, 4);
  assert.equal(game.pending([]), false);
  const data = game.data({ blue: "First", red: "Second" })!;
  assert.deepEqual(data.analysis.map(a => a?.book ?? false), [true, true, false, false]);
  assert.deepEqual(data.searched!.map(a => a?.visits), [undefined, undefined, game.labelVisits, game.labelVisits]);
  // The position on screen in the book: the engine searches it for the analysis column, and the review keeps the book's
  game.focus([]);
  await settle();
  assert.deepEqual(searches.at(-1)!.moves, []);
  searches.at(-1)!.end(game.focusVisits);
  await turns();
  mock.timers.tick(BATCH_MS);
  const after = game.data({ blue: "First", red: "Second" })!;
  assert.equal(after.analysis[0]?.book, true);
  assert.equal(after.searched![0]?.visits, game.focusVisits);
});

test("a book that comes once the stages run: the searches that still wait for the engine skip its positions", async () => {
  const { game, searches } = await sweeping(1);
  assert.equal(searches.length, 1); // the start's search runs, and the others wait
  game.useBook([undefined, bookAt(0.5), bookAt(0.55)]);
  searches[0].end(SWEEP_VISITS);
  await turns();
  assert.deepEqual(searches.map(s => s.moves.join(" ")), ["", "a b c"]);
});

test("no values from the book, as where it did not load: the review searches every position", async () => {
  const { pool, searches } = fakePool();
  const game = new GameAnalysis(words, pool, MOVES, "g");
  await game.start();
  game.useBook([undefined, undefined, undefined, undefined]);
  void game.sweep();
  await settle();
  assert.deepEqual(searches.map(s => s.moves.join(" ")), ["", "a", "a b", "a b c"]);
  assert.equal(game.data({ blue: "First", red: "Second" })!.searched?.length, 4);
});

test("the Analysis board takes no book: its analysis has none", async () => {
  const { pool } = fakePool();
  const game = new GameAnalysis(words, pool, [], BOARD_ID);
  await game.start();
  game.useBook([bookAt(0.5)], async () => bookAt(0.5));
  await game.addLine(["a"], false);
  await turns();
  assert.deepEqual([game.bookResults, game.valuesAt(["a"])?.book], [[], undefined]);
});

test("no Great's confirmation from or into a position with the book's values", async () => {
  const { pool } = fakePool();
  const game = new GameAnalysis(words, pool, ["a", "b", "c", "d"], "g");
  await game.start();
  const at = (blueWin: number, candidates: [string, number][] = []) =>
    ({ blueWin, visits: game.labelVisits, candidates: candidates.map(([edge, w]) => ({ edge, visits: 10, blueWin: w })) });
  // c is the only good move at position 2, and it keeps what b gave: one search, as above
  game.analysis = [at(0.5), at(0.5), at(0.6, [["c", 0.6], ["x", 0.45]]), at(0.6), at(0.6)];
  assert.equal(game.greatChecks.total, 1);
  game.useBook([undefined, undefined, { ...game.analysis[2]!, book: true }]); // the position before c is the book's
  assert.equal(game.greatChecks.total, 0);
  game.useBook([undefined, undefined, undefined, { ...game.analysis[3]!, book: true }]); // the position after c
  assert.equal(game.greatChecks.total, 0);
  // The position before the other player's last turn is the book's, which the stages did not search: c keeps what b
  // gave by the book's value there, as the review's labels read it (data, earlierAt)
  game.analysis = [at(0.5), undefined, at(0.6, [["c", 0.6], ["x", 0.45]]), at(0.6), at(0.6)];
  game.useBook([undefined, { blueWin: 0.5, visits: 64, candidates: [], book: true }]);
  assert.equal(game.greatChecks.total, 1);
  assert.equal(game.earlierAt(["a", "b"], 0)?.book, true);
});

/** A game whose engine is ready, and a book that holds the positions after one move and after two (`held`, by the
 *  position: the test game's positions differ only by their count, so the book holds them whatever the line). After a,
 *  the second player's first choice z keeps Blue's win chance at 0.4, and x gives Blue 0.45. `looked`: the counts of
 *  the positions that the book was asked for. */
async function bookGame(engines?: number) {
  const { pool, searches } = fakePool(engines);
  // The rules answer from the position at `from`, as the engine's do (client.ts, describeGame): a variation's
  // positions have their own counts
  Object.assign(pool, { rules: { describeGame: async (q: PositionQuery, from = 0) =>
    ({ reply: { positions: Array.from({ length: q.moves.length - from + 1 }, (_, j) => wordFields(from + j)) } }) } });
  const game = new GameAnalysis(words, pool, MOVES, "g");
  await game.start();
  game.engineReady = true;
  const held: Record<number, Analysis<string>> = {
    1: { blueWin: 0.4, visits: 512, book: true, candidates: [{ edge: "z", visits: 0, blueWin: 0.4 }, { edge: "x", visits: 0, blueWin: 0.45 }] },
    2: { blueWin: 0.45, visits: 512, book: true, candidates: [] },
  };
  const looked: number[] = [];
  const give = () => game.useBook([undefined, held[1], held[2], undefined], async ({ count = -1 }) => { looked.push(count); return held[count]; });
  const searched = () => searches.map(s => s.moves.join(" "));
  return { game, searches, looked, give, searched };
}

test("Evaluate quality on a variation's book move: the book's label and loss, by edge and by turn, and no search", async () => {
  const { game, looked, give, searched } = await bookGame();
  give();
  await game.addLine(["a", "x", "y"], false);
  await turns();
  assert.deepEqual(looked, [2, 3]); // each of the variation's positions, once
  await game.judge(["a", "x"]);
  await turns();
  assert.deepEqual(searched(), []); // the positions before and after x are the book's
  // The labels as the view reads them (ReviewView, analysisAt, branchLabel and branchTurnAt): the book's values at both
  const at = (p: string[]) => game.valuesAt(p), node = game.branches["a x"];
  const after = valuesAfter(node.position, at(["a", "x"]), "lead", LABEL_VISITS);
  assert.equal(after?.book, true);
  assert.equal(judgeBranchMove(words, at(["a"]), after, 1, "x", "lead", LABEL_VISITS, game.secondAt(["a"]), game.earlierAt(["a"], 1)), "good");
  const turn = judgeTurn(words, 1, ["x"], at(["a"]), undefined, after, false, game.otherAt(["a"], ["x"]), undefined,
                         game.earlierAt(["a"], 1), "lead", LABEL_VISITS)!;
  assert.equal(turn.label, "good");
  assert.ok(Math.abs(turn.rawLoss - 0.05) < 1e-9);
  // The move after it leaves the book: the position after y is searched, and the position before it is not
  await game.judge(["a", "x", "y"]);
  await turns();
  assert.deepEqual(searched(), ["a x y"]);
  // A variation that reaches a book position by another line takes the book's values too: the book holds positions
  await game.addLine(["a", "w"], false);
  await turns();
  assert.equal(game.valuesAt(["a", "w"])?.book, true);
});

test("a book that comes after Evaluate quality started: its positions' searches that still wait are dropped", async () => {
  const { game, give, searched, searches } = await bookGame(1);
  await game.addLine(["a", "x"], false);
  await game.judge(["a", "x"]);
  await turns();
  assert.deepEqual(searched(), ["a"]); // no book yet: the position before x runs, and the position after it waits
  give();
  await turns();
  searches[0].end(LABEL_VISITS);
  await turns();
  assert.deepEqual(searched(), ["a"]);
  assert.equal(game.valuesAt(["a", "x"])?.book, true);
});

test("a book that does not answer for a variation's position: Evaluate quality searches it, as with no book", async () => {
  const { game, searched } = await bookGame();
  game.useBook([undefined, undefined, undefined, undefined], async () => { throw new Error("offline"); });
  await game.addLine(["a", "x"], false);
  await game.judge(["a", "x"]);
  await turns();
  assert.deepEqual(searched().sort(), ["a", "a x"]);
  assert.equal(game.valuesAt(["a", "x"])?.book, undefined);
});

test("a book that fails only after a while (Hedge School's time limit on a part): Evaluate quality waits, then searches", async () => {
  const { game, searches, searched } = await bookGame();
  // The book's lookup of the variation's positions, which answers when the test says: as Hedge School's book.ts after
  // its time limit, it gives no values (bookValues in apps/hedgeschool/src/lib/book/results.ts)
  const answers: ((a: Analysis<string> | undefined) => void)[] = [];
  game.useBook([undefined, undefined, undefined, undefined], () => new Promise(resolve => answers.push(resolve)));
  await game.addLine(["a", "x"], false);
  await game.judge(["a", "x"]);
  await turns();
  assert.deepEqual(searched(), [], "the evaluation waits for the book's answers");
  for (const answer of answers) answer(undefined);
  await turns();
  assert.deepEqual(searched().sort(), ["a", "a x"]);
  for (const s of searches) s.end(LABEL_VISITS);
  await turns();
  // The quality label as the view reads it: the move's, from the review's own searches, so no pulsing "…" stays
  const after = valuesAfter(game.branches["a x"].position, game.valuesAt(["a", "x"]), "lead", LABEL_VISITS);
  assert.equal(after?.book, undefined);
  assert.notEqual(judgeBranchMove(words, game.valuesAt(["a"]), after, 1, "x", "lead", LABEL_VISITS, game.secondAt(["a"]),
                                  game.earlierAt(["a"], 1)), null);
});

// A game with a komi (Hedge School's design 24): the record's komi, Red's starting score, reaches every search's query,
// the stored results' keys, the positions' scores and the game's end.
test("a review at a komi searches at it, keeps its results apart, and reads none stored at komi 0", async () => {
  const { pool, searches } = fakePool();
  const deep = 16384, model = pool.model!.sha256;
  // The game's every position at komi 0, deep: a review at 0 opens with them and searches nothing
  for (let i = 0; i <= MOVES.length; i++)
    await cachePut(analysisKey(pool.search!, model, MOVES.slice(0, i), deep), toAnalysis(words, reply(deep)));
  const even = new GameAnalysis(words, pool, MOVES, "even");
  await even.start();
  await even.fromStore(pool.search!, model);
  assert.ok(even.analysis.slice(0, even.passCount).every(a => a?.visits === deep));
  // The same moves at komi -300: none of those results, and every search asks at the komi
  const game = new GameAnalysis(words, pool, MOVES, "komi", null, { komi: -300 });
  await game.start();
  await game.fromStore(pool.search!, model);
  assert.ok(game.analysis.every(a => a === undefined));
  void game.sweep();
  await turns();
  assert.ok(searches.length > 0);
  assert.ok(searches.every(s => s.query.komi === -300 && s.query.includeOwnership));
  // Its results go under keys of their own, which name the komi before the moves
  const before = store.puts(STORES.analysis).length;
  searches[0].end(SWEEP_VISITS);
  await turns();
  const put = store.puts(STORES.analysis).slice(before).map(k => readAnalysisKey(String(k)));
  assert.deepEqual(put.map(k => [k.moves, k.visits]), [["komi=-300", SWEEP_VISITS]]);
  assert.deepEqual(keyMoves(null, ["a"], -300), ["komi=-300", "a"]);
  assert.deepEqual(keyMoves("start pos", ["a"], 7), ["@start_pos", "komi=7", "a"]);
  assert.deepEqual(keyMoves(null, ["a"]), ["a"]); // komi 0: the keys as before the komi
  // A key's parent: none at a start, at komi 0 or at a komi, nor at a set-up start
  assert.deepEqual(["", "a", "a b", "komi=-300", "komi=-300 a", "@s_1 komi=7", "@s_1 a"].map(parentKeyMoves),
                   [null, "", "a", null, "komi=-300", null, "@s_1"]);
  // A review at 0 never reads the komi's results: its start keeps its own
  const again = new GameAnalysis(words, pool, MOVES, "even2");
  await again.start();
  await again.fromStore(pool.search!, model);
  assert.equal(again.analysis[0]?.visits, deep);
  // The positions count the komi as Blue's starting score, from the start
  assert.deepEqual(game.positions.map(p => p.scores), MOVES.map(() => [300, 0]).concat([[300, 0]]));
  // The book's values are the engine's at komi 0: a review at a komi takes none, nor does a board (takesBook)
  assert.equal(game.takesBook, false);
  game.useBook([toAnalysis(words, reply(deep))]);
  assert.deepEqual(game.bookResults, []);
  assert.equal(again.takesBook, true);
  assert.equal(new GameAnalysis(words, pool, [], "a board", null, { board: true }).takesBook, false);
});

test("a komi game's end and labels follow the komi", async () => {
  // A game of one move, "a", which ends it with Blue 100 points ahead on the board. Before it, the engine gives Blue
  // 90%.
  const ends = {
    describeGame: async (q: PositionQuery) => ({ reply: { positions: Array.from({ length: q.moves.length + 1 }, (_, k) =>
      ({ ...wordFields(k, k === 1), scores: (k === 1 ? [100, 0] : [0, 0]) as [number, number] })) } }),
  };
  const deep = 16384;
  const at = async (komi: number) => {
    const { pool } = fakePool();
    Object.assign(pool, { rules: ends });
    const start = { ...reply(deep), rootInfo: { ...reply(deep).rootInfo, winrate: 0.9, scoreLead: 80 } } as AnalysisReply;
    await cachePut(analysisKey(pool.search!, pool.model!.sha256, keyMoves(null, [], komi), deep), toAnalysis(words, start));
    const game = new GameAnalysis(words, pool, ["a"], `ends${komi}`, null, { komi });
    await game.start();
    await game.fromStore(pool.search!, pool.model!.sha256);
    const data = game.data({ blue: "B", red: "R" })!;
    return { data, R: review(words, data, "lead", LABEL_VISITS) };
  };
  const even = await at(0), komi = await at(300);
  // At 0, Blue wins by 100: the move keeps Blue's win, and is no mistake
  assert.deepEqual(even.data.result, { blue: 100, red: 0 });
  assert.equal(even.R.blueWin[1], 1);
  assert.ok(!["inaccuracy", "mistake", "blunder"].includes(even.R.edges[0].label!));
  // At Red's komi of 300, Red wins by 200: Blue's 90% falls to 0, a blunder, and its loss in the lead counts the komi
  assert.deepEqual(komi.data.result, { blue: 100, red: 300 });
  assert.deepEqual([komi.R.blueWin[1], komi.R.blueScore[1]], [0, -200]);
  assert.equal(komi.R.edges[0].label, "blunder");
  assert.equal(komi.R.edges[0].pointsLost, 280);
});

// The weak walls (a prototype, Hedge School's design 30): one evaluation of the position on screen, on a CPU worker
const WALLS = { b: [0.4, null], r: [null, 0.7] };

test("the weak walls: asked for before the engine is ready, they wait, then come from one visit on a CPU worker", async () => {
  const { game, searches, cpu } = await noMaps(2, "g-walls1");
  game.askWalls(["a"]);
  await turns();
  assert.equal(game.wallState(["a"]), "waiting");
  void game.sweep();
  await turns();
  const asked = searches.find(s => s.query.includeWeakWalls);
  assert.ok(asked, "the walls are searched once the engine is ready");
  assert.deepEqual([asked!.query.moves, asked!.query.maxVisits], [["a"], 1]);
  assert.deepEqual(cpu, ["walls"]); // the GPU module refuses the field
  assert.equal(game.wallState(["a"]), "searching");
  asked!.end(1, false, { weakWalls: WALLS });
  await turns();
  assert.equal(game.wallState(["a"]), "ready");
  assert.deepEqual(game.wallsAt(["a"]), WALLS);
  game.askWalls(["a"]); // kept: no second search
  await turns();
  assert.equal(searches.filter(s => s.query.includeWeakWalls).length, 1);
  game.askWalls(null);
  assert.equal(game.wallState(["a", "b"]), "unasked");
});

test("the weak walls: an engine before protocol 0.6.2 gives none, and the page then asks it no more", async () => {
  const { game, searches } = await noMaps(2, "g-walls2");
  void game.sweep();
  await turns();
  game.askWalls(["a"]);
  await turns();
  searches.find(s => s.query.includeWeakWalls)!.end(1); // the field ignored: a reply with no weakWalls
  await turns();
  assert.equal(game.wallState(["a"]), "unsupported");
  game.askWalls(["a", "b"]);
  await turns();
  assert.equal(searches.filter(s => s.query.includeWeakWalls).length, 1);
  assert.equal(game.wallState(["a", "b"]), "unsupported");
});

test("the weak walls: a search that the engine off dropped is asked for again when the engine is on", async () => {
  const { game, searches } = await noMaps(1, "g-walls3");
  void game.sweep();
  await turns();
  game.askOwnership([["a"]]); // its short search holds the one engine
  await turns();
  game.askWalls(["a"]);
  await turns();
  assert.equal(game.wallState(["a"]), "waiting");
  game.setPaused(true); // its task is dropped from the queue
  await turns();
  assert.equal(game.wallState(["a"]), "waiting");
  game.setPaused(false);
  await turns();
  for (const s of searches.filter(s => !s.query.includeWeakWalls)) s.end(MAP_VISITS, false, { ownership: [0.1] });
  await turns();
  const walls = searches.filter(s => s.query.includeWeakWalls);
  assert.ok(walls.length >= 1, "asked for again");
  walls.at(-1)!.end(1, false, { weakWalls: WALLS });
  await turns();
  assert.equal(game.wallState(["a"]), "ready");
});

test("the weak walls: the search that waits for a position that the page left is dropped", async () => {
  const { game, searches } = await noMaps(1, "g-walls4");
  void game.sweep();
  await turns();
  game.askOwnership([["a"]]); // its short search holds the one engine
  await turns();
  game.askWalls(["a"]);
  await turns();
  assert.equal(game.wallState(["a"]), "waiting");
  game.askWalls(["a", "b"]); // the next position: the first one's search, still waiting, is dropped
  await turns();
  assert.equal(game.wallState(["a"]), "unasked");
  assert.equal(game.wallState(["a", "b"]), "waiting");
  for (const s of searches.filter(s => !s.query.includeWeakWalls)) s.end(MAP_VISITS, false, { ownership: [0.1] });
  await turns();
  assert.deepEqual(searches.filter(s => s.query.includeWeakWalls).map(s => s.query.moves), [["a", "b"]]);
});

test("the weak walls: the engine's refusal of the field gives none at all, and another engine error is the page's", async () => {
  const { game, searches } = await noMaps(2, "g-walls5");
  void game.sweep();
  await turns();
  game.askWalls(["a"]);
  await turns();
  // An error that names another field: the analysis's error, not the end of the game
  searches.find(s => s.query.includeWeakWalls)!.fail(new EngineError({ id: "a", error: "the engine failed", field: "moves" }));
  await turns();
  assert.match(game.engineError, /the engine failed/);
  assert.notEqual(game.wallState(["a"]), "none");
  // The refusal of the field by its name (a backend that does not give them): none at all
  game.askWalls(["a", "b"]);
  await turns();
  searches.filter(s => s.query.includeWeakWalls).at(-1)!.fail(new EngineError({ id: "a", error: "not on this backend", field: "includeWeakWalls" }));
  await turns();
  assert.equal(game.wallState(["a", "b"]), "unsupported");
});

test("the weak walls: the panel shows their search's failure until the walls come, also while a new search runs", async () => {
  const { game, searches } = await noMaps(2, "g-walls6");
  void game.sweep();
  await turns();
  game.askWalls(["a"]);
  await turns();
  const walls = () => searches.filter(s => s.query.includeWeakWalls);
  walls()[0].fail(new Error("the engine failed"));
  await turns();
  assert.equal(game.engineError, "the engine failed");
  game.askWalls(null);
  game.askWalls(["a"]); // asked for again: a new search
  await turns();
  assert.equal(walls().length, 2);
  assert.equal(game.engineError, "the engine failed"); // no result yet
  walls()[1].end(1, false, { weakWalls: WALLS });
  await turns();
  assert.equal(game.engineError, "");
});

test("the weak walls: a task that fails before its work runs (no CPU worker left) is not asked for again", async () => {
  const { game, pool } = await noMaps(2, "g-walls8");
  void game.sweep();
  await turns();
  // As the pool does when no search worker is left (pool.ts, strand): the task fails at once, and its work never runs.
  // A loop of asks would never end: the test's pool stops answering after 20.
  const run = pool.run.bind(pool), failure = new Error("the engine worker failed: Out of memory");
  let asks = 0;
  pool.run = ((priority: number, tag: string, work: Work<unknown>, opts?: { cpu?: boolean }) =>
    tag !== "walls" ? run(priority, tag, work, opts) : ++asks > 20 ? new Promise(() => {}) : Promise.reject(failure)) as typeof pool.run;
  game.askWalls(["a"]);
  await turns();
  assert.equal(asks, 1);
  assert.equal(game.engineError, failure.message);
});

test("the weak walls: another network that does not load, and the old search's end leaves the new one's state", async () => {
  const { game, searches } = await noMaps(2, "g-walls9");
  void game.sweep();
  await turns();
  game.askWalls(["a"]);
  await turns();
  const walls = () => searches.filter(s => s.query.includeWeakWalls);
  await networkFails(game); // the walls are asked for again (askAgain), while the old search still runs
  assert.equal(walls().length, 2);
  walls()[0].end(1, false, { weakWalls: WALLS });
  await turns();
  assert.equal(game.wallState(["a"]), "searching");
  game.askWalls(["a"]); // the page asks again: the new search still runs
  await turns();
  assert.equal(walls().length, 2);
  walls()[1].end(1, false, { weakWalls: WALLS });
  await turns();
  assert.equal(game.wallState(["a"]), "ready");
});

test("a line's map: another network that does not load, and the old search's failure leaves the new one's state", async () => {
  const { game, searches } = await noMaps(2, "g-lineMap");
  void game.sweep();
  await turns();
  const line = ["a", "q"]; // a position outside the tree, as after a candidate
  game.askOwnership([line]);
  await turns();
  const maps = () => searches.filter(s => s.moves.join(" ") === "a q");
  await networkFails(game); // the map is asked for again (askAgain), while the old search still runs
  assert.equal(maps().length, 2);
  maps()[0].fail(new Error("the engine failed"));
  await turns();
  assert.deepEqual([game.mapState(line), game.hasNoMap(line)], ["searching", false]);
  maps()[1].end(maps()[1].query.maxVisits!, false, { ownership: [0.5] });
  await turns();
  assert.equal(game.mapState(line), "ready");
});

test("the panel's engine error goes with the variation deleted: no search of its positions runs again", async () => {
  const { game, searches } = await greatBranch();
  await game.addLine(["a", "x"], false);
  await game.judge(["a", "x"]);
  await turns();
  searches.findLast(s => s.moves.join(" ") === "a x")!.fail(new Error("the engine failed"));
  await turns();
  assert.equal(game.engineError, "the engine failed");
  await game.deleteFrom(["a", "x"]);
  assert.equal(game.engineError, "");
});

test("the panel's engine error goes with the threat: a failed search for its size runs no more", async () => {
  const { game, searches } = await focusing(); // the Depth: 4,096 visits, 2 seconds
  game.focus(["a"]);
  game.askThreat(["a"]);
  await turns();
  searchesOf(searches, "a", 4096)[0].end(4096, false, valued(4096, 0.3, -20));
  searchesOf(searches, "a pass", 4096)[0].end(4096, false, valued(4096, 0.8, 30));
  await turns();
  mock.timers.tick(BATCH_MS);
  game.setDepth(1024, 2); // each position is searched to the new Depth for the size
  await turns();
  searchesOf(searches, "a", 1024)[0].fail(new Error("the engine failed"));
  await turns();
  assert.equal(game.engineError, "the engine failed");
  game.askThreat(null); // the threat ends, and the searches for its size
  assert.equal(game.engineError, "");
});
