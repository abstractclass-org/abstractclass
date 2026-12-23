// Checks what stays of a kept tree (kept.ts) when the engine fails while its lines load (analysis.svelte.ts, addNodes):
// the Analysis board's tree and a reviewed game's variations. Only the engine's own refusal (an EngineError) drops a
// node. Any other failure says nothing of the line: the panel shows the engine's error, no later change writes a shorter
// tree over the kept one, and a new load brings it back whole, with the moves that the player added meanwhile.
// Run: npm test.
import { test } from "node:test";
import assert from "node:assert/strict";
import "./testing/svelteModules.ts";
import type { PositionQuery } from "@abstractclass/engine/protocol.ts";
import type { EnginePool } from "@abstractclass/engine/pool.ts";
import { WorkerChannel } from "@abstractclass/engine/channel.ts";
import { EngineError } from "@abstractclass/engine/client.ts";
import { BOARD_ID, type KeptBoard, type KeptBranches, type KeptNode } from "./kept.ts";
import { wordFields, wordRules, words } from "./testing/game.ts";
import { STORES, dbDelete, dbGet, dbPut } from "@abstractclass/storage/db.ts";
import { memoryDb } from "@abstractclass/storage/memoryDb.ts";

memoryDb();

const { GameAnalysis } = await import("./analysis.svelte.ts");

/** A pool whose rules trap on each line of `traps` (a trap of the module: a plain error) and refuse each of `refuses`. */
const poolOf = ({ traps = [], refuses = [] }: { traps?: string[]; refuses?: string[] } = {}) => ({
  halt() {}, cancel() {},
  rules: {
    describeGame: async (q: PositionQuery) => {
      const line = q.moves.join(" ");
      if (traps.includes(line)) throw new Error("RuntimeError: unreachable");
      if (refuses.includes(line)) throw new EngineError({ id: "1", error: "illegal move", field: "moves" });
      return wordRules.describeGame(q);
    },
  },
}) as unknown as EnginePool;
type Engine = Parameters<typeof poolOf>[0];

/** The board kept: the main line a b, and the variations a c d and x. Its lines load in this order: a b, a c d, x. */
const BOARD: KeptBoard = { version: 2, main: ["a", "b"], nodes: [["a", -1], ["a b", -1], ["a c", 0], ["a c d", 0], ["x", 0]] };
/** Where the engine fails as the board loads. In the middle of a line: the engine refuses the line a c d, whose nodes
 *  are then added one at a time, and fails at a c. */
const FAILURES: [string, NonNullable<Engine>][] = [
  ["at the first call", { traps: ["a b"] }],
  ["in the middle of a line", { refuses: ["a c d"], traps: ["a c"] }],
  ["at the last leaf", { traps: ["x"] }],
];

/** The board kept in the store, opened by an engine, as the page opens it. */
async function openBoard(engine?: Engine, pool = poolOf(engine), rules = words) {
  const game = new GameAnalysis(rules, pool, [], BOARD_ID);
  await game.start();
  await game.loadBoard((await stored())!);
  return game;
}
const stored = () => dbGet<KeptBoard>(STORES.branches, BOARD_ID);
const keysOf = (nodes: KeptNode[]) => nodes.map(n => n[0]).sort();
const KEPT = keysOf(BOARD.nodes);

for (const [where, engine] of FAILURES) {
  test(`an engine that fails ${where} as the kept board loads: a move adds to the kept tree, and a new load brings all`, async () => {
    await dbPut(STORES.branches, BOARD_ID, BOARD);
    const game = await openBoard(engine);
    assert.notEqual(game.engineError, ""); // the panel's engine line
    game.dropAnalysis(); // another network: the kept lines are still not read
    assert.notEqual(game.engineError, "");
    await game.playLine(["e"]);
    const kept = (await stored())!;
    assert.deepEqual(kept.nodes.slice(0, BOARD.nodes.length), BOARD.nodes); // as it was, then the player's
    assert.deepEqual([keysOf(kept.nodes), kept.main], [[...KEPT, "e"].sort(), BOARD.main]);
    const again = await openBoard();
    assert.equal(again.engineError, "");
    assert.deepEqual([keysOf(again.keptBoard().nodes), again.mainNames], [[...KEPT, "e"].sort(), BOARD.main]);
  });
}

test("the lines after the one that the engine failed at still load", async () => {
  await dbPut(STORES.branches, BOARD_ID, BOARD);
  const game = await openBoard({ traps: ["a b"] });
  assert.ok(game.positionAt(["a", "c", "d"]) && game.positionAt(["x"]));
  assert.equal(game.positionAt(["a", "b"]), undefined);
});

test("after the engine's failure, no other change of the board writes a shorter tree", async () => {
  type Board = Awaited<ReturnType<typeof openBoard>>;
  const changes: [string, (g: Board) => Promise<unknown>][] = [
    ["a deletion", g => g.deleteFrom(["a"])],
    ["a promotion", g => g.promote(["x"])],
    ["Make main line", g => g.setMain(["x"])],
    ["Evaluate quality", g => g.judge(["x"])],
    ["a line of the page's own", g => g.addLine(["x", "y"])],
    ["a promotion off the main line", async g => { for (const m of ["y", "z"]) await g.addLine(["x", m], false); await g.promote(["x", "z"]); }],
  ];
  for (const [change, run] of changes) {
    await dbPut(STORES.branches, BOARD_ID, BOARD);
    const game = await openBoard({ traps: ["a b"] });
    await run(game);
    const kept = (await stored())!;
    assert.deepEqual([kept.nodes.slice(0, BOARD.nodes.length), kept.main], [BOARD.nodes, BOARD.main], change);
  }
  // The board's network is no part of the tree: it changes beside the whole tree
  await dbPut(STORES.branches, BOARD_ID, BOARD);
  await (await openBoard({ traps: ["a b"] })).setBoardNetwork("another");
  assert.deepEqual(await stored(), { ...BOARD, network: "another" });
});

test("after the engine's failure, a move that the player added and deleted leaves the kept tree alone", async () => {
  await dbPut(STORES.branches, BOARD_ID, BOARD);
  const game = await openBoard({ traps: ["a b"] });
  await game.playLine(["e"]);
  await game.deleteFrom(["e"]);
  assert.deepEqual(await stored(), BOARD);
});

test("a second failure in the same visit keeps the store's tree, not the shorter one on the screen", async () => {
  await dbPut(STORES.branches, BOARD_ID, BOARD);
  const game = await openBoard({ traps: ["a b", "x", "e"] }); // two lines of the kept tree, then a move of the player
  assert.deepEqual(game.keptBoard(), BOARD);
  await assert.rejects(game.playLine(["e"]), /unreachable/); // the page reports it, as before
  assert.deepEqual(await stored(), BOARD);
  await game.playLine(["f"]);
  assert.deepEqual((await stored())!.nodes.map(n => n[0]), [...BOARD.nodes.map(n => n[0]), "f"]);
});

test("an engine that fails at one line at each visit: each visit's moves join the kept tree, and a deletion does not", async () => {
  await dbPut(STORES.branches, BOARD_ID, BOARD);
  for (const move of ["e", "f"]) {
    const game = await openBoard({ traps: ["a b"] });
    assert.notEqual(game.engineError, "");
    await game.playLine([move]);
    await game.deleteFrom(["x"]);
  }
  const kept = (await stored())!;
  assert.deepEqual([kept.nodes.map(n => n[0]), kept.main], [[...BOARD.nodes.map(n => n[0]), "e", "f"], BOARD.main]);
});

/** The test game, whose own code cannot read the name "D" that its engine reads, as Enclosure's does not read
 *  "d10-g10". */
const strict: typeof words = { ...words, played: (name, before, after) => {
  if (name === "D") throw new Error(`not a move: ${name}`);
  return words.played(name, before, after);
} };

test("a kept move whose name the site cannot read drops, with the rest of its line: it is no failure of the engine", async () => {
  const damaged: KeptBoard = { ...BOARD, nodes: [...BOARD.nodes, ["a c D", 1], ["a c D g", 0]] };
  await dbPut(STORES.branches, BOARD_ID, damaged);
  const game = await openBoard({}, undefined, strict);
  assert.equal(game.engineError, "");
  await game.playLine(["e"]);
  assert.deepEqual([keysOf((await stored())!.nodes), (await stored())!.main], [[...KEPT, "e"].sort(), BOARD.main]);
  // Beside a failure of the engine, the whole tree is held, with that move
  await dbPut(STORES.branches, BOARD_ID, damaged);
  await (await openBoard({ traps: ["x"] }, undefined, strict)).playLine(["e"]);
  assert.deepEqual(keysOf((await stored())!.nodes), [...keysOf(damaged.nodes), "e"].sort());
});

test("a worker that ends as the kept board loads: each later line fails at once, with no request to it", async () => {
  const lines = Array.from({ length: 100 }, (_, i): KeptNode => [`m${i}`, i]);
  await dbPut(STORES.branches, BOARD_ID, { version: 2, main: ["m0"], nodes: lines } satisfies KeptBoard);
  let posted = 0;
  const worker = { terminate() {}, postMessage(m: { id: number; q: PositionQuery }) {
    // The start and two lines get their replies, and the worker ends at the third line
    const reply = { positions: Array.from({ length: m.q.moves.length + 1 }, (_, k) => wordFields(k)) };
    if (++posted <= 3) queueMicrotask(() => worker.onmessage!({ data: { type: "reply", id: m.id, reply, ms: 0 } } as MessageEvent));
    else queueMicrotask(() => worker.onerror!({ message: "out of memory", preventDefault() {} } as ErrorEvent));
  } } as unknown as Worker;
  const channel = new WorkerChannel<{ id: number; q: PositionQuery }>(worker);
  const pool = { halt() {}, cancel() {}, rules: { describeGame: (q: PositionQuery) => channel.send({ q }).done } } as unknown as EnginePool;
  const game = await openBoard(undefined, pool);
  assert.equal(posted, 4);
  assert.match(game.engineError, /out of memory/);
  assert.deepEqual(game.keptBoard().nodes, lines);
});

test("two tabs with the kept board: a tab whose engine failed writes over the other's moves no more than one that did not", async () => {
  const after = async (engine?: Engine) => {
    await dbPut(STORES.branches, BOARD_ID, BOARD);
    const [tab, other] = [await openBoard(engine), await openBoard()];
    await other.playLine(["e"]);
    await tab.playLine(["f"]);
    const both = (await stored())!;
    await other.playLine(["g"]);
    return [both, (await stored())!].map(b => [keysOf(b.nodes), b.main]);
  };
  const failed = await after({ traps: ["a b"] });
  assert.deepEqual(failed, await after()); // the last write is the board, as the tab that wrote it has it
  assert.deepEqual(failed, [[[...KEPT, "f"].sort(), BOARD.main], [[...KEPT, "e", "g"].sort(), BOARD.main]]);
});

test("a link's board that the engine failed to read is kept whole, and nothing of the board that it replaces", async () => {
  await dbPut(STORES.branches, BOARD_ID, { version: 2, main: ["p"], nodes: [["p", 0], ["p q", 0]] } satisfies KeptBoard);
  const game = new GameAnalysis(words, poolOf({ traps: ["a b", "a c d", "x"] }), [], BOARD_ID);
  await game.start();
  await game.loadBoard(BOARD);
  await dbPut(STORES.branches, BOARD_ID, game.keptBoard()); // as the page keeps a link's board when it opens
  assert.deepEqual(await stored(), BOARD);
  await game.playLine(["e"]);
  assert.deepEqual(keysOf((await stored())!.nodes), [...KEPT, "e"].sort());
});

test("a new board after the engine's failure replaces the kept one whole: the old tree does not come back", async () => {
  await dbPut(STORES.branches, BOARD_ID, BOARD);
  await (await openBoard({ traps: ["a b"] })).playLine(["e"]);
  // New loads the page again, with an empty board that the player agreed to
  const fresh = new GameAnalysis(words, poolOf(), [], BOARD_ID);
  await fresh.start();
  await fresh.loadBoard({ version: 2, main: [], nodes: [] });
  await dbPut(STORES.branches, BOARD_ID, fresh.keptBoard());
  await fresh.playLine(["f"]);
  const kept = (await stored())!;
  assert.deepEqual([keysOf(kept.nodes), kept.main], [["f"], ["f"]]);
});

test("a move of the kept board that the engine refuses drops, with the rest of its line, and no error shows", async () => {
  await dbPut(STORES.branches, BOARD_ID, BOARD);
  const game = await openBoard({ refuses: ["a c d"] });
  assert.equal(game.engineError, "");
  await game.playLine(["e"]);
  assert.deepEqual(keysOf((await stored())!.nodes), ["a", "a b", "a c", "e", "x"]);
});

/** A reviewed game's variations, in the order that they load: a x y, then b. */
const VARIATIONS: KeptBranches = { version: 2, nodes: [["a x", 0], ["a x y", 0], ["b", 1]] };
async function openReview(engine?: Engine) {
  const game = new GameAnalysis(words, poolOf(engine), ["a", "b", "c"], "g");
  await game.start();
  return game;
}
const variations = async () => (await dbGet<KeptBranches>(STORES.branches, "g") as KeptBranches & { version: 2 }).nodes;

for (const [where, engine] of [["at the first call", { traps: ["a x y"] }], ["in the middle of a line", { refuses: ["a x y"], traps: ["a x"] }],
                               ["at the last leaf", { traps: ["b"] }]] as [string, Engine][]) {
  test(`an engine that fails ${where} as a review's variations load: the review opens, and a move adds to them`, async () => {
    await dbPut(STORES.games, "g", {});
    await dbPut(STORES.branches, "g", VARIATIONS);
    const game = await openReview(engine);
    assert.equal(game.rulesReady, true);
    assert.notEqual(game.engineError, "");
    await game.addLine(["a", "z"]);
    assert.deepEqual(await variations(), [["a x", 0], ["a x y", 0], ["b", 1], ["a z", 2]]);
    await game.promote(["a", "z"]);
    await game.judge(["a", "z"]);
    assert.deepEqual(await variations(), [...VARIATIONS.nodes, ["a z", 2, 1]]);
    await game.deleteFrom(["a", "z"]);
    assert.deepEqual(await variations(), VARIATIONS.nodes);
    const again = await openReview();
    assert.equal(again.engineError, "");
    assert.deepEqual(Object.keys(again.branches).sort(), ["a x", "a x y", "b"]);
  });
}

test("a game deleted in another tab stays deleted: the variations held after the engine's failure do not come back", async () => {
  await dbPut(STORES.games, "g", {});
  await dbPut(STORES.branches, "g", VARIATIONS);
  const game = await openReview({ traps: ["b"] });
  await Promise.all([dbDelete(STORES.games, "g"), dbDelete(STORES.branches, "g")]);
  await game.addLine(["a", "z"]);
  await game.deleteFrom(["a", "x"]);
  assert.equal(await dbGet(STORES.branches, "g"), undefined);
});
