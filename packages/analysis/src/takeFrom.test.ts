// Checks what a new analysis of a game takes from the one that the page showed until then (analysis.svelte.ts, takeFrom):
// Review again on a review snapshot (Hedge School's design 20) starts a new analysis, which reads the kept variations at
// its start, while the board stays and takes the player's changes. Each change made meanwhile is in the new analysis, and
// stays in the store at its next change: a move, a deletion, a promotion, a move evaluated, and a line that still waits
// for the rules. The old board's engine can end meanwhile, and the new analysis then still comes. A try of learning from
// mistakes with no verdict is no variation, and does not come. The browser can fail to read the kept variations for one of
// the two analyses, or for both: none of them goes, and neither does a change. Run: npm test.
import { test } from "node:test";
import assert from "node:assert/strict";
import "./testing/svelteModules.ts";
import { WorkerChannel } from "@abstractclass/engine/channel.ts";
import { EngineFailed } from "@abstractclass/engine/startCheck.ts";
import { STORES, dbGet, dbPut } from "@abstractclass/storage/db.ts";
import { memoryDb } from "@abstractclass/storage/memoryDb.ts";
import type { Game } from "./game.ts";
import type { KeptBranches, KeptNode } from "./kept.ts";
import type { Moment } from "./learn.ts";
import { words, type Words } from "./testing/game.ts";
import { rulesPool } from "./testing/pool.ts";

const db = memoryDb();
const { GameAnalysis } = await import("./analysis.svelte.ts");
type Analysis = InstanceType<typeof GameAnalysis<Words>>;

const MOVES = ["a", "b", "c"], ID = "g";
const stored = async () => (await dbGet<KeptBranches & { version: 2 }>(STORES.branches, ID))!.nodes;
const keysOf = (nodes: KeptNode[]) => nodes.map(n => n[0]).sort();
const shown = (g: Analysis) => Object.keys(g.branches).sort();
/** Waits for the changes of `g` under way, with their writes. */
const written = async (g: Analysis) => { while (g["changes"].size) await Promise.allSettled(g["changes"]); };

/** The browser fails to read the kept variations at the next time that an analysis asks: a read and its second try. */
const failRead = () => db.fail(2, "readonly", STORES.branches);

/** An analysis of the game a b c, started, and its engine, whose rules wait for `held` where it is set. */
async function analysis(traps?: string[], game: Game<Words> = words) {
  const engine = { held: null as Promise<void> | null };
  const g = new GameAnalysis(game, rulesPool({ traps, reached: () => engine.held ?? undefined }), MOVES, ID);
  await g.start();
  return { g, engine };
}
/** The review snapshot of the game whose variations `kept` are in the store, then Review again: the new analysis has
 *  read the store. The board still shows `old`. `traps`: where each one's engine fails. `unread`: the analyses that the
 *  browser fails to give the variations. */
async function again(kept: KeptNode[], { oldTraps, newTraps, unread = [] }:
                                         { oldTraps?: string[]; newTraps?: string[]; unread?: ("old" | "new")[] } = {}) {
  await dbPut(STORES.games, ID, {});
  await dbPut(STORES.branches, ID, { version: 2, nodes: kept } satisfies KeptBranches);
  if (unread.includes("old")) failRead();
  const { g: old, engine } = await analysis(oldTraps);
  if (unread.includes("new")) failRead();
  const { g } = await analysis(newTraps);
  return { old, engine, g };
}

test("a move made on the old board while the new review starts is in the new review, and stays in the store", async () => {
  const { old, g } = await again([["a x", 0]]);
  await old.addLine(["a", "n"]);
  assert.deepEqual(keysOf(await stored()), ["a n", "a x"]);
  await g.takeFrom(old); // the page shows the new review
  assert.deepEqual(shown(g), ["a n", "a x"]);
  await g.addLine(["a", "m"]);
  assert.deepEqual(await stored(), [["a x", 0], ["a n", 1], ["a m", 2]]);
});

test("a deletion on the old board stands in the new review, and a move played again after it too", async () => {
  const { old, g } = await again([["a x", 0], ["a x y", 0], ["a b z", 1], ["a b z w", 0]]);
  await old.deleteFrom(["a", "x"]);
  await old.deleteFrom(["a", "b", "z"]);
  await old.addLine(["a", "b", "z"]); // without what followed it
  await g.takeFrom(old);
  assert.deepEqual(shown(g), ["a b z"]);
  await g.addLine(["a", "m"]);
  assert.deepEqual(keysOf(await stored()), ["a b z", "a m"]);
});

test("a move evaluated before, deleted on the old board and played again there, is not evaluated in the new review", async () => {
  const { old, g } = await again([["a x", 0, 1], ["a y", 1, 1]]);
  await old.deleteFrom(["a", "x"]);
  await old.addLine(["a", "x"]);
  await g.takeFrom(old);
  assert.deepEqual([!!g.branches["a x"].judged, g.branches["a y"].judged], [false, true]);
  await g.addLine(["a", "m"]);
  assert.deepEqual((await stored()).filter(n => n[2]).map(n => n[0]), ["a y"]);
});

test("a promotion on the old board, and a move evaluated there, are the new review's", async () => {
  const { old, g } = await again([["a x", 0], ["a y", 1]]);
  await old.promote(["a", "y"]);
  await old.judge(["a", "x"]);
  await g.takeFrom(old);
  assert.ok(g.branches["a y"].order < g.branches["a x"].order);
  assert.deepEqual([g.branches["a x"].judged, g.branches["a y"].judged], [true, undefined]); // the sweep searches it
  const before = await stored();
  await g.addLine(["a", "m"]);
  assert.deepEqual((await stored()).slice(0, 2).sort(), before.sort());
});

test("a line of the old board that still waits for the rules, and its write, come before the new review shows", async () => {
  const { old, engine, g } = await again([["a x", 0]]);
  let answer = () => {};
  engine.held = new Promise(resolve => (answer = resolve));
  const played = old.addLine(["a", "n"]);
  let taken = false;
  const taking = g.takeFrom(old).then(() => { taken = true; });
  await new Promise(resolve => setTimeout(resolve, 10));
  assert.equal(taken, false);
  answer();
  await taking;
  assert.equal(await played, true); // the page goes there
  assert.deepEqual([shown(g), keysOf(await stored())], [["a n", "a x"], ["a n", "a x"]]);
});

test("a line that the old board's engine fails at does not hold the new review back", async () => {
  const { old, g } = await again([["a x", 0]], { oldTraps: ["a n"] });
  const played = assert.rejects(old.addLine(["a", "n"]), /unreachable/); // the page says so, as before
  await g.takeFrom(old);
  await played;
  assert.deepEqual(shown(g), ["a x"]);
});

test("the old board's engine ends with questions open: they fail, and the new review comes with the other changes", async () => {
  const { old, engine, g } = await again([["a x", 0]]);
  // A worker that never answers. The end of its pool ends it (EnginePool.terminate)
  const rules = new WorkerChannel<{ id: number }>({ postMessage() {}, terminate() {} } as unknown as Worker);
  engine.held = rules.send<unknown>({}).done.then(() => {});
  const position = old.positionAt(["a"])!;
  old.openMoment({ start: 1, end: 2, player: position.player, unit: "edge", moves: ["b"], best: ["z"], position } as unknown as Moment<Words>);
  const ended = [old.addLine(["a", "n"]), old.playTry(["a", "t"], () => {})].map(p => assert.rejects(p, /the engine worker ended/));
  await old.judge(["a", "x"]); // asks the rules nothing
  let taken = false;
  const taking = g.takeFrom(old).then(() => { taken = true; });
  await new Promise(resolve => setTimeout(resolve, 10));
  assert.equal(taken, false);
  rules.terminate();
  await Promise.all([taking, ...ended]);
  assert.deepEqual([shown(g), g.branches["a x"].judged], [["a x"], true]);
  await assert.rejects(old.addLine(["a", "m"]), /the engine worker ended/); // a later question fails at once
  await g.takeFrom(old);
});

test("a variation that another tab added stays, where the new analysis read it", async () => {
  const { old } = await again([["a x", 0]]);
  await dbPut(STORES.branches, ID, { version: 2, nodes: [["a x", 0], ["a y", 1]] } satisfies KeptBranches);
  const { g } = await analysis();
  await old.addLine(["a", "n"]); // the old board's write, which lacks it
  await g.takeFrom(old);
  assert.deepEqual(shown(g), ["a n", "a x", "a y"]);
  await g.addLine(["a", "m"]);
  assert.deepEqual(keysOf(await stored()), ["a m", "a n", "a x", "a y"]);
});

test("an earlier engine's results do not come with the variations", async () => {
  const { old, g } = await again([["a x", 0]]);
  await old.addLine(["a", "n"]);
  old.branches = Object.fromEntries(Object.entries(old.branches).map(([k, n]) =>
    [k, { ...n, analysis: { blueWin: 0.9, visits: 512, candidates: [] } }]));
  await g.takeFrom(old);
  assert.deepEqual(Object.values(g.branches).map(n => n.analysis), [undefined, undefined]);
});

test("a try with no verdict does not come: it is not the player's variation", async () => {
  const { old, g } = await again([["a x", 0]]);
  const position = old.positionAt(["a"])!;
  old.openMoment({ start: 1, end: 2, player: position.player, unit: "edge", moves: ["b"], best: ["z"], position } as unknown as Moment<Words>);
  void old.playTry(["a", "t"], () => {});
  await new Promise(resolve => setTimeout(resolve, 10));
  assert.ok("a t" in old.shownBranches);
  await g.takeFrom(old);
  assert.deepEqual([shown(g), Object.keys(g.shownBranches)], [["a x"], ["a x"]]);
});

test("the new review's engine fails at a kept line: the changes of the old board join the kept tree", async () => {
  const { old, g } = await again([["a x", 0], ["a y", 1], ["a b z", 0]], { newTraps: ["a x"] });
  await old.addLine(["a", "n"]);
  await old.deleteFrom(["a", "b", "z"]);
  await old.promote(["a", "y"]);
  await g.takeFrom(old);
  assert.deepEqual(shown(g), ["a n", "a x", "a y"]); // the old board had read it
  await g.addLine(["a", "m"]);
  assert.deepEqual(await stored(), [["a x", 0], ["a y", -1], ["a n", 2], ["a m", 3]]);
});

test("a kept line that the new review's engine failed to read is missing there, until the old board gives or deletes it", async () => {
  for (const change of [() => {}, (old: Analysis) => old.deleteFrom(["a", "x"])]) {
    const { old, g } = await again([["a x", 0]], { newTraps: ["a x"] });
    assert.notEqual(g.readFailure, null);
    await change(old);
    await g.takeFrom(old);
    assert.equal(g.readFailure, null);
  }
  const { old, g } = await again([["a x", 0]], { oldTraps: ["a x"], newTraps: ["a x"] });
  await g.takeFrom(old);
  assert.notEqual(g.readFailure, null);
});

test("the old board's engine failed at a kept line: the new review keeps it, and takes the old board's move", async () => {
  const { old, g } = await again([["a x", 0], ["a b z", 0]], { oldTraps: ["a x"] });
  await old.addLine(["a", "n"]);
  await old.deleteFrom(["a", "b", "z"]); // the screen's alone: the kept tree stays whole
  await g.takeFrom(old);
  assert.deepEqual(shown(g), ["a b z", "a n", "a x"]);
  await g.addLine(["a", "m"]);
  assert.deepEqual(keysOf(await stored()), ["a b z", "a m", "a n", "a x"]);
});

const XY: KeptNode[] = [["a x", 0], ["a y", 1]];
const inOrder = (nodes: KeptNode[]) => [...nodes].sort((a, b) => a[1] - b[1]).map(n => n[0]);

test("a new move promoted on an old board whose engine failed is the first in the new review, as in the store", async () => {
  for (const traps of [{ oldTraps: ["a x"] }, { oldTraps: ["a x"], newTraps: ["a x"] }]) {
    const { old, g } = await again(XY, traps);
    await old.addLine(["a", "n"]);
    await old.promote(["a", "n"]);
    await g.takeFrom(old);
    assert.deepEqual(inOrder(await stored()), ["a n", "a x", "a y"]);
    assert.deepEqual(inOrder(g["nodesToKeep"](g.branches)), ["a n", "a x", "a y"]);
    assert.ok(g.branches["a n"].order < g.branches["a y"].order);
  }
});

test("a kept move promoted after a new one stays before it, where the new review's engine fails", async () => {
  const { old, g } = await again(XY, { newTraps: ["a x"] });
  await old.addLine(["a", "n"]);
  await old.promote(["a", "n"]);
  await old.promote(["a", "y"]);
  await g.takeFrom(old);
  assert.deepEqual(inOrder(await stored()), ["a y", "a n", "a x"]);
  assert.deepEqual(inOrder(g["nodesToKeep"](g.branches)), ["a y", "a n", "a x"]);
});

test("the browser gave the kept variations to the old board alone: the new review takes them from there", async () => {
  const { old, g } = await again(XY, { unread: ["new"] });
  assert.notEqual(g.readFailure, null);
  await old.addLine(["a", "n"]);
  await old.deleteFrom(["a", "y"]);
  await g.takeFrom(old);
  assert.deepEqual([shown(g), g.readFailure], [["a n", "a x"], null]);
  await g.addLine(["a", "m"]);
  assert.deepEqual(await stored(), [["a x", 0], ["a n", 2], ["a m", 3]]); // the deletion stands
});

test("the same, and the old board's engine failed at a line: it stays missing, with the panel's line, and in the store", async () => {
  const { old, g } = await again(XY, { oldTraps: ["a x"], unread: ["new"] });
  await g.takeFrom(old);
  assert.deepEqual([shown(g), g.readFailure instanceof EngineFailed, g.engineError], [["a y"], true, old.engineError]);
  await g.addLine(["a", "m"]);
  assert.deepEqual(await stored(), [...XY, ["a m", 2]]);
});

test("the browser gave the kept variations to the new review alone: it writes the old board's changes, once and after them", async () => {
  const { old, g } = await again(XY, { unread: ["old"] });
  for (const change of [() => old.addLine(["a", "n"]), () => old.addLine(["a", "k"]), () => old.promote(["a", "k"])]) {
    failRead();
    await change();
  }
  assert.deepEqual(await stored(), XY); // no change reached the store
  assert.deepEqual([old.openedUnread, old.changesUnkept, g.openedUnread, g.changesUnkept], [true, true, false, false]);
  const writes = db.puts(STORES.branches).length;
  await g.takeFrom(old);
  assert.deepEqual([g.openedUnread, g.changesUnkept], [true, true]); // the page's line stays until the write
  assert.deepEqual([shown(g), g.readFailure], [["a k", "a n", "a x", "a y"], null]);
  await written(g);
  assert.deepEqual((await stored()).sort((a, b) => a[1] - b[1]), [...XY, ["a k", 2], ["a n", 3]]);
  assert.equal(db.puts(STORES.branches).length, writes + 1);
  assert.equal(g.changesUnkept, false);
  await g.addLine(["a", "m"]);
  assert.deepEqual((await stored()).at(-1), ["a m", 4]);
});

test("the same, and a move of the old board that is a kept one: deleted there, it stays, and nothing is written", async () => {
  const { old, g } = await again([["a x", 0, 1]], { unread: ["old"] });
  for (const change of [() => old.addLine(["a", "x"]), () => old.deleteFrom(["a", "x"])]) {
    failRead();
    await change();
  }
  const writes = db.puts(STORES.branches).length;
  await g.takeFrom(old);
  await written(g);
  assert.deepEqual([shown(g), g.branches["a x"].judged, db.puts(STORES.branches).length], [["a x"], true, writes]);
  assert.deepEqual([old.changesUnkept, g.changesUnkept], [true, false]); // no change of the player's is left
});

test("the browser gave the kept variations to the old board at its change: its moves come after them in the new review", async () => {
  const { old, g } = await again(XY, { unread: ["old"] });
  await old.addLine(["a", "n"]);
  assert.deepEqual(await stored(), [...XY, ["a n", 2]]);
  await g.takeFrom(old);
  assert.equal(g.readFailure, null);
  await g.addLine(["a", "m"]);
  assert.deepEqual(await stored(), [...XY, ["a n", 2], ["a m", 3]]);
});

test("the same, and a full store refused the old board's write: the page's note stays until the browser keeps the changes", async () => {
  const { old, g } = await again(XY, { unread: ["old"] });
  failRead();
  await old.addLine(["a", "n"]);
  db.full(true);
  await old.addLine(["a", "k"]); // reads them, and the store refuses both moves
  await g.takeFrom(old);
  db.full(false);
  assert.deepEqual([shown(g), g.changesUnkept], [["a k", "a n", "a x", "a y"], false]);
  assert.equal(g.whyNotKept, "full");
  await g.addLine(["a", "m"]);
  const inStore = db.rows(STORES.branches).get(ID) as { nodes: KeptNode[] }; // without the tab's memory
  assert.deepEqual([keysOf(inStore.nodes), g.whyNotKept], [["a k", "a m", "a n", "a x", "a y"], null]);
});

test("a deletion that a full store refused before the old board opened, which the browser gave nothing: its reason stays", async () => {
  await dbPut(STORES.games, ID, {});
  await dbPut(STORES.branches, ID, { version: 2, nodes: [["a x", 0]] } satisfies KeptBranches);
  const { g: first } = await analysis();
  db.full(true);
  await first.deleteFrom(["a", "x"]);
  db.full(false);
  failRead();
  const { g: old } = await analysis(), { g } = await analysis(); // the tab's memory has the tree without a x
  assert.deepEqual([shown(old), old.whyNotKept], [[], "full"]);
  await g.takeFrom(old);
  await written(g);
  assert.deepEqual([shown(g), g.whyNotKept, keysOf((db.rows(STORES.branches).get(ID) as { nodes: KeptNode[] }).nodes)], [[], "full", ["a x"]]);
  await g.addLine(["a", "m"]);
  assert.deepEqual([g.whyNotKept, keysOf((db.rows(STORES.branches).get(ID) as { nodes: KeptNode[] }).nodes)], [null, ["a m"]]);
});

test("the browser gave neither the kept variations: the new review reads them again to write the old board's change", async () => {
  for (const fails of [false, true]) {
    const { old, g } = await again(XY, { unread: ["old", "new"] });
    failRead();
    await old.addLine(["a", "n"]);
    if (fails) failRead();
    await g.takeFrom(old);
    await written(g);
    assert.deepEqual(await stored(), fails ? XY : [...XY, ["a n", 2]]);
    assert.notEqual(g.readFailure, null); // the screen lacks them
    await g.addLine(["a", "m"]); // reads them again where that failed too
    assert.deepEqual(await stored(), [...XY, ["a n", 2], ["a m", 3]]);
  }
});
