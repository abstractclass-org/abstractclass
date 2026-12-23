// Checks a line that the player adds to the tree (analysis.svelte.ts, addLine and playLine; docs/design/
// 07-lines-and-variations.md, item 7) when the tree changes while the rules answer: a line whose start the player deletes
// meanwhile is dropped, so that neither the tree nor the store holds a position without its start. Run: npm test.
import { test } from "node:test";
import assert from "node:assert/strict";
import "./testing/svelteModules.ts";
import type { EnginePool } from "@abstractclass/engine/pool.ts";
import type { PositionQuery } from "@abstractclass/engine/protocol.ts";
import { STORES, dbGet, dbPut } from "@abstractclass/storage/db.ts";
import { memoryDb } from "@abstractclass/storage/memoryDb.ts";
import type { Game } from "./game.ts";
import { BOARD_ID, type KeptBoard, type KeptBranches, type KeptNode } from "./kept.ts";
import { words, type Words } from "./testing/game.ts";
import { fakePool, turns, turnsOfTwo } from "./testing/pool.ts";
import { turnFromCount } from "./turns.ts";

memoryDb();

const { GameAnalysis } = await import("./analysis.svelte.ts");

/** Turns of two moves after the first, as Enclosure's. */
const twos: Game<Words> = { ...words, turn: turnFromCount };
/** The same turns, where the rules are asked for each turn's other order too, as Cyanotype's are. */
const swaps: Game<Words> = { ...twos, otherOrder: moves => (moves.length < 2 ? null : moves.toReversed()), settleOrder: before => before };

let games = 0;
/** The game a b c with the variations `kept`, or the Analysis board where `board`. `hold` keeps back the rules' answer
 *  on a line until the function that it gives is called. `tree` and `stored`: the variations on the screen and in the
 *  store. */
function opened({ game = twos, kept = [], board = false }: { game?: Game<Words>; kept?: KeptNode[]; board?: boolean } = {}) {
  const id = board ? BOARD_ID : `line-${++games}`, { pool } = fakePool(), held = new Map<string, Promise<void>>(), asked: string[] = [];
  Object.assign(pool, { rules: { describeGame: async (q: PositionQuery, from = 0) => {
    const line = q.moves.join(" ");
    asked.push(line);
    await held.get(line);
    return { reply: { positions: (await turnsOfTwo.describeGame(q)).reply.positions.slice(from) } };
  } } });
  const g = new GameAnalysis(game, pool as unknown as EnginePool, board ? [] : ["a", "b", "c"], id);
  const started = (async () => {
    await dbPut(STORES.games, id, {});
    await dbPut(STORES.branches, id, { version: 2, nodes: kept } satisfies KeptBranches);
    await g.start();
  })();
  return {
    g, asked, started,
    hold(line: string) {
      let release = () => {};
      held.set(line, new Promise(resolve => (release = resolve)));
      return release;
    },
    tree: () => Object.keys(g.shownBranches).sort(),
    stored: async () => (await dbGet<KeptBranches & { version: 2 }>(STORES.branches, id))!.nodes.map(n => n[0]).sort(),
  };
}
const path = (line: string) => line.split(" ");

// The rules are asked twice for a turn's second move: for its position, then for the turn's other order
for (const [wait, question] of [["the line's positions", "a x y"], ["the turn's other order", "a y x"]]) {
  test(`a move whose start is deleted while the rules answer on ${wait} is dropped`, async () => {
    const t = opened({ game: swaps, kept: [["a k", 0], ["a x", 1]] }), release = t.hold(question);
    await t.started;
    const added = t.g.addLine(path("a x y"));
    await turns();
    assert.equal(t.asked.at(-1), question);
    await t.g.deleteFrom(path("a x"));
    release();
    assert.equal(await added, false);
    assert.deepEqual([t.tree(), await t.stored()], [["a k"], ["a k"]]);
  });
}

test("a line from the game's own line stays, whatever variation is deleted meanwhile", async () => {
  for (const line of ["a x", "x", "a b c x y"]) {
    const t = opened({ game: swaps, kept: [["a k", 0]] }), release = t.hold(line);
    await t.started;
    const added = t.g.addLine(path(line));
    await turns();
    await t.g.deleteFrom(path("a k"));
    release();
    assert.equal(await added, true, line);
    assert.ok(t.tree().includes(line), line);
    assert.deepEqual(await t.stored(), t.tree(), line);
  }
});

test("two quick moves both stay, whichever answer of the rules comes first", async () => {
  for (const order of [["a x", "a x y"], ["a x y", "a x"]]) {
    const t = opened({ game: swaps }), release = Object.fromEntries(order.map(line => [line, t.hold(line)]));
    await t.started;
    const added = ["a x", "a x y"].map(line => t.g.addLine(path(line)));
    for (const line of order) {
      await turns();
      release[line]();
    }
    assert.deepEqual(await Promise.all(added), [true, true]);
    assert.deepEqual([t.tree(), await t.stored()], [["a x", "a x y"], ["a x", "a x y"]]);
  }
});

test("a deletion stands where the player plays the deleted move again before the rules answer", async () => {
  const t = opened({ kept: [["a x", 0]] }), release = t.hold("a x y");
  await t.started;
  const added = t.g.addLine(path("a x y"));
  await turns();
  await t.g.deleteFrom(path("a x"));
  assert.equal(await t.g.addLine(path("a x")), true);
  release();
  assert.equal(await added, false);
  assert.deepEqual([t.tree(), await t.stored()], [["a x"], ["a x"]]);
});

test("a line that the tree has already is there, with no question to the rules", async () => {
  const t = opened({ kept: [["a x", 0]] });
  await t.started;
  t.asked.length = 0;
  for (const line of ["a x", "a b"]) assert.equal(await t.g.addLine(path(line)), true, line);
  assert.deepEqual(t.asked, []);
});

test("the board's move is dropped where the end of its main line is deleted while the rules answer", async () => {
  const t = opened({ board: true });
  await t.started;
  assert.equal(await t.g.playLine(["a", "b"]), true);
  const release = t.hold("a b c"), played = t.g.playLine(["a", "b", "c"]);
  await turns();
  await t.g.deleteFrom(["a", "b"]);
  release();
  assert.equal(await played, false);
  const kept = (await dbGet<KeptBoard>(STORES.branches, BOARD_ID))!;
  assert.deepEqual([t.g.mainNames, t.tree(), kept.main, kept.nodes.map(n => n[0])], [["a"], [], ["a"], ["a"]]);
});

test("a variation deleted while the kept ones load does not come back with the lines after it", async () => {
  const t = opened({ kept: [["a x", 0], ["a x y", 0], ["a x z", 1], ["a x w", 2], ["a k", 1]] }), release = t.hold("a x z");
  while (!t.asked.includes("a x z")) await turns();
  assert.deepEqual(t.tree(), ["a x", "a x y"]); // on the screen, while the rules answer on the next line
  await t.g.deleteFrom(path("a x"));
  release();
  await t.started;
  assert.deepEqual(t.tree(), ["a k"]);
});

test("the same with the deleted move played again: it comes back alone, before and after its other line's turn to load", async () => {
  for (const turn of ["a x z", "a k"]) { // the line that the rules answer on at the deletion
    const t = opened({ kept: [["a x", 0], ["a x y", 0], ["a x z", 1], ["a k", 1]] }), release = t.hold(turn);
    while (!t.asked.includes(turn)) await turns();
    await t.g.deleteFrom(path("a x"));
    await t.g.addLine(path("a x"));
    release();
    await t.started;
    assert.deepEqual([t.tree(), await t.stored()], [["a k", "a x"], ["a k", "a x"]], turn);
  }
});

test("a kept move that the player plays and deletes while its own line loads stays deleted, with the line", async () => {
  const t = opened({ kept: [["a x", 0], ["a x y", 0]] }), release = t.hold("a x y");
  while (!t.asked.includes("a x y")) await turns();
  await t.g.addLine(path("a x"));
  await t.g.deleteFrom(path("a x"));
  release();
  await t.started;
  assert.deepEqual([t.tree(), await t.stored()], [[], []]);
});
