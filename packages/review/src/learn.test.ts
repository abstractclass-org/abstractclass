// Checks learning from mistakes on the review's page (learn.svelte.ts, docs/design/35-learning-from-mistakes.md): the
// steps that the board's moves make, and what the page leaves out while a mistake is not solved, with no browser and no
// engine. The game is the packages' word game with Enclosure's turns: one move, then two a turn. The browser test is
// Hedge School's (apps/hedgeschool/tests/learn.spec.ts). Run: npm test.
import { test } from "node:test";
import assert from "node:assert/strict";
import "@abstractclass/analysis/testing/svelteModules.ts";
import type { Game } from "@abstractclass/analysis/game.ts";
import { LABEL_VISITS } from "@abstractclass/analysis/cache.ts";
import type { LearnEvent } from "@abstractclass/analysis/learn.ts";
import { review, type Analysis, type Unit } from "@abstractclass/analysis/model.ts";
import { moverOf, turnFromCount } from "@abstractclass/analysis/turns.ts";
import { words, type Words } from "@abstractclass/analysis/testing/game.ts";
import type { LearnEnd } from "./learnEvents.ts";

const { LearnTestPage } = await import("./testing/learnPage.svelte.ts");

const twos = { ...words, turn: turnFromCount, lineMovers: (p: Words["position"], n: number) => Array.from({ length: n }, (_, k) => moverOf(p.count! + k).player) };
const position = (count: number) => ({ player: moverOf(count).player, over: false, scores: [0, 0] as [number, number], count });
const analysis = (blueWin: number): Analysis<string> =>
  ({ blueWin, visits: 512, candidates: [{ edge: "x", visits: 512, blueWin, line: ["x", "y", "r", "s"] }] });

/** Blue's mistakes are the turns "d e" and "h i", from positions 3 and 7. Red has none that this test opens. */
const MOVES = ["a", "b", "c", "d", "e", "f", "g", "h", "i", "j"], WINS = [0.5, 0.5, 0.5, 0.8, 0.8, 0.5, 0.5, 0.8, 0.8, 0.5, 0.5];
const reviewed = (wins: number[]) => review<Words>(twos, {
  players: { blue: "Blue", red: "Red" }, result: { blue: 0.5, red: 0.5 },
  moves: MOVES.map((edge, i) => ({ player: moverOf(i).player, edge })),
  positions: wins.map((_, i) => position(i)), analysis: wins.map(analysis),
}, "lead", LABEL_VISITS);
const R = reviewed(WINS);
const page = (unit: Unit = "turn", view: typeof twos & Partial<Game<Words>> = twos, rings = true) =>
  new LearnTestPage(view, R, path => position(path.length), unit, rings);
const line = (...moves: string[]): Analysis<string> => ({ blueWin: 0.5, visits: 512, candidates: [{ edge: moves[0], visits: 512, blueWin: 0.5, line: moves }] });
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

test("another analysis of the game closes the mode, and a try on the board goes back to the start", async () => {
  const p = page();
  p.mode.open(0);
  await p.mode.play([...main(3), "m"]);
  assert.equal(p.step, "first");
  const opened = p.another(); // Review again: the new review shows
  assert.equal(p.step, "closed");
  assert.deepEqual(p.path, main(3)); // the new analysis lacks the try's position
  assert.deepEqual(opened.filter(m => m), []); // no moment of the old results opens on it
  assert.equal(p.opened.at(-1), null);
  p.mode.open(0); // the mode works on the new one
  assert.equal(p.step, "find");
  assert.equal(opened.at(-1)?.start, 3);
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
  // A game whose engine can name the game's moves in another way (Blueprints): a capital gives the small letter's position
  const q = page("turn", { ...twos, afterKey: m => m.toLowerCase() });
  q.mode.open(0);
  assert.deepEqual(q.mode.cut(main(1), ["B", "C", "x", "y"]), ["B", "C"]);
  assert.deepEqual(q.mode.cut(main(1), ["B", "z", "x", "y"]), ["B", "z", "x", "y"]);
  q.end();
});

/** The hints that show, and the next one. */
const hints = (p: ReturnType<typeof page>) => { void p.step; return [...p.mode.state!.hints, "next", p.mode.nextHint]; };

test("the hints: the area map of the game's turn, then the ring, at the mistake's start and in a try", async () => {
  const p = page(), start = p.mode;
  start.open(0);
  assert.deepEqual([hints(p), start.mapOf, start.marksBest], [["next", "map"], null, false]);
  start.hint();
  assert.deepEqual([hints(p), start.mapOf?.start, start.marksBest], [["map", "next", "start"], 3, false]);
  start.hint();
  assert.deepEqual([hints(p), start.mapOf?.start, start.marksBest], [["map", "start", "next", null], 3, true]);
  assert.equal(p.looks, 2);
  assert.deepEqual(start.best, { move: "x", before: [], right: null });
  start.hint(); // no more hints: nothing changes
  assert.deepEqual(hints(p), ["map", "start", "next", null]);
  await start.play([...main(3), "m"]);
  assert.deepEqual([start.mapOf?.start, start.marksBest], [3, false], "the ring is about the turn's first move");
  p.go(main(9));
  assert.deepEqual([start.mapOf, start.marksBest], [null, false], "another position");
  p.go(main(3));
  assert.deepEqual([start.mapOf?.start, start.marksBest], [3, true]);
  start.skip();
  assert.deepEqual([hints(p), start.mapOf, start.marksBest], [["next", "map"], null, false], "the next mistake has none yet");
  p.end();
});

test("a page with no map gives the ring first, and a page with neither has no hint", () => {
  for (const map of ["none", "empty"] as const) {
    const p = page();
    p.map = map;
    p.mode.open(0);
    assert.deepEqual(hints(p), ["next", "start"], map);
    p.mode.hint();
    assert.deepEqual([hints(p), p.mode.mapOf, p.mode.marksBest], [["start", "next", null], null, true], map);
    p.end();
  }
  const q = page("turn", twos, false);
  q.map = "none";
  q.mode.open(0);
  assert.equal(q.mode.nextHint, null);
  q.end();
});

test("the kind of the best turn's start comes before the ring, after a map, and not where the game has no words for it", () => {
  const given = (map: "none" | "ready", kind: boolean) => {
    const p = page();
    p.map = map;
    p.kind = kind;
    p.mode.open(0);
    while (p.mode.nextHint) p.mode.hint();
    const all = p.mode.state!.hints;
    p.end();
    return all;
  };
  assert.deepEqual(given("none", true), ["kind", "start"]); // Cyanotype
  assert.deepEqual(given("ready", true), ["map", "kind", "start"]);
  assert.deepEqual(given("none", false), ["start"]); // Tak's first two plies
  // The board has no mark for the words
  const p = page();
  p.map = "none";
  p.kind = true;
  p.mode.open(0);
  p.mode.hint();
  assert.deepEqual([hints(p), p.mode.mapOf, p.mode.marksBest], [["kind", "next", "start"], null, false]);
  p.end();
});

test("the engine off, or a failed search, while the map comes: the hint is the ring, and no button waits", () => {
  const p = page();
  p.map = "comes"; // the engine is on, and the review has no map
  p.mode.open(0);
  p.mode.hint();
  assert.deepEqual([hints(p), p.mode.mapOf?.start], [["map", "next", "start"], 3], "the board shows the map as it comes");
  p.map = "none"; // the page says so for the engine off and for a failed search alike (ReviewView, mapHint)
  assert.deepEqual([hints(p), p.mode.mapOf, p.mode.marksBest], [["start", "next", null], null, true]);
  p.map = "ready"; // the engine on again, and the map there: what the player saw stays
  assert.deepEqual(hints(p), ["start", "next", null]);
  p.end();
  // A map that is there stays the hint, whatever its smallest value marked: no change of a setting gives the ring
  const q = page();
  q.mode.open(0);
  q.mode.hint();
  q.map = "empty";
  assert.deepEqual([hints(q), q.mode.marksBest], [["map", "next", "start"], false]);
  q.end();
});

test("a map that comes after the press and marks no fall gives its place to the ring, and one that marks a fall stays", () => {
  for (const [came, given] of [["empty", ["start", "next", null]], ["ready", ["map", "next", "start"]]] as const) {
    const p = page();
    p.map = "comes";
    p.mode.open(0);
    p.mode.hint();
    void p.step; // the page's effects run
    p.map = came;
    assert.deepEqual([hints(p), p.mode.state!.hintsShown], [given, 1], came);
    p.end();
  }
});

test("where the game's first move is right, the ring stays for the try's second move", async () => {
  const right = { ...R, data: { ...R.data, analysis: R.data.analysis.map((a, i) => (i === 3 ? line("d", "y") : i === 4 ? line("z") : a)) } };
  const turns = R.turns.map(t => (t.start === 3 ? { ...t, best: ["d", "y"] } : t));
  const p = new LearnTestPage(twos, { ...right, turns }, path => position(path.length));
  p.mode.open(0);
  p.mode.hint();
  p.mode.hint();
  assert.deepEqual([p.mode.best, p.mode.marksBest], [{ move: "z", before: ["d"], right: 0 }, true]);
  await p.mode.play([...main(3), "d"]);
  assert.ok(p.mode.marksBest);
  await p.mode.play([...main(3), "d", "m"]);
  assert.ok(!p.mode.marksBest, "the turn is whole");
  p.end();
});

test("a refused turn's line has the enemy's answer, until the next step, a hint or the button again", async () => {
  const p = page(), whole = [...main(3), "m", "n"];
  p.after = { [whole.join(" ")]: line("r", "s", "o") };
  p.mode.open(0);
  p.mode.toggleLine();
  assert.equal(p.mode.drawn, null, "no line at Find");
  const refuse = async () => { await p.mode.play(whole.slice(0, 4)); await p.mode.play(whole); p.tell(refused); };
  await refuse();
  assert.equal(p.mode.drawn, null, "only when the player asks");
  p.mode.toggleLine();
  assert.deepEqual(p.mode.drawn, { start: main(3), line: ["m", "n", "r", "s"], answer: ["r", "s"] });
  assert.ok(p.mode.takesMove, "the player can try another turn");
  p.mode.toggleLine();
  assert.equal(p.mode.drawn, null);
  assert.equal(p.looks, 1, "the board comes into view for the line, and not when it goes");
  p.mode.hint();
  p.mode.hint();
  p.mode.toggleLine();
  assert.deepEqual([p.mode.mapOf, p.mode.marksBest], [null, false], "the line alone");
  p.mode.toggleLine();
  assert.deepEqual([p.mode.mapOf?.start, p.mode.marksBest], [3, true]);
  p.mode.toggleLine();
  await p.mode.play(whole.slice(0, 4));
  assert.equal(p.mode.drawn, null, "the next try");
  p.after = {}; // the game ends after the turn, or the opening book judged it
  await p.mode.play(whole);
  p.tell(refused);
  assert.equal(p.mode.line, null);
  p.end();
});

test("by edge, a refused first edge has no answer: the engine's next move is the player's own, and can be the solution", async () => {
  const p = new LearnTestPage(twos, reviewed(WINS.with(4, 0.5)), path => position(path.length), "edge"), tried = [...main(3), "m"];
  p.mode.open(0);
  assert.equal(p.mode.moment!.start, 3); // the turn's first edge
  p.after = { [tried.join(" ")]: line("x", "r", "s") };
  await p.mode.play(tried);
  p.tell(refused);
  assert.equal(p.step, "refused");
  assert.equal(p.mode.line, null);
  p.end();
});

test("after a solved mistake the card has the game's turn, with the answer and the map, until the board moves", async () => {
  const p = page();
  p.mode.open(0);
  await p.mode.solution();
  const map = () => p.mode.mapOf?.start;
  assert.equal(map(), undefined);
  p.mode.toggleLine();
  // The engine's line after the game's turn "d e" is x y r s: Red's turn is its first two moves
  assert.deepEqual(p.mode.drawn, { start: main(3), line: ["d", "e", "x", "y"], answer: ["x", "y"] });
  assert.equal(map(), 3);
  p.map = "none";
  assert.deepEqual([p.mode.drawn?.line.length, map()], [4, undefined], "the line alone, with no map");
  p.go(main(9));
  assert.equal(p.mode.drawn, null);
  assert.equal(p.step, "solution");
  p.mode.toggleLine();
  p.mode.next();
  assert.equal(p.mode.drawn, null);
  p.end();
});

test("by edge, the game's first edge shows without the engine's next one while the second edge is a mistake to solve", async () => {
  const wins = WINS.with(3, 0.9).with(4, 0.7); // both edges of "d e" lose 0.2
  const p = new LearnTestPage(twos, reviewed(wins), path => position(path.length), "edge");
  p.mode.open(0);
  await p.mode.solution();
  assert.equal(p.mode.moment, null);
  p.mode.toggleLine();
  assert.deepEqual(p.mode.drawn, { start: main(3), line: ["d"], answer: [] }, "x is the answer to the next mistake");
  p.mode.next();
  assert.equal(p.mode.start.length, 4);
  await p.mode.solution();
  p.mode.toggleLine();
  assert.deepEqual(p.mode.drawn, { start: main(4), line: ["e", "x", "y"], answer: ["x", "y"] });
  p.end();
});

// --- The count `learn_end` (design 35, item 6)

const TRY = [...main(3), "m", "n"];
/** A whole try at the first mistake, with no verdict yet. */
const tryIt = async (p: InstanceType<typeof LearnTestPage>) => { await p.mode.play(TRY.slice(0, -1)); await p.mode.play(TRY); };
/** What `learn_end` says after one accepted try that needed no search, but for `changes`. */
const ended = (changes: Partial<LearnEnd> = {}): LearnEnd => ({
  learn_side: "blue", learn_unit: "turn", learn_moments: "2-4", learn_solved: "1", learn_shown: "0", learn_skipped: "0",
  learn_tries: "1", learn_hints: "0", verdict_seconds: "none", ...changes,
});

test("each way that the mode ends after a try sends learn_end, once: with a verdict, and while the try waits", async () => {
  const ways: Record<string, (p: InstanceType<typeof LearnTestPage>) => void> = {
    "its button": p => p.mode.close(),
    "a change of Review by": p => { p.settings = "edge both lite 512"; },
    "another analysis (Review again)": p => { p.another(); },
    "another analysis with another setting": p => { p.settings = "edge both lite 512"; p.another(); },
    "the same side again": p => p.mode.open(0),
    "the other side": p => p.mode.open(1),
    "the page goes": p => p.mode.ends(),
    "the view goes": p => p.end(),
  };
  // How far the try is as the mode ends: what its search told, the step, and what learn_end says. The engine off is a
  // wait too
  const none = ended({ learn_solved: "0", learn_tries: "0" });
  const tries: [LearnEvent<Words>, string, LearnEnd][] = [
    [accepted, "accepted", ended()],
    [{ type: "engine", now: "waiting" }, "waiting", none],
    [{ type: "engine", now: "running" }, "evaluating", none],
    [{ type: "engine", now: "off" }, "off", none],
  ];
  for (const [way, go] of Object.entries(ways)) for (const [told, step, end] of tries) {
    const p = page(), at = `${way}, ${step}`;
    p.mode.open(0);
    await tryIt(p);
    p.tell(told);
    assert.equal(p.step, step); // the page has shown it: a teardown reads each state as of the last flush
    assert.deepEqual(p.ended, [], `${at}: not before`);
    go(p);
    void p.step;
    assert.deepEqual(p.ended, [end], at);
    p.mode.ends();
    p.mode.close();
    p.end();
    assert.equal(p.ended.length, 1, `${at}: no second one`);
  }
});

test("a page that Back brings back after its learn_end counts no more, until Start again", async () => {
  const p = page();
  p.mode.open(0);
  await tryIt(p);
  p.mode.ends(); // the page goes, in the try's wait
  p.tell(accepted); // back: the search went on
  p.mode.next();
  p.mode.skip();
  assert.equal(p.step, "end");
  const first = ended({ learn_solved: "0", learn_tries: "0" });
  assert.deepEqual(p.ended, [first]);
  p.mode.again();
  await tryIt(p);
  p.tell(accepted);
  p.mode.close();
  assert.deepEqual(p.ended, [first, ended()]);
  p.end();
});

test("the last mistake's end sends learn_end, and Start again counts afresh", async () => {
  const p = page();
  p.mode.open(0);
  p.mode.hint();
  await tryIt(p);
  p.tell(refused);
  await p.mode.solution();
  p.mode.next();
  assert.deepEqual(p.ended, []);
  p.mode.skip();
  assert.equal(p.step, "end");
  const first = ended({ learn_solved: "0", learn_shown: "1", learn_skipped: "1", learn_hints: "1" });
  assert.deepEqual(p.ended, [first]);
  p.mode.again();
  p.mode.close();
  assert.equal(p.ended.length, 1, "no try since Start again");
  p.mode.open(0);
  p.mode.skip();
  p.mode.skip();
  p.mode.again();
  await tryIt(p);
  p.tell(accepted);
  assert.equal(p.step, "accepted");
  p.end();
  assert.deepEqual(p.ended, [first, ended()]);
});

test("no whole try, no learn_end: also after a hint, a turn's first edge, the solution and a skip", async () => {
  const p = page();
  p.mode.close(); // it was never open
  p.mode.open(0);
  p.mode.hint();
  await p.mode.play(TRY.slice(0, -1));
  p.mode.toMistake();
  await p.mode.solution();
  p.mode.next();
  p.mode.skip();
  assert.equal(p.step, "end");
  p.mode.open(1); // the other side
  p.mode.close();
  p.end();
  assert.deepEqual(p.ended, []);
});

test("verdict_seconds is the average wait of the tries that needed a search, without the time with the engine off", async t => {
  let now = 1000;
  t.mock.method(performance, "now", () => now);
  const p = page();
  const wait = (ms: number) => { now += ms; };
  p.mode.open(0);
  await tryIt(p);
  p.tell({ type: "engine", now: "waiting" });
  wait(2000);
  p.tell({ type: "engine", now: "running" });
  wait(10_000);
  p.tell({ type: "judged", verdict: "deeper" });
  wait(2000);
  p.tell(refused); // 14 s
  await tryIt(p);
  wait(500);
  p.tell({ type: "judged", verdict: { kind: "game" } }); // no search
  await tryIt(p);
  p.tell({ type: "engine", now: "waiting" });
  wait(500);
  p.tell(refused); // the store had the result: the search never ran
  await tryIt(p);
  p.tell({ type: "engine", now: "running" });
  wait(60_000);
  p.go(main(3)); // taken back: no verdict
  await tryIt(p);
  p.tell({ type: "engine", now: "running" });
  wait(4000);
  p.tell({ type: "engine", now: "off" });
  wait(60_000);
  p.tell({ type: "engine", now: "waiting" });
  wait(1000);
  p.tell({ type: "engine", now: "running" });
  wait(3000);
  p.tell(accepted); // 8 s: the wait before the engine went off counts too
  p.mode.close();
  assert.deepEqual(p.ended, [ended({ learn_tries: "2-4", verdict_seconds: "10-29" })], "22 s over 2 tries");
  p.end();
});

test("learn_end has the other side and the edge as its unit", async () => {
  // Red's turn "f g" loses 0.3 by its first edge
  const p = new LearnTestPage(twos, reviewed(WINS.with(6, 0.8)), path => position(path.length), "edge");
  p.mode.open(1);
  assert.equal(p.step, "find");
  await p.mode.play([...p.path, "m"]);
  p.tell(accepted);
  p.mode.open(0); // the other side: this one ends
  assert.deepEqual(p.ended.map(e => [e.learn_side, e.learn_unit]), [["red", "edge"]]);
  p.end();
});
