// Checks what stays of a kept tree (kept.ts) when the engine fails while its lines load (analysis.svelte.ts, addNodes):
// the Analysis board's tree and a reviewed game's variations. Only the engine's own refusal (an EngineError) drops a
// node. Any other failure says nothing of the line: the panel shows the engine's error, no later change writes a shorter
// tree over the kept one, and a new load brings it back whole, with the moves that the player added meanwhile. So does a
// change that the player makes while the lines still load: the store keeps the lines still to come. The annotated record
// of an open page reads the lines on the screen, so the analysis says whether a kept one is missing there (readFailure),
// also where the browser failed to read the tree.
// Run: npm test.
import { test } from "node:test";
import assert from "node:assert/strict";
import "./testing/svelteModules.ts";
import type { PositionQuery } from "@abstractclass/engine/protocol.ts";
import type { EnginePool } from "@abstractclass/engine/pool.ts";
import { WorkerChannel } from "@abstractclass/engine/channel.ts";
import { EngineError, Stopped } from "@abstractclass/engine/client.ts";
import { EngineFailed } from "@abstractclass/engine/startCheck.ts";
import { BOARD_ID, addBranches, keptNode, type KeptBoard, type KeptBranches, type KeptNode } from "./kept.ts";
import { parentKey } from "./tree.ts";
import { wordFields, wordRules, words, type Words } from "./testing/game.ts";
import type { AnalysisOptions } from "./analysis.svelte.ts";
import { STORES, dbDelete, dbGet, dbPut, tabChange, tabOnly } from "@abstractclass/storage/db.ts";
import { memoryDb } from "@abstractclass/storage/memoryDb.ts";
import { fakePool, rulesPool, settle, turns } from "./testing/pool.ts";

const db = memoryDb();
// The database that db.ts opens, whose reads a test can hold (nextRead)
type Transaction = { oncomplete?: () => void; onabort?: () => void; error: unknown };
let database!: { transaction(names: string[], mode: string): Transaction };
const factory = globalThis.indexedDB as unknown as { open(): { result: typeof database } }, openDb = factory.open;
factory.open = () => { const request = openDb(); database = request.result; return request; };
/** Fails the next `n` reads of the kept variations alone, as a browser's error does. Answers how many are left. */
const failReads = (n: number) => db.fail(n, "readonly", STORES.branches);
/** Holds the next read of the kept variations until `end`, which completes it, or fails it (`ok` false). */
function nextRead() {
  const { transaction } = database;
  let read: Transaction | undefined;
  database.transaction = (names, mode) => {
    const real = transaction(names, mode);
    if (names[0] !== STORES.branches || mode !== "readonly") return real;
    database.transaction = transaction;
    return (read = { ...real, oncomplete: undefined, onabort: undefined });
  };
  return { end(ok = true) { if (ok) read!.oncomplete!(); else read!.onabort!(); } };
}

const { GameAnalysis } = await import("./analysis.svelte.ts");

type Engine = Parameters<typeof rulesPool>[0];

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
async function openBoard(engine?: Engine, pool = rulesPool(engine), rules = words) {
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

test("two tabs with the kept board: each tab's moves stay, also where one tab's engine failed", async () => {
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
  assert.deepEqual(failed, await after());
  assert.deepEqual(failed, [[[...KEPT, "e", "f"].sort(), BOARD.main], [[...KEPT, "e", "f", "g"].sort(), BOARD.main]]);
});

test("a link's board that the engine failed to read is kept whole, and nothing of the board that it replaces", async () => {
  await dbPut(STORES.branches, BOARD_ID, { version: 2, main: ["p"], nodes: [["p", 0], ["p q", 0]] } satisfies KeptBoard);
  const game = new GameAnalysis(words, rulesPool({ traps: ["a b", "a c d", "x"] }), [], BOARD_ID);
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
  const fresh = new GameAnalysis(words, rulesPool(), [], BOARD_ID);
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

/** Opens `board` as a link's, by an engine that refuses the lines `refuses` (and fails at `traps`): what the load
 *  left out, and the game. */
async function left(board: KeptBoard, engine: Engine) {
  const game = new GameAnalysis(words, rulesPool(engine), [], BOARD_ID);
  await game.start();
  return { game, refused: await game.loadBoard(board) };
}

test("the board's load gives the first refused move of each line, once where two lines share it", async () => {
  const nodes: KeptNode[] = [["a", 0], ["a b", 1], ["x", 2], ["x y", 3], ["x y p", 4], ["x y q", 5], ["z", 6]];
  const board: KeptBoard = { version: 2, main: [], nodes };
  const all = await left(board, {});
  assert.deepEqual([all.refused, all.game.mainNames], [[], ["a", "b"]]);
  const { game, refused } = await left(board, { refuses: ["x y", "x y p", "x y q", "z"] });
  assert.deepEqual(refused, ["x y", "z"]);
  assert.deepEqual([game.mainNames, Object.keys(game.branches), game.engineError], [["a", "b"], ["x"], ""]);
});

test("a line that the engine failed at is not left out of the board's load", async () => {
  const { game, refused } = await left(BOARD, { traps: ["a c d"], refuses: ["x"] });
  assert.deepEqual(refused, ["x"]);
  assert.notEqual(game.engineError, "");
});

/** A reviewed game's variations, in the order that they load: a x y, then b. */
const VARIATIONS: KeptBranches = { version: 2, nodes: [["a x", 0], ["a x y", 0], ["b", 1]] };
async function openReview(engine?: Engine) {
  const game = new GameAnalysis(words, rulesPool(engine), ["a", "b", "c"], "g");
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
    // The kept ones as they were. The new move goes before "a x" where that is on the screen
    assert.deepEqual(await variations(), [...VARIATIONS.nodes, ["a z", "a x" in game.branches ? -1 : 2, 1]]);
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

/** Lines that load in this order: a x y, a x z, a k l, whose last move is evaluated. A review of the game a b c keeps
 *  them, and a board whose main line is a. */
const LINES: KeptNode[] = [["a x", 0], ["a x y", 0], ["a x z", 1], ["a k", 1], ["a k l", 0, 1]];
const marks = (nodes: KeptNode[]) => nodes.map(n => n[0] + (n[2] ? "!" : "")).sort(); // "!": evaluated
/** Opens the review or the board, and makes `change` while the rules answer on the second line. `seen`: the store's tree
 *  at once after the change, then at the load's end. */
async function changed(board: boolean, change: (g: InstanceType<typeof GameAnalysis<Words>>) => Promise<unknown>,
                       { nodes = LINES, ...engine }: Engine & { nodes?: KeptNode[] } = {}) {
  const id = board ? BOARD_ID : "g", main = ["a"], kept: KeptNode[] = board ? [["a", 0], ...nodes] : nodes;
  await dbPut(STORES.games, "g", {});
  await dbPut(STORES.branches, id, { version: 2, nodes: kept, ...(board ? { main } : {}) });
  const open = async (e?: Engine) => {
    const game = new GameAnalysis(words, rulesPool(e), board ? [] : ["a", "b", "c"], id);
    const loaded = game.start().then(() => (board ? game.loadBoard({ version: 2, nodes: kept, main }) : undefined));
    return { game, loaded };
  };
  const inStore = async () => (await dbGet<KeptBoard>(STORES.branches, id))!;
  let release = () => {}, second = () => {};
  const held = new Promise<void>(resolve => (release = resolve)), reached = new Promise<void>(resolve => (second = resolve));
  const { game, loaded } = await open({ ...engine, reached: line => { if (line === "a x z") { second(); return held; } } });
  await reached;
  await change(game);
  const seen = [await inStore()];
  release();
  await loaded;
  seen.push(await inStore());
  const screen = marks(board ? game.keptBoard().nodes : Object.entries(game.branches).map(([k, n]) => keptNode(k, n.order, n.judged)));
  return { game, seen, screen, inStore };
}

for (const board of [false, true]) {
  const more = board ? ["a"] : [], where = board ? "a board's" : "a review's";
  test(`a change while ${where} kept lines load: the store holds at once every line that the screen will show`, async () => {
    const all = marks(LINES);
    const play = (g: InstanceType<typeof GameAnalysis<Words>>) => (board ? g.playLine(["a", "n"]) : g.addLine(["a", "n"]));
    const changes: [string, Parameters<typeof changed>[1], string[]][] = [
      ["a deletion", g => g.deleteFrom(["a", "x"]), ["a k", "a k l!"]], // with its line that is still to load
      ["a move", play, [...all, "a n"]],
      ["a move evaluated", g => g.judge(["a", "x", "y"]), [...all.filter(k => k !== "a x y"), "a x y!"]],
      ["a move played and promoted", async g => { await play(g); await g.promote(["a", "n"]); }, [...all, "a n"]],
      ["a move played and deleted", async g => { await play(g); await g.deleteFrom(["a", "n"]); }, all],
      ["a line that is still to load", g => (board ? g.playLine(["a", "k", "l"]) : g.addLine(["a", "k", "l"])), all],
      ["that line, deleted", async g => { await g.addLine(["a", "k", "l"]); await g.deleteFrom(["a", "k"]); },
       ["a x", "a x y", "a x z"]],
    ];
    for (const [change, run, lines] of changes) {
      const { seen, screen } = await changed(board, run), whole = [...more, ...lines].sort();
      assert.deepEqual([...seen.map(k => marks(k.nodes)), screen], [whole, whole, whole], change);
      if (board) assert.deepEqual(seen.map(k => k.main), [["a"], ["a"]], change);
    }
  });
}

test("the order of the variations stays through a change during the load, and a new move comes after them", async () => {
  const { game, seen } = await changed(false, g => g.addLine(["a", "n"]));
  assert.deepEqual(seen[0].nodes.toSorted(), [...LINES, ["a n", 2]].toSorted());
  assert.deepEqual(seen[0].nodes.toSorted(), seen[1].nodes.toSorted());
  assert.equal(game.branches["a n"].order, 2);
  const promoted = await changed(false, async g => { await g.addLine(["a", "n"]); await g.promote(["a", "n"]); });
  assert.deepEqual([promoted.game.branches["a n"].order, promoted.seen[0].nodes.find(n => n[0] === "a n")], [-1, ["a n", -1]]);
});

test("an engine that fails after a change during the load: the change stays in the store, and the rest of the tree", async () => {
  const traps = ["a k l"], all = marks(LINES);
  const deleted = await changed(false, g => g.deleteFrom(["a", "x"]), { traps });
  assert.notEqual(deleted.game.engineError, "");
  await deleted.game.addLine(["a", "n"]);
  assert.deepEqual(marks((await deleted.inStore()).nodes), ["a k", "a k l!", "a n"]);
  const judged = await changed(false, g => g.judge(["a", "x", "y"]), { traps });
  await judged.game.addLine(["a", "n"]);
  assert.deepEqual(marks((await judged.inStore()).nodes), [...all.filter(k => k !== "a x y"), "a x y!", "a n"].sort());
  // The player's own move is no kept line: its deletion reaches the store after the failure too
  const played = await changed(false, g => g.addLine(["a", "n"]), { traps });
  await played.game.deleteFrom(["a", "n"]);
  assert.deepEqual(marks((await played.inStore()).nodes), all);
});

test("a deletion after the engine's failure, while later lines load, stands on the screen and leaves the store", async () => {
  const { screen, seen } = await changed(false, g => g.deleteFrom(["a", "x"]), { nodes: [["a t", 0], ...LINES], traps: ["a t"] });
  assert.deepEqual(screen, ["a k", "a k l!"]);
  assert.deepEqual(seen.map(k => marks(k.nodes)), [marks([["a t", 0], ...LINES]), marks([["a t", 0], ...LINES])]);
});

test("a move played as soon as the review shows is kept beside the kept lines", async () => {
  await dbPut(STORES.games, "g", {});
  await dbPut(STORES.branches, "g", { version: 2, nodes: LINES });
  let release = () => {};
  const held = new Promise<void>(resolve => (release = resolve));
  const pool = rulesPool({ reached: line => (line === "a x y" ? held : undefined) }); // the first line
  const game = new GameAnalysis(words, pool, ["a", "b", "c"], "g"), started = game.start();
  while (!game.rulesReady) await settle();
  await game.addLine(["a", "n"]);
  assert.deepEqual(marks(await variations()), [...marks(LINES), "a n"].sort());
  release();
  await started;
  assert.equal(game.branches["a n"].order, 2); // after the kept ones
  assert.deepEqual(marks(await variations()), [...marks(LINES), "a n"].sort());
});

test("another tab's moves stay through a load, and through a change during it", async () => {
  const other = async () => { await dbPut(STORES.branches, "g", { version: 2, nodes: [...LINES, ["a o", 2]] }); };
  assert.deepEqual(marks((await changed(false, other)).seen[1].nodes), [...marks(LINES), "a o"].sort());
  const { seen } = await changed(false, async g => { await other(); await g.addLine(["a", "n"]); });
  assert.deepEqual(marks(seen[1].nodes), [...marks(LINES), "a n", "a o"].sort());
});

test("a store that is full refuses a change during the load: the tab holds the whole tree, and the store its older one", async () => {
  const { seen } = await changed(false, async g => {
    db.full(true);
    await g.deleteFrom(["a", "x"]);
    db.full(false);
  });
  for (const kept of seen) assert.deepEqual(marks(kept.nodes), ["a k", "a k l!"]); // as this tab reads it
  assert.equal(tabOnly(STORES.branches, "g"), null); // the store has an older value, which it kept
});

test("variations kept as lines, version 1, load in their order", async () => {
  await dbPut(STORES.games, "g", {});
  await dbPut(STORES.branches, "g", { version: 1, lines: [["a", "x", "y"], ["a", "z"], ["a", "x", "w"]] } satisfies KeptBranches);
  const { branches } = await openReview();
  const order = (keys: string[]) => keys.toSorted((a, b) => branches[a].order - branches[b].order);
  assert.deepEqual([order(["a z", "a x"]), order(["a x w", "a x y"])], [["a x", "a z"], ["a x y", "a x w"]]);
});

test("a read of the kept variations that comes long after the rules: the game shows with them, and a move takes none away", async () => {
  await dbPut(STORES.games, "g", {});
  await dbPut(STORES.branches, "g", { version: 2, nodes: LINES });
  const read = nextRead(), game = new GameAnalysis(words, rulesPool(), ["a", "b", "c"], "g"), started = game.start();
  await turns();
  assert.deepEqual([game.rulesReady, game.error], [false, ""]); // no tree that a move could be kept from without them
  read.end();
  await started;
  await game.addLine(["a", "n"]);
  assert.deepEqual(marks(await variations()), [...marks(LINES), "a n"].sort());
});

test("a read of the kept variations that fails once: a second read gives them, and the game shows with them", async () => {
  await dbPut(STORES.games, "g", {});
  await dbPut(STORES.branches, "g", { version: 2, nodes: LINES });
  const read = nextRead(), game = new GameAnalysis(words, rulesPool(), ["a", "b", "c"], "g"), started = game.start();
  await turns();
  read.end(false);
  await started;
  assert.deepEqual([game.rulesReady, game.error, game.positions.length], [true, "", 4]);
  assert.deepEqual(Object.keys(game.branches).sort(), LINES.map(n => n[0]).sort());
});

/** The review of the game g, whose kept variations are LINES, opened while the browser fails to read them. */
async function openUnread() {
  await dbPut(STORES.games, "g", {});
  await dbPut(STORES.branches, "g", { version: 2, nodes: LINES });
  failReads(2); // the read and its second try
  return openReview();
}

test("variations that the browser does not read: the game shows without them, and a change takes none away", async () => {
  const game = await openUnread();
  assert.deepEqual([game.rulesReady, game.error, game.positions.length, game.branches], [true, "", 4, {}]);
  await game.addLine(["a", "n"]);
  assert.deepEqual(marks(await variations()), [...marks(LINES), "a n"].sort());
  await game.addLine(["a", "m"]);
  await game.deleteFrom(["a", "n"]); // the player's own move goes, and the kept lines stay
  assert.deepEqual(marks(await variations()), [...marks(LINES), "a m"].sort());
  assert.deepEqual(Object.keys((await openReview()).branches).sort(), [...LINES.map(n => n[0]), "a m"].sort());
});

test("variations that the browser still does not read at a change: it writes nothing, and the next change writes both", async () => {
  const game = await openUnread(), left = failReads(2);
  await game.addLine(["a", "n"]);
  assert.equal(left(), 0);
  assert.deepEqual(await variations(), LINES); // as they were
  await Promise.all([game.addLine(["a", "m"]), game.addLine(["a", "o"])]);
  assert.deepEqual(marks(await variations()), [...marks(LINES), "a m", "a n", "a o"].sort());
});

/** Whether the page holds the room of its line for changes that the browser does not keep, and whether the line shows. */
const line = (game: { openedUnread: boolean; changesUnkept: boolean }) => [game.openedUnread, game.changesUnkept];

test("the line of the changes that the browser does not keep: from the first one until a later one writes them all", async () => {
  const game = await openUnread(), left = failReads(4);
  assert.deepEqual(line(game), [true, false]); // nothing is lost yet
  await game.addLine(["a", "n"]);
  assert.deepEqual(line(game), [true, true]);
  await game.addLine(["a", "m"]);
  assert.deepEqual([left(), line(game)], [0, [true, true]]);
  await game.addLine(["a", "o"]);
  assert.deepEqual(line(game), [true, false]);
  assert.deepEqual(marks(await variations()), [...marks(LINES), "a m", "a n", "a o"].sort());
  assert.deepEqual(line(await openReview()), [false, false]);
});

/** The review of the game g, whose kept variations LINES the browser read, and the store's own, without the tab's
 *  memory. */
async function openRead() {
  await dbPut(STORES.games, "g", {});
  await dbPut(STORES.branches, "g", { version: 2, nodes: LINES });
  return openReview();
}
const inStore = () => marks((db.rows(STORES.branches).get("g") as { nodes: KeptNode[] }).nodes);

test("a full store that refuses a new variation of a kept game: the page's note, until the store keeps a write with them all", async () => {
  const game = await openRead();
  await game.addLine(["a", "n"]);
  assert.equal(game.whyNotKept, null);
  db.full(true);
  await game.addLine(["a", "m"]);
  assert.deepEqual([game.whyNotKept, line(game), inStore()], ["full", [false, false], [...marks(LINES), "a n"].sort()]);
  await game.deleteFrom(["a", "n"]);
  assert.equal(game.whyNotKept, "full");
  db.full(false);
  await game.addLine(["a", "o"]);
  assert.deepEqual([game.whyNotKept, inStore()], [null, [...marks(LINES), "a m", "a o"].sort()]);
});

/** The variations on the screen, each position's in their order, with "!" after a move to evaluate. */
const screen = (game: InstanceType<typeof GameAnalysis<Words>>) => Object.entries(game.branches)
  .sort(([, a], [, b]) => a.order - b.order).map(([key, n]) => key + (n.judged ? "!" : ""))
  .sort((a, b) => parentKey(a).localeCompare(parentKey(b)));
/** Each kind of change that a player makes to a game's variations. */
const KINDS: [string, (game: InstanceType<typeof GameAnalysis<Words>>) => Promise<unknown>][] = [
  ["a new move", game => game.addLine(["a", "n"])],
  ["a deletion", game => game.deleteFrom(["a", "x", "z"])],
  ["a promotion", game => game.promote(["a", "k"])],
  ["a move to evaluate", game => game.judge(["a", "x"])],
];
for (const [i, [kind, change]] of KINDS.entries()) {
  const [next, takeAlong] = KINDS[(i + 1) % KINDS.length];
  test(`a full store that refuses ${kind}: a fault of a later write is then the reason, and ${next} takes both along`, async () => {
    const game = await openRead();
    db.full(true);
    await change(game);
    assert.deepEqual([game.whyNotKept, inStore()], ["full", marks(LINES)]);
    db.full(false);
    const left = db.fail(1, "readwrite", STORES.branches);
    await game.addLine(["a", "p"]);
    assert.deepEqual([left(), game.whyNotKept], [0, "fault"]); // both still in the tab's memory alone
    await takeAlong(game);
    assert.deepEqual([game.whyNotKept, tabOnly(STORES.branches, "g"), tabChange(STORES.branches, "g")], [null, null, null]);
    assert.deepEqual(screen(await openReview()), screen(game));
  });
}

test("a refused change of a game that opens again in the tab: the note is there from the opening, until a write takes it along", async () => {
  const game = await openRead();
  db.full(true);
  await game.addLine(["a", "n"]);
  const again = await openReview(); // the tab's memory gives the move
  assert.deepEqual([again.whyNotKept, "a n" in again.branches], ["full", true]);
  db.full(false);
  await again.addLine(["a", "m"]);
  assert.deepEqual([again.whyNotKept, inStore()], [null, [...marks(LINES), "a m", "a n"].sort()]);
  assert.equal((await openReview()).whyNotKept, null);
});

test("a refused change that an import of the game takes along: no note when the game opens again", async () => {
  const game = await openRead();
  db.full(true);
  await game.addLine(["a", "n"]);
  db.full(false);
  await addBranches("g", { version: 2, nodes: [["a m", 0]] });
  assert.deepEqual([(await openReview()).whyNotKept, inStore()], [null, [...marks(LINES), "a m", "a n"].sort()]);
});

test("a refused change of a game that another tab then deletes and brings again: no note when it opens, since the change went with it", async () => {
  for (const why of ["full", "fault"]) {
    const game = await openRead();
    if (why === "full") db.full(true); else db.fail(1, "readwrite", STORES.branches);
    await game.addLine(["a", "n"]);
    db.full(false);
    assert.equal((await openReview()).whyNotKept, why);
    db.rows(STORES.branches).delete("g"); // in the store alone: this tab's memory still has its row
    const again = await openReview();
    assert.deepEqual([again.whyNotKept, again.branches], [null, {}]);
    await again.addLine(["a", "m"]);
    assert.deepEqual([again.whyNotKept, inStore()], [null, ["a m"]]);
  }
});

test("a write that fails for another reason than space: the reason, also when the game opens again, until a write takes the change along", async () => {
  const game = await openRead(), left = db.fail(1, "readwrite", STORES.branches);
  await game.addLine(["a", "n"]);
  assert.deepEqual([left(), game.whyNotKept, inStore()], [0, "fault", marks(LINES)]);
  const again = await openReview();
  assert.equal(again.whyNotKept, "fault");
  await again.addLine(["a", "m"]);
  assert.deepEqual([again.whyNotKept, inStore()], [null, [...marks(LINES), "a m", "a n"].sort()]);
});

test("a full store that refuses the write after a read that worked: the full store is the reason, until the browser keeps a write", async () => {
  const game = await openUnread(), left = failReads(2);
  await game.addLine(["a", "n"]);
  assert.deepEqual([line(game), game.whyNotKept], [[true, true], null]);
  db.full(true);
  await game.addLine(["a", "m"]);
  db.full(false);
  assert.deepEqual([left(), line(game), game.whyNotKept, inStore()], [0, [true, false], "full", marks(LINES)]);
  await game.addLine(["a", "o"]);
  assert.deepEqual([line(game), game.whyNotKept, inStore()], [[true, false], null, [...marks(LINES), "a m", "a n", "a o"].sort()]);
});

test("a game deleted in another tab while the reads still fail: the deletion is the reason, and no line, since the browser keeps no earlier variations", async () => {
  const game = await openUnread(), left = failReads(4);
  await game.addLine(["a", "n"]);
  assert.deepEqual(line(game), [true, true]);
  await dbDelete(STORES.games, "g");
  await dbDelete(STORES.branches, "g");
  await game.addLine(["a", "m"]);
  assert.deepEqual([left(), line(game), game.whyNotKept], [0, [true, false], "deleted"]);
});

test("a game deleted in another tab, and reads that work: the next change says so, and the browser keeps none of it", async () => {
  const game = await openRead();
  await dbDelete(STORES.games, "g");
  await dbDelete(STORES.branches, "g");
  assert.equal(game.whyNotKept, null); // nothing of the player's is lost yet
  await game.addLine(["a", "m"]);
  assert.deepEqual([game.whyNotKept, db.rows(STORES.branches).has("g"), tabOnly(STORES.branches, "g")], ["deleted", false, null]);
  await dbPut(STORES.games, "g", {}); // the game imported again: the browser keeps the next change, and the lost one
  await game.addLine(["a", "o"]);
  assert.deepEqual([game.whyNotKept, inStore()], [null, ["a m", "a o"]]);
});

test("a first change that reads the kept variations again: the line never shows", async () => {
  const game = await openUnread();
  await game.addLine(["a", "n"]);
  assert.deepEqual(line(game), [true, false]);
});

test("a board with no question to ask (Openings): the page's own lines show no line, and the player's move does", async () => {
  await dbPut(STORES.branches, BOARD_ID, BOARD);
  const game = await boardUnread(), left = failReads(6);
  await game.playLine(["e", "f"], false);
  await game.setMain(["e", "f"], false);
  assert.deepEqual([left(), line(game)], [2, [true, false]]);
  await game.playLine(["g"]);
  assert.deepEqual([left(), line(game)], [0, [true, true]]);
  await game.playLine(["h"], false); // the page's change writes the player's too
  assert.deepEqual(line(game), [true, false]);
  assert.deepEqual(keysOf((await stored())!.nodes), [...KEPT, "e", "e f", "g", "h"].sort());
});

test("a full store on Openings: the page's own lines bring no note, and the player's move does", async () => {
  await dbPut(STORES.branches, BOARD_ID, BOARD);
  const game = new GameAnalysis(words, rulesPool(), [], BOARD_ID);
  await game.start();
  db.full(true);
  await game.playLine(["e", "f"], false);
  assert.equal(game.whyNotKept, null);
  await game.playLine(["g"]);
  assert.equal(game.whyNotKept, "full");
  db.full(false);
  await game.playLine(["h"], false); // the page's change writes the player's too
  assert.equal(game.whyNotKept, null);
});

test("the Analysis board: a store that refuses a move gives the reason, and the next move that it keeps takes both", async () => {
  for (const why of ["full", "fault"]) {
    await dbPut(STORES.branches, BOARD_ID, BOARD);
    const game = await openBoard();
    if (why === "full") db.full(true); else db.fail(1, "readwrite", STORES.branches);
    await game.playLine(["g"]);
    assert.equal(game.whyNotKept, why);
    db.full(false);
    await game.playLine(["h"]);
    assert.deepEqual([game.whyNotKept, keysOf((await stored())!.nodes)], [null, [...KEPT, "g", "h"].sort()]);
  }
});

test("the board that replaces the kept one by the player's word, refused by a full store: the reason, until a move is kept", async () => {
  // The browser did not read the kept board, or another tab replaced it meanwhile (by one that no page here read)
  for (const [unread, komi] of [[true, 2], [false, 3]] as const) {
    const other = { ...BOARD, komi };
    await dbPut(STORES.branches, BOARD_ID, other);
    const yes = question(true), game = new GameAnalysis(words, rulesPool(), [], BOARD_ID, null, { ...yes, unread });
    await game.start();
    db.full(true);
    await game.playLine(["e"]);
    assert.deepEqual([yes.said, game.whyNotKept, db.rows(STORES.branches).get(BOARD_ID)], [["ask"], "full", other]);
    db.full(false);
    await game.playLine(["e", "f"]);
    assert.deepEqual([yes.said, game.whyNotKept, (await stored())!.main, tabChange(STORES.branches, BOARD_ID)],
                     [["ask"], null, ["e", "f"], null]);
  }
});

test("two moves at once on such a board, and one more while it is written: each ends, with the reason of the last write", async () => {
  for (const unread of [true, false]) for (const why of ["full", "fault"]) {
    const other = { ...BOARD, komi: unread ? 4 : 5 };
    await dbPut(STORES.branches, BOARD_ID, other);
    const yes = question(true), game = new GameAnalysis(words, rulesPool(), [], BOARD_ID, null, { ...yes, unread });
    await game.start();
    const write = game["writeWhole"].bind(game);
    let third: Promise<unknown> | undefined;
    game["writeWhole"] = () => {
      if (why === "full") db.full(true); else db.fail(2, "readwrite", STORES.branches);
      const written = write();
      third = game.playLine(["x"]);
      return written;
    };
    await Promise.all([game.playLine(["e"]), game.playLine(["f"])]);
    await third;
    assert.deepEqual([yes.said, game.whyNotKept, db.rows(STORES.branches).get(BOARD_ID)], [["ask"], why, other]);
    db.full(false);
    await game.playLine(["g"]);
    assert.deepEqual([game.whyNotKept, keysOf((await stored())!.nodes)], [null, ["e", "f", "g", "x"]]);
  }
});

test("a board brought in place of one with a refused change: that change is gone with its board, and so is its reason", async () => {
  await dbPut(STORES.branches, BOARD_ID, BOARD);
  const game = await openBoard();
  db.full(true);
  await game.playLine(["g"]);
  for (const kept of [false, true]) {
    db.full(!kept);
    const brought = new GameAnalysis(words, rulesPool(), [], BOARD_ID);
    await brought.start();
    assert.deepEqual([await brought.keepWhole(true), brought.whyNotKept], [kept, null]);
  }
});

test("a board brought that the browser does not keep: the reason at once where no link has the board, also when it opens again", async () => {
  await dbPut(STORES.branches, BOARD_ID, BOARD);
  const open = async () => {
    const game = new GameAnalysis(words, rulesPool(), [], BOARD_ID);
    await game.start();
    return game;
  };
  for (const linked of [false, true]) {
    const brought = await open(), why = linked ? null : "full";
    await brought.loadBoard({ version: 2, main: ["e"], nodes: [["e", 0]] });
    db.full(true);
    assert.deepEqual([await brought.keepWhole(linked), brought.whyNotKept], [false, why]);
    db.full(false);
    assert.equal((await open()).whyNotKept, why);
    await brought.playLine(["e", "f"]); // takes the board along
    assert.deepEqual([brought.whyNotKept, keysOf((db.rows(STORES.branches).get(BOARD_ID) as KeptBoard).nodes)], [null, ["e", "e f"]]);
    assert.equal((await open()).whyNotKept, null);
  }
});

test("a full store on Openings, and the page again in the tab: a note for the player's move, and none for the page's own lines", async () => {
  await dbPut(STORES.branches, BOARD_ID, BOARD);
  const open = async () => {
    const game = new GameAnalysis(words, rulesPool(), [], BOARD_ID);
    await game.start();
    return game;
  };
  const game = await open();
  db.full(true);
  await game.playLine(["e", "f"], false);
  assert.equal((await open()).whyNotKept, null);
  await game.playLine(["g"]);
  db.full(false);
  assert.equal((await open()).whyNotKept, "full");
});

test("a write that fails at a change does not count as a deleted game: the next change keeps both", async () => {
  await dbPut(STORES.games, "g", {});
  await dbPut(STORES.branches, "g", { version: 2, nodes: LINES });
  const game = await openReview();
  const left = db.fail(1, "readwrite", STORES.branches); // the transaction that reads the game too
  await game.addLine(["a", "n"]);
  assert.equal(left(), 0);
  await game.addLine(["a", "m"]);
  assert.deepEqual(marks((db.rows(STORES.branches).get("g") as { nodes: KeptNode[] }).nodes), [...marks(LINES), "a m", "a n"].sort());
});

/** A new board that opens in place of a kept board that the browser did not read. */
async function boardUnread(options: Pick<AnalysisOptions, "replace"> = {}) {
  const game = new GameAnalysis(words, rulesPool(), [], BOARD_ID, null, { ...options, unread: true });
  await game.start();
  return game;
}

test("a kept board that the browser did not read: a move on the new board in its place joins it", async () => {
  await dbPut(STORES.branches, BOARD_ID, { ...BOARD, network: "own" });
  const game = await boardUnread();
  await game.playLine(["e"]);
  const kept = (await stored())!;
  assert.deepEqual([keysOf(kept.nodes), kept.main, kept.network], [[...KEPT, "e"].sort(), BOARD.main, "own"]);
});

/** The question of whether the board on the screen replaces the kept one, answered `yes`: `said` lists its calls. */
const question = (yes: boolean) => {
  const said: string[] = [];
  return { said, replace: { ask: async () => { said.push("ask"); return yes; }, reopen: () => void said.push("reopen") } };
};

test("a kept board of another komi that the browser did not read: the new board replaces it by the player's word alone", async () => {
  const other = { ...BOARD, komi: 2 };
  await dbPut(STORES.branches, BOARD_ID, other);
  const no = question(false), kept = await boardUnread(no);
  await kept.playLine(["e"]);
  assert.deepEqual([no.said, await stored()], [["ask", "reopen"], other]);
  const yes = question(true), game = await boardUnread(yes);
  await game.playLine(["e"]);
  await game.playLine(["e", "f"]);
  assert.deepEqual([yes.said, await stored()], [["ask"], { version: 2, main: ["e", "f"], nodes: [["e", -1], ["e f", -1]] }]);
});

test("a kept board whose read fails again at a change: the player says which board stays", async () => {
  await dbPut(STORES.branches, BOARD_ID, BOARD);
  const no = question(false), game = await boardUnread(no), left = failReads(2);
  await game.playLine(["e"]);
  assert.deepEqual([left(), no.said, await stored()], [0, ["ask", "reopen"], BOARD]);
  await game.playLine(["e", "f"]); // the browser reads it again: the two join, with no question
  assert.deepEqual([no.said.length, keysOf((await stored())!.nodes)], [2, [...KEPT, "e", "e f"].sort()]);
});

test("a kept board with no moves that the browser did not read: the new board's main line stays its main line", async () => {
  await dbPut(STORES.branches, BOARD_ID, { version: 2, main: [], nodes: [], komi: 2, network: "own" });
  const none = question(false), game = await boardUnread(none);
  await game.playLine(["e"]);
  assert.deepEqual([none.said, (await stored())!.main, (await stored())!.network], [[], ["e"], "own"]);
});

test("a kept variation that the browser did not read: the player's own move there, deleted, takes no unseen line away", async () => {
  const game = await openUnread();
  failReads(2);
  await game.addLine([...LINES[0][0].split(" ")]);
  await game.deleteFrom(LINES[0][0].split(" "));
  assert.deepEqual(marks(await variations()), marks(LINES));
});

test("no board kept, and a read that failed: the new board is kept as it is", async () => {
  await dbDelete(STORES.branches, BOARD_ID);
  const game = await boardUnread();
  await game.playLine(["e"]);
  assert.deepEqual([keysOf((await stored())!.nodes), (await stored())!.main], [["e"], ["e"]]);
});

test("a line that the rules refuse stays in the store through a change during the load, and drops at the next one", async () => {
  const { game, seen, screen, inStore } = await changed(false, g => g.addLine(["a", "n"]), { refuses: ["a k l"] });
  assert.deepEqual(marks(seen[0].nodes), [...marks(LINES), "a n"].sort());
  assert.deepEqual(screen, ["a k", "a n", "a x", "a x y", "a x z"]);
  await game.addLine(["a", "m"]);
  assert.deepEqual(marks((await inStore()).nodes), ["a k", "a m", "a n", "a x", "a x y", "a x z"]);
});

/** What a record of the open game would lack: null where the tree has every kept line, else the engine's own error, or
 *  "unread" where the browser did not give the lines, which is no failure of the engine. */
const missing = (game: { readFailure: Error | null }) => {
  const e = game.readFailure;
  if (!(e instanceof EngineFailed)) return e && "unread";
  assert.equal(e.fault, "error");
  return (e.cause as Error).message;
};
const TRAP = "RuntimeError: unreachable";

for (const [where, engine] of [["at the first line", { traps: ["a x y"] }], ["in the middle of a line", { refuses: ["a x y"], traps: ["a x"] }],
                               ["at the last line", { traps: ["b"] }]] as [string, Engine][]) {
  test(`an engine that fails ${where} of a review's variations: a kept line is missing, and none after a new load`, async () => {
    await dbPut(STORES.branches, "g", VARIATIONS);
    assert.equal(missing(await openReview(engine)), TRAP);
    assert.equal(missing(await openReview()), null);
  });
}
for (const [where, engine] of FAILURES) {
  test(`an engine that fails ${where} as the kept board loads: a kept line is missing, and none after a new load`, async () => {
    await dbPut(STORES.branches, BOARD_ID, BOARD);
    assert.equal(missing(await openBoard(engine)), TRAP);
    assert.equal(missing(await openBoard()), null);
  });
}

test("a search that fails with every kept line there: the panel shows the failure, and no line is missing", async () => {
  await dbPut(STORES.branches, "g", VARIATIONS);
  const { pool, searches } = fakePool(), game = new GameAnalysis(words, pool, ["a", "b", "c"], "g");
  await game.start();
  game.engineReady = true;
  const judged = game.judge(["b"]);
  while (searches.length < 2) await new Promise(resolve => setTimeout(resolve, 5)); // the start's and b's
  for (const s of searches) s.fail(new Error("the engine failed"));
  await judged;
  await turns();
  assert.equal(game.engineError, "the engine failed");
  assert.equal(missing(game), null);
  assert.deepEqual(Object.keys(game.branches).sort(), ["a x", "a x y", "b"]);
});

test("a kept line that the rules refuse is not missing, beside a failure too", async () => {
  await dbPut(STORES.branches, "g", VARIATIONS);
  const refused = await openReview({ refuses: ["a x y", "a x"] });
  assert.deepEqual([Object.keys(refused.branches), missing(refused)], [["b"], null]);
  const both = await openReview({ refuses: ["a x y", "a x"], traps: ["b"] });
  assert.equal(missing(both), TRAP);
  await both.addLine(["b"]).catch(() => {});
  assert.equal(missing(both), TRAP); // the engine fails there again
});

test("a missing line that the player plays is there again; played and deleted, it is missing, as a new load brings it", async () => {
  await dbPut(STORES.branches, "g", { version: 2, nodes: [["a x", 0], ["b", 1]] });
  await dbPut(STORES.games, "g", {});
  const traps = ["b"], game = await openReview({ traps });
  assert.equal(missing(game), TRAP);
  traps.length = 0; // the module works again
  await game.addLine(["b"]);
  assert.notEqual(game.error, ""); // which the panel still shows
  assert.equal(missing(game), null);
  await game.deleteFrom(["b"]);
  assert.equal(missing(game), TRAP);
  assert.deepEqual(marks(await variations()), ["a x", "b"]);
});

test("a kept line that the player deletes is not missing: during the load, and after the engine's failure at another", async () => {
  const { game } = await changed(false, g => g.deleteFrom(["a", "x"]), { traps: ["a x z"] });
  assert.equal(missing(game), null);
  await dbPut(STORES.branches, "g", VARIATIONS);
  const after = await openReview({ traps: ["b"] });
  await after.deleteFrom(["a", "x"]);
  await after.addLine(["b"]).catch(() => {});
  assert.equal(missing(after), TRAP); // b alone
});

test("an engine that fails at the game itself gives its failure, and a game that the rules refuse gives none", async () => {
  await dbDelete(STORES.branches, "g");
  assert.equal(missing(await openReview({ traps: ["a b c"] })), TRAP);
  assert.equal(missing(await openReview({ refuses: ["a b c"] })), null);
});

test("variations that the browser did not read are missing, also once a change has read them, until a new load", async () => {
  const game = await openUnread();
  assert.equal(missing(game), "unread");
  failReads(2);
  await game.addLine(["a", "n"]);
  assert.equal(missing(game), "unread"); // still not read
  await game.addLine(["a", "m"]);
  assert.equal(missing(game), "unread"); // read, and not on the screen
  for (const [key] of LINES) await game.addLine(key.split(" "));
  assert.equal(missing(game), null); // the player played each one
  const again = await openReview();
  assert.deepEqual([missing(again), Object.keys(again.branches).length], [null, LINES.length + 2]);
});

test("a game with no variations that the browser did not read: none is missing once a change has read that", async () => {
  await dbDelete(STORES.branches, "g");
  failReads(2);
  const game = await openReview();
  assert.equal(missing(game), "unread");
  await game.addLine(["a", "n"]);
  assert.equal(missing(game), null);
});

test("a kept board that the browser did not read is missing on the new board, until the new board replaces it", async () => {
  await dbPut(STORES.branches, BOARD_ID, BOARD);
  const joined = await boardUnread();
  assert.equal(missing(joined), "unread");
  await joined.playLine(["e"]);
  assert.equal(missing(joined), "unread"); // the kept board's lines are not on the screen
  await dbPut(STORES.branches, BOARD_ID, { ...BOARD, komi: 2 });
  const replaced = await boardUnread(question(true));
  await replaced.playLine(["e"]);
  assert.equal(missing(replaced), null);
});

// The pages send the engine's first failure as a game or a board opens in one error report (Hedge School's design 17):
// at the start, or at a kept line. A trap of the module comes as a plain error, and a pool that the page ended rejects
// with Stopped.
const startOf = async (pool: EnginePool) => {
  const game = new GameAnalysis(words, pool, [], BOARD_ID);
  await game.start();
  return game;
};
test("a start that the engine fails keeps the engine's own error, also after a kept line fails", async () => {
  const trap = new Error(TRAP);
  const rules = { describeGame: ({ moves }: { moves: string[] }) => Promise.reject(moves.length ? new Error("later") : trap) };
  const game = await startOf({ ...rulesPool(), rules } as unknown as EnginePool);
  await game.loadBoard(BOARD);
  assert.deepEqual([game.rulesReady, game.refused, game.openFailure instanceof EngineFailed], [false, false, true]);
  assert.equal(game.openFailure!.cause, trap);
});
test("a start that the rules take or refuse, or whose pool the page ended, is no failure of the engine", async () => {
  assert.equal((await startOf(rulesPool())).openFailure, null);
  const refused = await startOf(rulesPool({ refuses: [""] }));
  assert.deepEqual([refused.refused, refused.openFailure], [true, null]);
  const ended = await startOf({ ...rulesPool(), rules: { describeGame: () => Promise.reject(new Stopped()) } } as unknown as EnginePool);
  assert.deepEqual([ended.rulesReady, ended.openFailure], [false, null]);
});

/** A pool whose rules take the start, their first question, and fail at each kept line after it, with an error of
 *  `error` for each, in `thrown`. */
function failingLines(error: () => Error) {
  const thrown: Error[] = [];
  let started = false;
  const pool = rulesPool({ reached: () => {
    if (!started) { started = true; return; }
    thrown.push(error());
    throw thrown.at(-1)!;
  } });
  return { pool, thrown };
}
test("kept lines that the engine fails to read as a board or a review opens are one failure, the first", async () => {
  await dbPut(STORES.branches, BOARD_ID, BOARD);
  await dbPut(STORES.branches, "g", VARIATIONS);
  const trap = () => new Error(TRAP), board = failingLines(trap), review = failingLines(trap);
  const opened = await openBoard(undefined, board.pool);
  const g = new GameAnalysis(words, review.pool, ["a", "b", "c"], "g");
  await g.start();
  for (const [game, { thrown }] of [[opened, board], [g, review]] as const) {
    assert.ok(thrown.length > 1);
    assert.equal(game.rulesReady, true);
    assert.equal(game.openFailure?.cause, thrown[0]);
    assert.equal(game.engineError, TRAP); // the panel's line
  }
});
test("kept lines that the rules take or refuse, or whose pool the page ended, are no failure of the engine", async () => {
  await dbPut(STORES.branches, BOARD_ID, BOARD);
  assert.equal((await openBoard()).openFailure, null);
  assert.equal((await openBoard({ refuses: ["a c d"] })).openFailure, null);
  assert.equal((await openBoard(undefined, failingLines(() => new Stopped()).pool)).openFailure, null);
});
test("a line that the engine fails to read after the board opened leaves the opening's failure as it was", async () => {
  await dbPut(STORES.branches, BOARD_ID, BOARD);
  const game = await openBoard({ traps: ["e"] });
  await assert.rejects(game.playLine(["e"]));
  assert.equal(game.openFailure, null);
});
