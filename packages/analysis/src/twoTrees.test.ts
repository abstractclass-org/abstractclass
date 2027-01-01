// Checks one kept tree in two tabs (analysis.svelte.ts, keepBranches, and kept.ts, treeAfter): a reviewed game's
// variations, and the Analysis board. Each write carries what its tab changed, and makes that change to the tree that the
// store has then. So what one tab added stays through the other tab's change, and what one tab deleted does not come
// back. Each tab has its own modules, and so its own memory, and both have one store. Run: npm test.
import { beforeEach, test } from "node:test";
import assert from "node:assert/strict";
import "./testing/svelteModules.ts";
import { inTab } from "./testing/tabs.ts";
import { memoryDb } from "@abstractclass/storage/memoryDb.ts";
import { STORES } from "@abstractclass/storage/db.ts";
import type { AnalysisOptions } from "./analysis.svelte.ts";
import { BOARD_ID, type KeptBoard, type KeptNode } from "./kept.ts";
import { isWithin, lastMove, parentKey, prefixKeys } from "./tree.ts";
import { words } from "./testing/game.ts";
import { rulesPool, turns } from "./testing/pool.ts";

const db = memoryDb(step => void setImmediate(step)); // the browser's one store. A timer would slow the random changes
type Engine = Parameters<typeof rulesPool>[0];
const MOVES = ["a", "b", "c"], ID = "g";

async function openTab(name: string) {
  const { GameAnalysis } = await inTab(name, () => import("./analysis.svelte.ts"));
  const { dbDelete, dbGet } = await inTab(name, () => import("@abstractclass/storage/db.ts"));
  const { readKept } = await inTab(name, () => import("./kept.ts"));
  return {
    /** The review of the game a b c, as its page opens it. */
    async review(engine?: Engine) {
      const g = new GameAnalysis(words, rulesPool(engine), MOVES, ID);
      await g.start();
      return g;
    },
    /** The Analysis board, as its page opens it: the kept one, or a new one of the komi in `options`. */
    async board(options: AnalysisOptions = {}, engine?: Engine) {
      const { kept, unread } = await readKept<KeptBoard>(BOARD_ID);
      const g = new GameAnalysis(words, rulesPool(engine), [], BOARD_ID, null, { ...options, unread });
      await g.start();
      if (kept && !unread) await g.loadBoard(kept);
      return g;
    },
    /** A new board, as the page opens one in the place of a kept board that cannot open (kept.ts, keptBoardNotice).
     *  `loading`: what happens while the engine loads, after the page's read of the kept board. */
    async newBoard(options: AnalysisOptions = {}, loading = () => {}) {
      await readKept<KeptBoard>(BOARD_ID);
      loading();
      const g = new GameAnalysis(words, rulesPool(), [], BOARD_ID, null, options);
      await g.start();
      return g;
    },
    /** Forgets what the tab's memory holds. */
    async clear() { for (const id of [ID, BOARD_ID]) await dbDelete(STORES.branches, id); },
    seen: (id: string) => dbGet<KeptBoard>(STORES.branches, id),
    deleteGame: () => Promise.all([dbDelete(STORES.games, ID), dbDelete(STORES.branches, ID)]),
  };
}
const A = await openTab("a"), B = await openTab("b");
assert.notEqual(A.review, B.review);

const branches = db.rows(STORES.branches), games = db.rows(STORES.games);
const lines = () => (branches.get(ID) as KeptBoard | undefined)?.nodes;
const board = () => branches.get(BOARD_ID) as KeptBoard;
/** The keys of `nodes`, "!" after a move evaluated. */
const keysOf = (nodes: KeptNode[] | undefined) => nodes?.map(n => n[0] + (n[2] ? "!" : "")).sort();
/** The moves after the position `parent`, in the order that a new load shows them. */
const after = (nodes: KeptNode[], parent: string) =>
  nodes.filter(n => parentKey(n[0]) === parent).sort((a, b) => a[1] - b[1]).map(n => lastMove(n[0]));
const XY: KeptNode[] = [["a x", 0], ["a y", 1]];
const BOARD: KeptBoard = { version: 2, main: ["a", "b"], nodes: [["a", -1], ["a b", -1], ["a c", 0], ["x", 0]] };

beforeEach(async () => {
  for (const tab of [A, B]) await tab.clear();
  games.set(ID, {});
  branches.set(ID, { version: 2, nodes: XY });
  branches.set(BOARD_ID, BOARD);
});

// The three faults of abscls-f1r3g

test("two tabs add variations to one review: the store has both", async () => {
  const a = await A.review(), b = await B.review();
  await a.addLine(["a", "m"]);
  await b.addLine(["a", "n"]);
  await a.addLine(["a", "m", "o"]);
  assert.deepEqual(keysOf(lines()), ["a m", "a m o", "a n", "a x", "a y"]);
  assert.deepEqual(after(lines()!, "a"), ["x", "y", "m", "n"]); // the first to come first
  assert.deepEqual(keysOf((await B.seen(ID))!.nodes), keysOf(lines()));
  await Promise.all([a.addLine(["a", "p"]), b.addLine(["a", "q"])]); // at one moment
  assert.deepEqual(keysOf(lines()), ["a m", "a m o", "a n", "a p", "a q", "a x", "a y"]);
});

test("two tabs add moves to the Analysis board: the store has both", async () => {
  const a = await A.board(), b = await B.board();
  await a.playLine(["e"]);
  await b.playLine(["a", "f"]);
  assert.deepEqual([keysOf(board().nodes), board().main], [["a", "a b", "a c", "a f", "e", "x"], ["a", "b"]]);
});

test("a game that another tab deletes between a change's check and its write does not get its variations back", async () => {
  const a = await A.review();
  let deleted: Promise<unknown> | undefined;
  // The other tab deletes the game as soon as this one has read it
  const get = games.get.bind(games);
  games.get = key => { const game = get(key); deleted ??= B.deleteGame(); return game; };
  try { await a.addLine(["a", "m"]); } finally { games.get = get; }
  await deleted;
  await a.addLine(["a", "n"]);
  assert.deepEqual([deleted !== undefined, games.get(ID), lines()], [true, undefined, undefined]);
});

// Each change beside another tab's

test("two tabs add the same line: it is there once, and one tab's deletion takes it away for both", async () => {
  const a = await A.review(), b = await B.review();
  await a.addLine(["a", "m", "o"]);
  await b.addLine(["a", "m", "o"]);
  assert.deepEqual(keysOf(lines()), ["a m", "a m o", "a x", "a y"]);
  await a.deleteFrom(["a", "m"]);
  await b.addLine(["a", "n"]);
  assert.deepEqual(keysOf(lines()), ["a n", "a x", "a y"]);
});

test("a line that one tab deleted does not come back with the other tab's change", async () => {
  const a = await A.review(), b = await B.review();
  await a.deleteFrom(["a", "x"]);
  for (const change of [() => b.addLine(["a", "n"]), () => b.promote(["a", "x"]), () => b.promote(["a", "n"]), () => b.judge(["a", "x"])]) {
    await change();
    assert.deepEqual(keysOf(lines()), ["a n", "a y"]);
  }
  assert.deepEqual(after(lines()!, "a"), ["n", "y"]);
});

test("one tab deletes a line that the other goes on from: the other's moves stay, with the moves before them", async () => {
  for (const first of ["deletion", "move"]) {
    branches.set(ID, { version: 2, nodes: [...XY, ["a x k", 0], ["a x k l", 0]] });
    const a = await A.review(), b = await B.review();
    const deletion = () => a.deleteFrom(["a", "x"]), move = () => b.addLine(["a", "x", "n"]);
    for (const change of first === "move" ? [move, deletion] : [deletion, move]) await change();
    assert.deepEqual(keysOf(lines()), ["a x", "a x n", "a y"], first);
  }
});

test("one tab promotes a variation and the other adds one: both stand, in either order", async () => {
  for (const first of ["promotion", "move"]) {
    branches.set(ID, { version: 2, nodes: XY });
    const a = await A.review(), b = await B.review();
    const promotion = () => a.promote(["a", "y"]), move = () => b.addLine(["a", "n"]);
    for (const change of first === "move" ? [move, promotion] : [promotion, move]) await change();
    assert.deepEqual(after(lines()!, "a"), ["y", "x", "n"], first);
  }
});

test("each tab promotes a variation: the later one is the first, and the other's is the next", async () => {
  branches.set(ID, { version: 2, nodes: [...XY, ["a z", 2]] });
  const a = await A.review(), b = await B.review();
  await a.promote(["a", "y"]);
  await b.promote(["a", "z"]);
  assert.deepEqual(after(lines()!, "a"), ["z", "y", "x"]);
});

test("a move evaluated in one tab stays evaluated after the other's change", async () => {
  const a = await A.review(), b = await B.review();
  await a.judge(["a", "x"]);
  await b.judge(["a", "y"]);
  await b.addLine(["a", "n"]);
  assert.deepEqual(keysOf(lines()), ["a n", "a x!", "a y!"]);
});

test("a game deleted in one tab, then brought again: the other tab's change brings the lines added since", async () => {
  const a = await A.review();
  await B.deleteGame();
  await a.addLine(["a", "m"]);
  assert.equal(lines(), undefined);
  games.set(ID, {});
  await a.addLine(["a", "x", "n"]);
  assert.deepEqual(keysOf(lines()), ["a m", "a x", "a x n"]); // and not "a y", which the store had before
});

test("a change that a full store refused is made later, to the tree as another tab has left it", async () => {
  const a = await A.review(), b = await B.review();
  db.full();
  await a.addLine(["a", "m"]);
  await a.deleteFrom(["a", "x"]);
  db.full(false);
  await b.addLine(["a", "n"]);
  assert.deepEqual([keysOf(lines()), keysOf((await A.seen(ID))!.nodes)], [["a n", "a x", "a y"], ["a m", "a n", "a y"]]);
  await a.addLine(["a", "o"]);
  assert.deepEqual(keysOf(lines()), ["a m", "a n", "a o", "a y"]);
});

test("a refused promotion, main line or network gives way to another tab's later one, and stands beside another change", async () => {
  for (const later of [true, false]) {
    branches.set(ID, { version: 2, nodes: [...XY, ["a z", 2]] });
    branches.set(BOARD_ID, BOARD);
    const a = await A.review(), b = await B.review(), c = await A.board(), d = await B.board();
    db.full();
    await a.promote(["a", "y"]);
    await c.setMain(["a", "c"]);
    await c.playLine(["a", "c", "e"]); // the main line made longer
    await c.setBoardNetwork("old");
    db.full(false);
    if (later) {
      await b.promote(["a", "z"]);
      await d.setMain(["x"]);
      await d.setBoardNetwork("new");
    } else {
      await b.addLine(["a", "n"]);
      await d.playLine(["a", "n"]);
    }
    await a.addLine(["a", "m"]);
    await c.playLine(["f"]);
    assert.deepEqual(after(lines()!, "a"), later ? ["z", "x", "y", "m"] : ["y", "x", "z", "n", "m"]);
    assert.deepEqual([board().main, board().network], later ? [["x"], "new"] : [["a", "c", "e"], "old"]);
    assert.ok(["a c e", "f"].every(k => board().nodes.some(n => n[0] === k))); // no move is lost
  }
});

test("a refused change of a game that another tab deletes and brings again comes with the next change", async () => {
  const a = await A.review();
  db.full();
  await a.addLine(["a", "m"]);
  db.full(false); // the test's store refuses a deletion too while it is full
  await B.deleteGame();
  games.set(ID, {}); // brought again
  await a.addLine(["a", "o"]);
  assert.deepEqual(keysOf(lines()), ["a m", "a o"]);
});

// The board's main line

test("each tab makes the board's main line longer: the later one is the main line, and the other's moves are a variation", async () => {
  const a = await A.board(), b = await B.board();
  await a.playLine(["a", "b", "d", "e"]);
  await b.playLine(["a", "b", "f"]);
  assert.deepEqual([keysOf(board().nodes), board().main],
                   [["a", "a b", "a b d", "a b d e", "a b f", "a c", "x"], ["a", "b", "f"]]);
  const again = await A.board();
  assert.deepEqual([again.mainNames, Object.keys(again.branches).sort()], [["a", "b", "f"], ["a b d", "a b d e", "a c", "x"]]);
});

test("one tab makes another line the main line, and the other adds a variation: the main line stays", async () => {
  const a = await A.board(), b = await B.board();
  await a.setMain(["a", "c"]);
  await b.playLine(["x", "y"]);
  assert.deepEqual([keysOf(board().nodes), board().main], [["a", "a b", "a c", "x", "x y"], ["a", "c"]]);
  assert.deepEqual((await B.board()).mainNames, ["a", "c"]);
});

test("one tab makes another line the main line, and the other plays at the old one's end: the old one is it again", async () => {
  const a = await A.board(), b = await B.board();
  await a.setMain(["a", "c"]);
  await b.playLine(["a", "b", "d"]);
  assert.deepEqual([board().main, after(board().nodes, "a")], [["a", "b", "d"], ["b", "c"]]);
});

test("one tab deletes the main line that the other made longer: the other's moves stay, with the moves before them", async () => {
  const a = await A.board(), b = await B.board();
  await b.playLine(["a", "b", "d"]);
  await a.deleteFrom(["a", "b"]);
  assert.deepEqual(keysOf(board().nodes), ["a", "a b", "a b d", "a c", "x"]);
  const { main, nodes } = board();
  assert.ok(prefixKeys(main).slice(1).every(k => nodes.some(n => n[0] === k)));
  const again = await A.board();
  assert.deepEqual(keysOf(again.keptBoard().nodes), keysOf(nodes));
});

test("the main line that one tab made is deleted in the other: the store's main line ends before the deletion", async () => {
  const a = await A.board();
  await a.playLine(["x", "y"]);
  const b = await B.board();
  await a.setMain(["x", "y"]);
  await b.deleteFrom(["x"]);
  assert.deepEqual([keysOf(board().nodes), board().main], [["a", "a b", "a c"], []]);
  assert.deepEqual((await A.board()).mainNames, ["a", "b"]);
});

test("a network chosen in one tab stays through the other tab's move", async () => {
  const a = await A.board(), b = await B.board();
  await a.setBoardNetwork("own");
  await b.playLine(["e"]);
  assert.equal(board().network, "own");
  await b.setBoardNetwork("other");
  await a.playLine(["f"]);
  assert.deepEqual([board().network, keysOf(board().nodes)], ["other", ["a", "a b", "a c", "e", "f", "x"]]);
});

/** The question of whether the board on the screen replaces the kept one, answered `yes`: `said` lists its calls. */
const question = (yes: boolean) => {
  const said: string[] = [];
  return { said, replace: { ask: async () => { said.push("ask"); return yes; }, reopen: () => void said.push("reopen") } };
};

test("one tab opens a board of another komi: a move in the other tab replaces it by the player's word alone", async () => {
  const other: KeptBoard = { version: 2, main: ["k"], nodes: [["k", -1]], komi: 2 };
  const no = question(false), a = await A.board(no);
  branches.set(BOARD_ID, other); // the other tab's page keeps the board that it opens
  await a.playLine(["e"]);
  assert.deepEqual([no.said, board()], [["ask", "reopen"], other]);
  branches.set(BOARD_ID, BOARD);
  const yes = question(true), b = await B.board(yes);
  branches.set(BOARD_ID, other);
  await Promise.all([b.playLine(["e"]), b.playLine(["f"])]);
  await b.playLine(["g"]);
  assert.deepEqual([yes.said, keysOf(board().nodes), board().main, board().komi],
                   [["ask"], ["a", "a b", "a c", "e", "f", "g", "x"], ["a", "b"], undefined]);
});

test("one tab opens a set-up start with no moves: a move in the other tab asks too, and its board stays whole", async () => {
  const other: KeptBoard = { version: 2, main: [], nodes: [], start: "s" };
  const no = question(false), a = await A.board(no);
  branches.set(BOARD_ID, other);
  await a.playLine(["e"]);
  assert.deepEqual([no.said, board()], [["ask", "reopen"], other]);
  branches.set(BOARD_ID, BOARD);
  const yes = question(true), b = await B.board(yes);
  branches.set(BOARD_ID, other);
  await b.playLine(["e"]);
  assert.deepEqual([yes.said, keysOf(board().nodes), board().main, board().start],
                   [["ask"], ["a", "a b", "a c", "e", "x"], ["a", "b"], undefined]);
});

test("a new board in the place of a kept one that cannot open replaces it at its first change, and asks nothing", async () => {
  for (const nodes of [BOARD.nodes, []]) {
    const gone: KeptBoard = { ...BOARD, nodes, main: nodes.length ? BOARD.main : [], komi: 6000, network: "own" };
    branches.set(BOARD_ID, gone);
    const no = question(false), a = await A.newBoard(no);
    assert.deepEqual(board(), gone); // a look changes nothing
    await a.playLine(["e"]);
    await a.playLine(["e", "f"]);
    assert.deepEqual([no.said, board()], [[], { version: 2, main: ["e", "f"], nodes: [["e", -1], ["e f", -1]] }]);
    // Another tab's new board is not the one that could not open
    branches.set(BOARD_ID, { ...gone, komi: 2 });
    await a.playLine(["g"]);
    assert.deepEqual(no.said, ["ask", "reopen"]);
  }
});

test("another tab opens a board while a page loads in the place of one that cannot open: the first change asks", async () => {
  const other: KeptBoard = { ...BOARD, komi: 2 }, no = question(false);
  branches.set(BOARD_ID, { ...BOARD, komi: 6000 });
  const a = await A.newBoard(no, () => branches.set(BOARD_ID, other));
  await a.playLine(["e"]);
  assert.deepEqual([no.said, board()], [["ask", "reopen"], other]);
});

test("the changes that wait for one question are made in their order, once the board can take them", async () => {
  let answer = (_: boolean) => {}, asked = 0;
  const a = await A.board({ replace: { ask: () => { asked++; return new Promise(resolve => (answer = resolve)); }, reopen() {} } });
  branches.set(BOARD_ID, { version: 2, main: ["k"], nodes: [["k", -1]], komi: 2 });
  const both = Promise.all([a.deleteFrom(["x"]), a.playLine(["x"])]); // deleted, then played again
  await turns();
  answer(false);
  await both;
  assert.equal(asked, 1);
  branches.set(BOARD_ID, BOARD);
  await a.playLine(["e"]);
  assert.deepEqual(keysOf(board().nodes), ["a", "a b", "a c", "e", "x"]);
});

test("a change made while the board that replaces the kept one is written stays, also when the browser refuses that board", async () => {
  const other: KeptBoard = { version: 2, main: ["k"], nodes: [["k", -1]], komi: 2 };
  for (const kept of [true, false]) {
    await A.clear();
    branches.set(BOARD_ID, BOARD);
    const yes = question(true), a = await A.board(yes);
    branches.set(BOARD_ID, other);
    db.hold();
    const first = a.playLine(["e"]);
    await turns();
    db.release(); // the change's own write finds the other board, and the player says that this one replaces it
    db.hold();
    await turns();
    const second = a.playLine(["f"]); // while the whole board is written
    await turns();
    db.release(kept);
    await Promise.all([first, second]);
    const whole = ["a", "a b", "a c", "e", "f", "x"];
    assert.deepEqual([yes.said, keysOf((await A.seen(BOARD_ID))!.nodes)], [["ask"], whole], `kept: ${kept}`);
    await a.playLine(["g"]);
    assert.deepEqual([yes.said, keysOf(board().nodes), board().komi], [["ask"], [...whole, "g"].sort(), undefined]);
  }
});

test("one tab opens a new board of the same start: a move in the other tab joins it, and the old board does not come back", async () => {
  const a = await A.board();
  branches.set(BOARD_ID, { version: 2, main: ["k"], nodes: [["k", -1]] });
  await a.playLine(["a", "c", "d"]);
  assert.deepEqual([keysOf(board().nodes), board().main], [["a", "a c", "a c d", "k"], ["k"]]);
});

// A tab that has not the whole tree

test("a tab whose engine failed at a kept line, and another tab: each tab's moves stay, and so does the line", async () => {
  const a = await A.review({ traps: ["a x"] }), b = await B.review();
  await b.addLine(["a", "n"]);
  await a.addLine(["a", "m"]);
  assert.deepEqual(keysOf(lines()), ["a m", "a n", "a x", "a y"]);
  await b.deleteFrom(["a", "x"]);
  await a.addLine(["a", "o"]); // the line that it holds does not come back
  assert.deepEqual(keysOf(lines()), ["a m", "a n", "a o", "a y"]);
  const c = await A.board({}, { traps: ["a b"] }), d = await B.board();
  await d.playLine(["a", "b", "e"]);
  await c.playLine(["f"]);
  assert.deepEqual([keysOf(board().nodes), board().main], [["a", "a b", "a b e", "a c", "f", "x"], ["a", "b", "e"]]);
});

test("a tab whose engine failed: a move of its own that it promotes is the first in the store too", async () => {
  const a = await A.review({ traps: ["a x"] });
  await a.addLine(["a", "m"]);
  await a.promote(["a", "m"]);
  await a.promote(["a", "y"]); // a kept one: the screen's alone
  assert.deepEqual(after(lines()!, "a"), ["m", "x", "y"]);
});

test("a board whose engine failed: the store's main line stays, and a new move promoted among variations goes first there", async () => {
  const a = await A.board({}, { traps: ["a b"] });
  await a.playLine(["x", "m"]);
  await a.playLine(["x", "n"]);
  await a.promote(["x", "n"]);
  await a.setMain(["x"]); // the screen's alone
  assert.deepEqual([board().main, after(board().nodes, "x"), after(board().nodes, "")], [["a", "b"], ["n", "m"], ["a", "x"]]);
});

test("a board whose engine failed: its link and its file have the variations in the store's order", async () => {
  branches.set(BOARD_ID, { ...BOARD, nodes: [...BOARD.nodes, ["x k", 0]] });
  const a = await A.board({}, { traps: ["a b"] });
  const orders = () => [after(a.keptBoard().nodes, "x"), after(board().nodes, "x")];
  await a.playLine(["x", "m"]);
  await a.playLine(["x", "n"]);
  assert.deepEqual(orders(), [["k", "m", "n"], ["k", "m", "n"]]);
  await a.promote(["x", "n"]);
  assert.deepEqual(orders(), [["n", "k", "m"], ["n", "k", "m"]]);
  await a.promote(["x", "m"]);
  assert.deepEqual(orders(), [["m", "n", "k"], ["m", "n", "k"]]);
  await a.deleteFrom(["x", "m"]);
  await a.playLine(["x", "m"]); // played again: its promotion went with the deletion
  await a.promote(["x", "k"]); // a kept one: the screen's alone
  assert.deepEqual(orders(), [["n", "k", "m"], ["n", "k", "m"]]);
});

test("a tab that did not read the tree at its start, and another tab: each tab's changes stay", async () => {
  db.fail(2, "readonly", STORES.branches);
  const a = await A.review(), b = await B.review();
  await b.addLine(["a", "n"]);
  await a.addLine(["a", "m"]);
  await b.deleteFrom(["a", "x"]);
  await a.addLine(["a", "o"]);
  assert.deepEqual([keysOf(lines()), after(lines()!, "a")], [["a m", "a n", "a o", "a y"], ["y", "n", "m", "o"]]);
  db.fail(2, "readonly", STORES.branches);
  const c = await A.board(), d = await B.board();
  await d.playLine(["e"]);
  await c.playLine(["f"]);
  assert.deepEqual([keysOf(board().nodes), board().main], [["a", "a b", "a c", "e", "f", "x"], ["a", "b"]]);
});

test("another tab's change while a tab's kept lines load: the tab's own change takes nothing of it away", async () => {
  let release = () => {}, reached = () => {};
  const held = new Promise<void>(resolve => (release = resolve)), waits = new Promise<void>(resolve => (reached = resolve));
  const b = await B.review();
  const opening = A.review({ reached: line => { if (line === "a y") { reached(); return held; } } });
  await waits;
  await b.addLine(["a", "n"]);
  await b.deleteFrom(["a", "y"]);
  release();
  await (await opening).addLine(["a", "m"]);
  assert.deepEqual(keysOf(lines()), ["a m", "a n", "a x"]);
});

test("variations kept as lines, version 1: two tabs' changes give version 2, with every move of the lines", async () => {
  branches.set(ID, { version: 1, lines: [["a", "x", "y"], ["a", "z"]] });
  const a = await A.review(), b = await B.review();
  await a.addLine(["a", "n"]);
  await b.deleteFrom(["a", "x", "y"]);
  assert.deepEqual([keysOf(lines()), after(lines()!, "a")], [["a n", "a x", "a z"], ["x", "z", "n"]]);
});

// Random changes, the same at each run (a fixed seed)

/** Numbers from 0 to 1, the same for one `seed` (mulberry32). */
function numbers(seed: number) {
  return () => {
    seed = (seed + 0x6d2b79f5) | 0;
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
type Open = Awaited<ReturnType<typeof A.board>>;
/** The tree that a tab shows: its main line, its evaluated moves there, and each position's variations in their order. */
const shown = (g: Open) => ({
  main: g.mainNames, judged: Object.keys(g.judgedMain).sort(),
  variations: Object.entries(g.branches).map(([key, n]) => ({ key, order: n.order, judged: !!n.judged, from: parentKey(key) }))
    .sort((a, b) => (a.from < b.from ? -1 : a.from > b.from ? 1 : a.order - b.order)).map(n => n.key + (n.judged ? "!" : "")),
});
/** One random change of `g`'s tree, or a new line alone (`adds`). Answers the nodes of a new line, or those that a
 *  deletion took away. */
async function change(g: Open, random: () => number, adds = false): Promise<{ added?: string[]; deleted?: string[] }> {
  const pick = <T>(of: T[]) => of[Math.floor(random() * of.length)];
  const own = Object.keys(g.branches), all = g.board ? [...own, ...g.mainKeys.slice(1)] : own;
  const what = all.length && !adds ? random() : 0, at = pick(all)?.split(" ");
  if (what < 0.5) {
    const from = pick([...g.mainKeys, ...own]).split(" ").filter(Boolean), more = random() < 0.5 ? 1 : 2;
    const path = [...from, ...Array.from({ length: more }, () => pick(["p", "q", "r", "s"]))];
    const nodes = prefixKeys(path).slice(1).filter(k => g.board || !g.mainKeys.includes(k));
    if (nodes.every(k => all.includes(k))) return {}; // the tree has the line
    await (g.board ? g.playLine(path) : g.addLine(path));
    return { added: nodes };
  }
  if (what < 0.65) {
    await g.deleteFrom(at);
    return { deleted: all.filter(k => isWithin(k, at.join(" "))) };
  }
  if (what < 0.8) await g.promote(at);
  else if (what < 0.9 && g.board) await g.setMain(at);
  else await g.judge(at);
  return {};
}

for (const [what, id, open] of [["review", ID, (tab: typeof A) => tab.review()], ["board", BOARD_ID, (tab: typeof A) => tab.board()]] as const) {
  test(`random changes of one tab's ${what}: a new load shows the tree on the screen after each one`, async () => {
    for (let seed = 1; seed <= 40; seed++) {
      branches.set(id, id === ID ? { version: 2, nodes: XY } : BOARD);
      const g = await open(A), random = numbers(seed);
      for (let step = 1; step <= 12; step++) {
        await change(g, random);
        assert.deepEqual(shown(await open(B)), shown(g), `seed ${seed}, step ${step}`);
      }
    }
  });

  test(`random changes of one ${what} in two tabs: no move that a player added and nobody deleted is lost`, async () => {
    for (let seed = 1; seed <= 60; seed++) {
      const first = id === ID ? XY : BOARD.nodes, stays = new Set(first.map(n => n[0]));
      branches.set(id, id === ID ? { version: 2, nodes: XY } : BOARD);
      const tabs = [await open(A), await open(B)], random = numbers(seed);
      for (let step = 1; step <= 14; step++) {
        const { added = [], deleted = [] } = await change(tabs[random() < 0.5 ? 0 : 1], random);
        for (const k of added) stays.add(k);
        for (const k of deleted) stays.delete(k);
        const { nodes, main = [] } = branches.get(id) as KeptBoard, keys = new Set(nodes.map(n => n[0])), where = `seed ${seed}, step ${step}`;
        assert.deepEqual([...stays].filter(k => !keys.has(k)), [], where);
        assert.equal(keys.size, nodes.length, where); // each node once
        assert.ok(prefixKeys(main).slice(1).every(k => keys.has(k)), where);
        if (id === BOARD_ID) assert.ok([...keys].every(k => !parentKey(k) || keys.has(parentKey(k))), where);
      }
      const again = await open(A); // the rules take the whole tree, and a load takes nothing of it away
      const loaded = [...Object.keys(again.branches), ...(again.board ? again.mainKeys.slice(1) : [])];
      assert.deepEqual(loaded.sort(), (branches.get(id) as KeptBoard).nodes.map(n => n[0]).sort(), `seed ${seed}`);
    }
  });
  test(`random changes of one ${what} in two tabs, with a store that is full at times: no added move is lost`, async () => {
    for (let seed = 1; seed <= 60; seed++) {
      for (const tab of [A, B]) await tab.clear();
      branches.set(id, id === ID ? { version: 2, nodes: XY } : BOARD);
      const stays = new Set((id === ID ? XY : BOARD.nodes).map(n => n[0]));
      const tabs = [await open(A), await open(B)], random = numbers(seed);
      for (let step = 1; step <= 14; step++) {
        const full = random() < 0.35;
        db.full(full); // new lines alone then: a refused deletion that is made later can take another tab's same move
        const { added = [], deleted = [] } = await change(tabs[random() < 0.5 ? 0 : 1], random, full);
        for (const k of added) stays.add(k);
        for (const k of deleted) stays.delete(k);
      }
      db.full(false);
      for (const g of tabs) await (g.board ? g.playLine(["t"]) : g.addLine(["a", "t"])); // each tab's next change
      const keys = new Set((branches.get(id) as KeptBoard).nodes.map(n => n[0]));
      assert.deepEqual([...stays].filter(k => !keys.has(k)), [], `seed ${seed}`);
    }
  });
}
