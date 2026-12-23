// Checks learning from mistakes on the review's page (learn.svelte.ts, docs/design/35-learning-from-mistakes.md): the
// steps that the board's moves make, and what the page leaves out while a mistake is not solved, with no browser and no
// engine. The game is the packages' word game with Enclosure's turns: one move, then two a turn. The browser test is
// Hedge School's (apps/hedgeschool/tests/learn.spec.ts). Run: npm test.
import { test } from "node:test";
import assert from "node:assert/strict";
import "@abstractclass/analysis/testing/svelteModules.ts";
import type { Game } from "@abstractclass/analysis/game.ts";
import { LABEL_VISITS } from "@abstractclass/analysis/cache.ts";
import { review, type Analysis, type Unit } from "@abstractclass/analysis/model.ts";
import { moverOf, turnFromCount } from "@abstractclass/analysis/turns.ts";
import { words, type Words } from "@abstractclass/analysis/testing/game.ts";

const { LearnTestPage } = await import("./testing/learnPage.svelte.ts");

const twos: Game<Words> = { ...words, turn: turnFromCount };
const position = (count: number) => ({ player: moverOf(count).player, over: false, scores: [0, 0] as [number, number], count });
const analysis = (blueWin: number): Analysis<string> =>
  ({ blueWin, visits: 512, candidates: [{ edge: "x", visits: 512, blueWin, line: ["x", "y", "r", "s"] }] });

/** Blue's mistakes are the turns "d e" and "h i", from positions 3 and 7. Red has none that this test opens. */
const MOVES = ["a", "b", "c", "d", "e", "f", "g", "h", "i", "j"], WINS = [0.5, 0.5, 0.5, 0.8, 0.8, 0.5, 0.5, 0.8, 0.8, 0.5, 0.5];
const R = review(twos, {
  players: { blue: "Blue", red: "Red" }, result: { blue: 0.5, red: 0.5 },
  moves: MOVES.map((edge, i) => ({ player: moverOf(i).player, edge })),
  positions: WINS.map((_, i) => position(i)), analysis: WINS.map(analysis),
}, "lead", LABEL_VISITS);
const page = (unit: Unit = "turn", view: Game<Words> = twos) => new LearnTestPage(view, R, path => position(path.length), unit);
const main = (n: number) => MOVES.slice(0, n);
const refused = { type: "judged", verdict: { kind: "refused", loss: 0.123, label: "mistake" } } as const;
const accepted = { type: "judged", verdict: { kind: "accepted", loss: 0.012, label: "good" } } as const;

test("the mode opens at the first mistake's start, and its moment is the analysis's until it closes", () => {
  const p = page();
  assert.equal(p.step, "closed");
  p.mode.open(0);
  assert.equal(p.step, "find");
  assert.deepEqual(p.path, main(3));
  assert.deepEqual(p.mode.ghost, ["d", "e"]);
  assert.equal(p.opened.at(-1)?.start, 3);
  p.mode.close();
  assert.equal(p.step, "closed");
  assert.equal(p.opened.at(-1), null);
  p.mode.open(0);
  void p.step;
  p.end(); // the view goes
  assert.equal(p.opened.at(-1), null);
});

test("a refused try takes the board back to the start, and an accepted one keeps it", async () => {
  const p = page(), first = [...main(3), "m"], whole = [...first, "n"];
  p.mode.open(0);
  assert.ok(p.mode.takesMove);
  await p.mode.play(first);
  assert.equal(p.step, "first");
  assert.equal(p.mode.first, "m");
  assert.deepEqual(p.path, first);
  assert.deepEqual(p.mode.ghost, []);
  assert.ok(p.mode.takesMove, "the turn goes on");
  await p.mode.play(whole);
  assert.equal(p.step, "waiting");
  p.tell(refused);
  assert.equal(p.step, "refused");
  assert.deepEqual(p.path, main(3));
  await p.mode.play(first);
  await p.mode.play(whole);
  p.tell(accepted);
  assert.equal(p.step, "accepted");
  assert.deepEqual(p.path, whole);
  assert.equal(p.drops, 0);
  p.mode.next();
  assert.equal(p.step, "find");
  assert.deepEqual(p.path, main(7));
  p.end();
});

test("the board's way to the start takes a try back, and its way elsewhere leaves it", async () => {
  const p = page(), first = [...main(3), "m"], whole = [...first, "n"];
  p.mode.open(0);
  await p.mode.play(first);
  p.go(main(3));
  assert.equal(p.step, "find");
  assert.equal(p.drops, 1);
  await p.mode.play(first);
  await p.mode.play(whole);
  p.mode.toMistake(); // the left arrow key after a whole try: the whole turn
  assert.equal(p.step, "find");
  assert.deepEqual(p.path, main(3));
  await p.mode.play(first);
  await p.mode.play(whole);
  p.go(main(9));
  assert.equal(p.step, "elsewhere");
  assert.equal(p.drops, 3);
  p.go(main(3)); // back at the start by any way
  assert.equal(p.step, "find");
  // A move of the player's own after a whole try
  await p.mode.play(first);
  await p.mode.play(whole);
  assert.ok(!p.mode.takesMove);
  p.mode.leave();
  assert.equal(p.step, "elsewhere");
  assert.equal(p.drops, 4);
  p.end();
});

test("a move of a try that waits for slow rules ends when the player goes elsewhere", async () => {
  const p = page();
  let answer = () => {};
  p.mode.open(0);
  p.rules = new Promise(resolve => (answer = resolve));
  const played = p.mode.play([...main(3), "m"]);
  p.go(main(9));
  answer();
  await played;
  assert.equal(p.step, "elsewhere");
  assert.deepEqual(p.path, main(9)); // the board does not go back to the try
  p.end();
});

test("the solution plays the engine's best turn, a skipped mistake goes on, and the end keeps the position", async () => {
  const p = page();
  p.mode.open(0);
  await p.mode.play([...main(3), "m"]);
  await p.mode.play([...main(3), "m", "n"]);
  p.tell({ type: "engine", now: "off" });
  await p.mode.solution();
  assert.equal(p.step, "solution");
  assert.equal(p.drops, 1);
  assert.deepEqual(p.played, ["a b c x y"]);
  p.mode.next();
  await p.mode.play([...main(7), "m"]);
  await p.mode.play([...main(7), "m", "n"]);
  p.tell({ type: "engine", now: "off" });
  p.mode.skip();
  assert.equal(p.step, "end");
  assert.deepEqual(p.path, main(7)); // not the try that is gone
  assert.equal(p.drops, 2);
  p.mode.again();
  assert.deepEqual(p.path, main(3));
  p.end();
});

test("a change of what the labels depend on closes the mode, and another value of the same does not", async () => {
  const p = page();
  p.mode.open(0);
  await p.mode.play([...main(3), "m"]);
  p.settings = "turn both lite 512";
  assert.equal(p.step, "first");
  p.settings = "edge both lite 512";
  assert.equal(p.step, "closed");
  assert.deepEqual(p.path, main(3)); // the try's position is gone
  p.end();
});

test("each mistake that is not solved hides its start and the middle of its turn, in the game and in a variation", async () => {
  const p = page(), at = (path: string[]) => p.mode.hides(path);
  assert.ok(!at(main(3)), "the mode is closed");
  p.mode.open(0);
  for (const n of [3, 4, 7, 8]) assert.ok(at(main(n)), `position ${n}`);
  for (const n of [0, 1, 2, 5, 6, 9, 10]) assert.ok(!at(main(n)), `position ${n}`);
  assert.ok(at([...main(7), "m"]), "a variation in the middle of a turn that is not on the card");
  assert.ok(!at([...main(7), "m", "n"]));
  await p.mode.play([...main(3), "m"]);
  await p.mode.play([...main(3), "m", "n"]);
  assert.ok(at([...main(3), "m", "n"]), "the try before its verdict");
  assert.deepEqual(p.mode.valued([...main(3), "m", "n"]), main(3));
  p.tell(accepted);
  for (const path of [main(3), main(4), [...main(3), "m", "n"]]) assert.ok(!at(path), "solved");
  assert.deepEqual(p.mode.valued([...main(3), "m", "n"]), [...main(3), "m", "n"]);
  assert.ok(at(main(7)), "the next mistake is still open");
  p.end();
});

test("by edge, only the position before the move is hidden", () => {
  const p = page("edge");
  p.mode.open(0);
  const start = p.mode.moment!.start;
  assert.ok(p.mode.hides(main(start)) && !p.mode.hides(main(start + 1)));
  p.end();
});

test("the notes and the variations of a mistake's turn are hidden until it is solved, but for the line on screen", async () => {
  const p = page();
  p.mode.open(0);
  assert.ok(p.mode.hidesNote(3) && p.mode.hidesNote(7) && !p.mode.hidesNote(5));
  assert.ok(p.mode.hidesBranch([...main(3), "x"]) && p.mode.hidesBranch([...main(4), "y"]));
  assert.ok(!p.mode.hidesBranch([...main(2), "x"]) && !p.mode.hidesBranch([...main(5), "x"]));
  // Red's turn "b c" in the other order comes to the mistake's start: the move after it is hidden, and Red's are not
  assert.ok(p.mode.hidesBranch(["a", "c", "b", "x"]) && p.mode.hidesBranch(["a", "c", "b", "x", "y"]));
  assert.ok(!p.mode.hidesBranch(["a", "c", "b"]) && !p.mode.hidesBranch(["a", "c", "z", "x"]));
  await p.mode.play([...main(3), "m"]);
  assert.ok(!p.mode.hidesBranch([...main(3), "m"]) && p.mode.onTry([...main(3), "m"]));
  assert.ok(p.mode.hidesBranch([...main(3), "m", "y"]), "a turn found before that the try begins with");
  p.go(main(3));
  p.mode.skip();
  assert.ok(!p.mode.hidesNote(3) && !p.mode.hidesBranch([...main(3), "x"]));
  p.end();
});

test("an engine's line ends at the start of a mistake that is not solved, in either order of a turn", () => {
  const p = page();
  assert.deepEqual(p.mode.cut(main(1), ["b", "c", "x", "y"]), ["b", "c", "x", "y"]);
  p.mode.open(0);
  assert.deepEqual(p.mode.cut(main(1), ["b", "c", "x", "y"]), ["b", "c"]);
  assert.deepEqual(p.mode.cut(main(1), ["c", "b", "x", "y"]), ["c", "b"]);
  assert.deepEqual(p.mode.cut(main(2), ["c", "x", "y"]), ["c"]);
  assert.deepEqual(p.mode.cut(main(1), ["b", "z", "x", "y"]), ["b", "z", "x", "y"], "a line that leaves the game before");
  assert.deepEqual(p.mode.cut(main(5), ["f", "g", "x", "y"]), ["f", "g"], "a mistake that is not on the card");
  p.end();
  // A game whose own rule says that the other order is another turn (Blueprints')
  const q = page("turn", { ...twos, turnKey: moves => moves.join(" ") });
  q.mode.open(0);
  assert.deepEqual(q.mode.cut(main(1), ["c", "b", "x", "y"]), ["c", "b", "x", "y"]);
  q.end();
});
