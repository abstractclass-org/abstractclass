// Checks the rules of the mode "learning from mistakes" (learn.ts, docs/design/35-learning-from-mistakes.md): the
// moments of a review, when two turns are the same turn, the verdict on a try, and the steps of the mode. The moments
// come from two stored reviews of the repository, read with no engine: Hedge School's hedgefund-review.json and
// Cyanotype's cyanotype-whole-review.json. The label snapshots (apps/hedgeschool/tests/snapshots/review-labels/) give
// the turns that they must be. Run: npm test.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import type { Game, Player } from "./game.ts";
import { review, type Analysis, type Candidate, type ReviewData } from "./model.ts";
import { LABEL_VISITS, readAnalysisKey } from "./cache.ts";
import { moverOf, turnFromCount } from "./turns.ts";
import { words, type Words } from "./testing/game.ts";
import { bestStart, judgeTry, learnCounts, learnStart, learnAfter, lookProgress, momentOpen, momentsOf, turnDone, withAnswer, type LearnEvent,
         type LearnState, type LearnStep, type Moment, type TrySearch, type Verdict } from "./learn.ts";

/** Enclosure's and Blueprints' turns, with moves as words: the first turn has one move, then each turn two. */
const twos: Game<Words> = { ...words, turn: turnFromCount };
const position = (count: number, over = false, scores: [number, number] = [0, 0]) =>
  ({ player: moverOf(count).player, over, scores, count });

/** An analysis at `blueWin`, whose candidates are the first moves of `lines`, the best line first. */
const analysis = (blueWin: number, lines: string[] = ["x y"], visits = 512): Analysis<string> => ({
  blueWin, visits,
  candidates: lines.map(line => ({ edge: line.split(" ")[0], visits, blueWin, line: line.split(" ") })),
});

/** A review of a line from the position after `from` moves: its moves by name ("pass" for a pass), and Blue's win chance
 *  at each position. With `over`, the game ends after the last move, and the last chance gives the scores. */
function reviewed(moves: string[], wins: number[], over = false, from = 0) {
  const data: ReviewData<Words> = {
    players: { blue: "Blue", red: "Red" }, result: { blue: wins.at(-1)!, red: 0.5 },
    moves: moves.map((m, i) => ({ player: moverOf(from + i).player, edge: m === "pass" ? null : m })),
    positions: wins.map((_, i) => position(from + i, over && i === moves.length)),
    analysis: wins.map(w => analysis(w)),
  };
  return review(twos, data, "lead", LABEL_VISITS);
}

// --- The stored reviews ----------------------------------------------------------------------------------------------
const apps = new URL("../../../apps/", import.meta.url);
const read = (path: string) => readFileSync(new URL(path, apps), "utf8");
type Point = { blueprint: number; q: number; r: number };
type StoredMove = [number, number, number, number] | { kind: "edit"; from: Point; to: Point } | ({ kind: "place" } & Point);
const COLUMNS = "ABCDEFGHJKLMNOPQRST";
/** A stored move by the name that the record and the keys give it: "A10-D9", "1:0,2>2:2,2" or "2@1,-5". */
function nameOf(m: StoredMove): string {
  if (Array.isArray(m)) return `${COLUMNS[m[0]]}${m[1] + 1}-${COLUMNS[m[2]]}${m[3] + 1}`;
  const at = (p: Point) => `${p.blueprint}:${p.q},${p.r}`;
  return m.kind === "edit" ? `${at(m.from)}>${at(m.to)}` : `${m.blueprint}@${m.q},${m.r}`;
}

/** A stored review of a whole game of 120 moves, with its moves as their names. `result`: the final scores. */
function stored(file: string, last: string, result: { blue: number; red: number }) {
  const deepest = new Map<string, Analysis<StoredMove>>(); // by the position's moves
  for (const [key, a] of JSON.parse(read(`hedgeschool/tests/fixtures/${file}`)).analyses as [string, Analysis<StoredMove>][]) {
    const { moves } = readAnalysisKey(key), kept = deepest.get(moves);
    if (!kept || a.visits > kept.visits) deepest.set(moves, a);
  }
  const names = [...deepest.keys()].reduce((a, b) => (b.split(" ").length > a.split(" ").length ? b : a)).split(" ");
  names.push(last); // no search follows the last move
  assert.equal(names.length, 120, `${file}: a whole game`);
  const candidate = ({ edge, line, twinOf, ...c }: Candidate<StoredMove>): Candidate<string> =>
    ({ ...c, edge: nameOf(edge), line: line?.map(nameOf), ...(twinOf ? { twinOf: nameOf(twinOf) } : {}) });
  const data: ReviewData<Words> = {
    players: { blue: "Blue", red: "Red" }, result,
    moves: names.map((edge, i) => ({ player: moverOf(i).player, edge })),
    positions: Array.from({ length: 121 }, (_, i) => position(i, i === 120, [result.blue, result.red])),
    analysis: Array.from({ length: 121 }, (_, i) => {
      const a = deepest.get(names.slice(0, i).join(" "));
      return a && { ...a, candidates: a.candidates.map(candidate) };
    }),
  };
  return review(twos, data, "lead", LABEL_VISITS);
}
const hedgefund = stored("hedgefund-review.json", "O13-R16", { blue: 0, red: 377.651497 });
const blueprints = stored("cyanotype-whole-review.json", "1@7,7", { blue: 4768, red: 5498 });
const BLUE: Player = 0, RED: Player = 1;
/** The turn numbers of a side's moments, by turn. */
const turnsOf = (R: typeof hedgefund, side: Player) => momentsOf(R, "turn", side).map(m => R.turnOf[m.start].number);

test("the moments of the stored reviews are their Mistakes and Blunders, by side and in the game's order", () => {
  assert.deepEqual([turnsOf(hedgefund, BLUE), turnsOf(hedgefund, RED)], [[7], []]);
  assert.deepEqual(turnsOf(blueprints, BLUE), [13, 15, 19, 31, 35, 41, 43]);
  assert.deepEqual(turnsOf(blueprints, RED), [12, 14, 18, 20, 24, 32, 40]);
});

test("by edge, a moment is an edge with one of the two labels", () => {
  const movesOf = (R: typeof hedgefund, side: Player) => momentsOf(R, "edge", side).map(m => m.end);
  assert.deepEqual([movesOf(hedgefund, BLUE), movesOf(hedgefund, RED)], [[13], []]);
  assert.deepEqual(movesOf(blueprints, BLUE), [36, 60, 61, 68, 85]);
  assert.deepEqual(movesOf(blueprints, RED), [30, 35, 38, 47]);
});

test("a moment holds the game's turn, its cost, the engine's best turn and the position before it", () => {
  const [m] = momentsOf(hedgefund, "turn", BLUE);
  assert.deepEqual([m.start, m.end, m.player, m.label, m.moves], [11, 13, BLUE, "blunder", ["G10-J13", "H13-L14"]]);
  assert.equal(m.loss.toFixed(3), "0.258"); // design 35: "The game's turn lost 25.8% of win chance"
  assert.equal(m.best.length, 2);
  assert.equal(m.position, hedgefund.data.positions[11]);
  assert.equal(m.analysis, hedgefund.data.analysis[11]);
  const [e] = momentsOf(hedgefund, "edge", BLUE);
  assert.deepEqual([e.start, e.end, e.moves], [12, 13, ["H13-L14"]]);
  assert.deepEqual(e.best, [hedgefund.data.analysis[12]!.candidates[0].edge]); // the first choice between the two edges
});

test("a turn with a pass is no moment, and by edge the pass is none", () => {
  // Blue's turns 1 and 3, and Red's turn 2, lose 0.3 each
  const wins = [0.8, 0.5, 0.6, 0.8, 0.7, 0.5];
  assert.deepEqual(momentsOf(reviewed(["a", "b", "c", "d", "e"], wins), "turn", BLUE).map(m => m.moves), [["a"], ["d", "e"]]);
  const passed = reviewed(["a", "b", "c", "d", "pass"], wins);
  assert.deepEqual(passed.turns.map(t => t.label), ["blunder", "blunder", "blunder"]);
  assert.deepEqual(momentsOf(passed, "turn", BLUE).map(m => m.moves), [["a"]]);
  assert.deepEqual(passed.edges.map(e => e.label), ["blunder", "inaccuracy", "mistake", "inaccuracy", "mistake"]);
  assert.deepEqual(momentsOf(passed, "edge", BLUE).map(m => m.moves), [["a"]]);
});

test("a turn from a position with no best turn is no moment", () => { // an opening book's position can lack it
  const { data } = reviewed(["a", "b", "c", "d", "e"], [0.8, 0.5, 0.6, 0.8, 0.7, 0.5]);
  const analysis = data.analysis.map((a, i) => (a && i === 3 ? { ...a, candidates: [] } : a));
  const R = review(twos, { ...data, analysis }, "lead", LABEL_VISITS);
  assert.equal(R.turns[2].label, "blunder");
  assert.deepEqual(momentsOf(R, "turn", BLUE).map(m => m.moves), [["a"]]);
});

test("by edge, the edge before a pass is judged alone: it stays a moment with a label of its own", () => {
  const passed = reviewed(["a", "b", "c", "d", "pass"], [0.8, 0.8, 0.8, 0.8, 0.6, 0.4]); // d and the pass lose 0.2 each
  assert.deepEqual(passed.edges.slice(3).map(e => e.label), ["mistake", "mistake"]);
  assert.deepEqual(momentsOf(passed, "edge", BLUE).map(m => m.moves), [["d"]]);
  assert.deepEqual(momentsOf(passed, "turn", BLUE), []);
});

test("a record that stops in a turn's middle: the try is a whole turn, and so is the engine's best turn", () => {
  const [open] = momentsOf(reviewed(["a", "b"], [0.2, 0.2, 0.5]), "turn", RED); // Red resigned after the first edge
  assert.deepEqual([open.moves, open.best], [["b"], ["x", "y"]]);
  assert.equal(turnDone(open, position(2)), false);
  const after = position(3);
  assert.equal(judge("x y", { at: open, after }), "best");
  assert.equal(judge("y x", { at: open, after }), "best");
  assert.equal(judge("b q", { at: open, after }), null); // the game's one edge is no whole turn: the search judges the try
  const [edge] = momentsOf(reviewed(["a", "b"], [0.2, 0.2, 0.5]), "edge", RED);
  assert.deepEqual(edge.best, ["x"]);
});

test("a line that starts in a turn's middle: the try there is the one edge that is left", () => {
  const R = reviewed(["c", "d", "e"], [0.2, 0.5, 0.5, 0.5], false, 2); // from the position between Red's two edges
  const [rest] = momentsOf(R, "turn", RED);
  assert.deepEqual([R.turns[0].continued, rest.start, rest.end, rest.moves, rest.best], [true, 0, 1, ["c"], ["x"]]);
  assert.equal(turnDone(rest, position(3)), true);
});

test("a turn that ends the game is a moment like any other: its loss comes from the result", () => {
  const ended = reviewed(["a", "b", "c"], [0.2, 0.2, 0.2, 1], true); // Red's turn gives Blue the game
  const [last] = momentsOf(ended, "turn", RED), [edge] = momentsOf(ended, "edge", RED);
  assert.deepEqual([last.moves, last.best, last.loss.toFixed(3)], [["b", "c"], ["x", "y"], "0.800"]);
  assert.deepEqual([edge.moves, edge.best, edge.loss.toFixed(3)], [["c"], ["x"], "0.800"]);
});

// --- The verdict -------------------------------------------------------------------------------------------------------
// Blue's turn 3 (d e) fell from 0.8 to 0.5. The engine's best turn there is x y.
const line = reviewed(["a", "b", "c", "d", "e"], [0.8, 0.8, 0.8, 0.8, 0.7, 0.5]);
const [moment] = momentsOf(line, "turn", BLUE);
const DEPTH = 512;
const OTHER = "best, the other move"; // a move of the engine's best turn that is not the best one by itself
/** The verdict on the try `moves` at the moment, whose position after it has Blue's win chance `win` at `visits`
 *  visits, after `seconds` of its search. With no `win`, the position has no result. */
function judge(moves: string, { win, visits = 256, seconds = 0, ended = false, looked = false, middle, book,
                                at = moment, after = position(at.end) }: {
  win?: number; visits?: number; seconds?: number; ended?: boolean; looked?: boolean; middle?: Analysis<string>;
  book?: true; at?: typeof moment; after?: ReturnType<typeof position>;
} = {}) {
  const search: TrySearch<string> = { seconds, ended, result: win === undefined ? undefined
    : { ...analysis(win, ["r s"], visits), ...(book ? { book } : {}) } };
  const v = judgeTry(twos, at, { moves: moves.split(" "), after, middle }, DEPTH, search, looked);
  if (v && typeof v === "object" && v.kind === "best" && v.otherMove) return OTHER;
  return v && typeof v === "object" && "loss" in v ? `${v.kind} ${v.loss.toFixed(3)}` : v && typeof v === "object" ? v.kind : v;
}

test("the engine's best turn is accepted with no search, in either order", () => {
  assert.equal(judge("x y"), "best");
  assert.equal(judge("y x"), "best");
  assert.equal(judge("x z"), null); // the best first edge alone is not the best turn
  assert.equal(judge("x y", { win: 0.6, visits: DEPTH }), "best"); // whatever its position's result
  const tried = (moves: string[]) => judgeTry(twos, moment, { moves, after: position(5) }, DEPTH); // before any search
  assert.deepEqual([tried(["x", "y"]), tried(["p", "q"])], [{ kind: "best" }, null]);
});

test("a turn whose edges are each the first choice of their own search is the engine's best turn", () => {
  assert.equal(judge("x z", { middle: analysis(0.8, ["z r"]) }), "best");
  assert.equal(judge("x z", { middle: analysis(0.8, ["w r"]) }), null);
  assert.equal(judge("x z", { middle: analysis(0.8, ["z r"], 255) }), null); // too few visits for a label
});

test("the game's turn is refused with no search, in either order, whatever its position's result", () => {
  assert.equal(judge("d e"), "game");
  assert.equal(judge("e d", { win: 0.8, visits: 512 }), "game");
  assert.equal(judge("d x"), null);
});

test("a try is accepted when its label is Good or better: a loss of 0.05 at most, for each side", () => {
  const deep = { visits: DEPTH };
  assert.equal(judge("p q", { win: 0.75, ...deep }), "accepted 0.050");
  assert.equal(judge("p q", { win: 0.749, ...deep }), "refused 0.051");
  assert.equal(judge("p q", { win: 0.9, ...deep }), "accepted 0.000"); // a gain loses nothing
  const [red] = momentsOf(reviewed(["a", "b", "c"], [0.2, 0.2, 0.3, 0.5]), "turn", RED);
  assert.equal(judge("p q", { win: 0.25, ...deep, at: red }), "accepted 0.050");
  assert.equal(judge("p q", { win: 0.3, ...deep, at: red }), "refused 0.100");
});

test("the first look is after 10 seconds and at 256 visits or more, and it only accepts", () => {
  const good = { win: 0.78 }, bad = { win: 0.6 };
  assert.equal(judge("p q", { ...good, seconds: 9.9, visits: 511 }), null);
  assert.equal(judge("p q", { ...good, seconds: 12, visits: 255 }), null);
  assert.equal(judge("p q", { ...good, seconds: 10 }), "accepted 0.020");
  assert.equal(judge("p q", { ...bad, seconds: 9.9, visits: 511 }), null);
  assert.equal(judge("p q", { ...bad, seconds: 10 }), "deeper");
});

test("after the first look, no result before the second look gives a verdict", () => {
  for (const win of [0.78, 0.6]) assert.equal(judge("p q", { win, seconds: 29.9, visits: 511, looked: true }), null);
});

test("the second look accepts or refuses: at the review's depth, or after 30 seconds and at 256 visits or more", () => {
  for (const looked of [false, true]) {
    for (const look of [{ seconds: 3, visits: DEPTH }, { seconds: 30, visits: 256 }]) {
      assert.equal(judge("p q", { win: 0.78, ...look, looked }), "accepted 0.020");
      assert.equal(judge("p q", { win: 0.6, ...look, looked }), "refused 0.200");
    }
    // A device too slow for 256 visits in 30 seconds goes on to 256
    assert.equal(judge("p q", { win: 0.6, seconds: 45, visits: 255, looked }), null);
  }
});

test("a search that ends, and a stored result at the review's depth, give the verdict at once", () => {
  assert.equal(judge("p q", { win: 0.6, seconds: 2, visits: 300, ended: true }), "refused 0.200");
  assert.equal(judge("p q", { win: 0.78, seconds: 2, visits: 300, ended: true }), "accepted 0.020");
  assert.equal(judge("p q", { win: 0.6, visits: 1024 }), "refused 0.200");
  assert.equal(judge("p q", { win: 0.78, visits: 300 }), null); // a shallower stored result waits for the search
});

test("a result with too few visits for a label gives no verdict, also when its search has ended: the caller searches on", () => {
  for (const win of [0.78, 0.6]) {
    for (const looked of [false, true]) {
      assert.equal(judge("p q", { win, seconds: 31, visits: 255, ended: true, looked }), null);
      assert.notEqual(judge("p q", { win, seconds: 31, visits: 256, ended: true, looked }), null);
    }
  }
  assert.equal(judge("p q", { seconds: 31, ended: true }), null); // stopped before its first result
});

test("the opening book's values judge a try at once", () => {
  assert.equal(judge("p q", { win: 0.6, visits: 20, book: true }), "refused 0.200");
  assert.equal(judge("p q", { win: 0.78, visits: 20, book: true }), "accepted 0.020");
});

test("a turn that ends the game is judged by its result, with no search", () => {
  assert.equal(judge("p q", { after: position(5, true, [3, 1]) }), "accepted 0.000");
  assert.equal(judge("p q", { after: position(5, true, [1, 3]) }), "refused 0.800");
  assert.equal(judge("p q", { after: position(5, true, [2, 2]) }), "refused 0.300"); // a draw: 0.5
});

test("a turn of one move is judged as a whole turn", () => {
  const [first] = momentsOf(reviewed(["a"], [0.8, 0.5]), "turn", BLUE);
  assert.deepEqual(first.best, ["x"]);
  assert.equal(judge("x", { at: first }), "best");
  assert.equal(judge("a", { at: first }), "game");
  assert.equal(judge("p", { at: first, win: 0.6, visits: DEPTH }), "refused 0.200");
});

test("by edge, a try is one edge, judged from the position before it", () => {
  const [second, ...others] = momentsOf(line, "edge", BLUE);
  assert.deepEqual([second.start, second.moves, others], [4, ["e"], []]); // d lost 0.1 alone: an Inaccuracy
  assert.equal(judge("x", { at: second }), "best");
  assert.equal(judge("p", { at: second, win: 0.65, visits: DEPTH }), "accepted 0.050"); // 0.7 before it, not 0.8
});

// By edge, Blue's turn 3 starts with a mistake: d lost 0.3. The engine's best turn there is x y
const byEdge = (moves = ["a", "b", "c", "d", "e"]) => momentsOf(reviewed(moves, [0.8, 0.8, 0.8, 0.8, 0.5, 0.5]), "edge", BLUE)[0];
/** That mistake with another analysis of its start. */
const byEdgeFrom = (a: Partial<Analysis<string>>) => ({ ...byEdge(), analysis: { ...byEdge().analysis, ...a } });
const FALLS = { win: 0.6, visits: DEPTH }; // alone, the try loses 0.2

test("by edge, each move of the engine's best turn is the best one at the turn's start, with no search", () => {
  for (const at of [byEdge(), byEdge(["a", "b", "c", "d", "pass"])]) { // also where the game's turn went on with a pass
    assert.deepEqual([at.start, at.moves, at.best], [3, ["d"], ["x"]]);
    for (const [move, verdict] of [["x", "best"], ["y", OTHER]])
      assert.deepEqual([judge(move, { at }), judge(move, { at, ...FALLS })], [verdict, verdict]);
    assert.equal(judge("p", { at, ...FALLS }), "refused 0.200");
  }
  assert.equal(judge("y", { at: { ...byEdge(), moves: ["y"] } }), "game"); // the game's own move stays refused
});

test("by edge, the best turn's second move that is the first one's mirror image is the best one, not the turn's other move", () => {
  const [x, y] = analysis(0.8, ["x y", "y x"]).candidates, at = byEdgeFrom({ candidates: [x, { ...y, twinOf: "x" }] });
  assert.equal(judge("y", { at, ...FALLS }), "best");
  assert.equal(judge("y", { at: byEdgeFrom({ candidates: [x, y] }), ...FALLS }), OTHER); // no twin
});

test("by edge, the best turn's second move is judged alone where it does not start that turn", () => {
  assert.equal(judge("y", { at: byEdgeFrom({ candidates: analysis(0.8, ["x"]).candidates }), ...FALLS }), "refused 0.200"); // a best turn of one move
  assert.equal(judge("y", { at: byEdgeFrom({ visits: 255 }), ...FALLS }), null); // a start with too few visits for a label
  assert.equal(judge("y", { at: byEdge(), after: position(4, true, [1, 3]) }), "refused 0.800"); // it ends the game
  const [second] = momentsOf(line, "edge", BLUE), [first] = momentsOf(reviewed(["a"], [0.8, 0.5]), "edge", BLUE);
  assert.deepEqual([second.start, first.start], [4, 0]);
  assert.equal(judge("y", { at: second, win: 0.5, visits: DEPTH }), "refused 0.200"); // the turn's second move
  assert.equal(judge("y", { at: first, ...FALLS }), "refused 0.200"); // the first turn has one move
});

test("by edge, the book judges the best turn's second move between two of its positions, as its label", () => {
  const at = byEdgeFrom({ book: true });
  assert.equal(judge("y", { at }), null); // whether the book has the position after it is not known yet
  assert.equal(judge("y", { at, win: 0.6, book: true }), "refused 0.200");
  assert.equal(judge("y", { at, win: 0.6 }), OTHER); // it leaves the book
});

test("the rules say when a try is whole: the other side moves, or the game is over", () => {
  assert.equal(turnDone(moment, position(4)), false); // Blue has a second edge to play
  assert.equal(turnDone(moment, position(5)), true);
  assert.equal(turnDone(moment, position(4, true)), true); // the first edge ended the game
  const [edge] = momentsOf(line, "edge", BLUE);
  assert.equal(turnDone(edge, position(4)), true); // by edge, one edge is a try
});

// --- The steps ---------------------------------------------------------------------------------------------------------
type State = LearnState<Words>;
type Event = LearnEvent<Words>;
const run = (s: State, ...events: Event[]) => events.reduce((at, e) => learnAfter(at, e), s);
const three = momentsOf(blueprints, "turn", BLUE).slice(0, 3); // each a turn of two moves of Blue's
const start = learnStart(three);
const first: Event = { type: "play", after: position(24) }, second: Event = { type: "play", after: position(25) };
const engine = (now: "off" | "waiting" | "running"): Event => ({ type: "engine", now });
const judged = (verdict: Verdict | "deeper"): Event => ({ type: "judged", verdict });
const accepted: Verdict = { kind: "accepted", loss: 0.012, label: "excellent" };
const refused: Verdict = { kind: "refused", loss: 0.123, label: "mistake" };
const hint: Event = { type: "hint", hint: "map" }, start2: Event = { type: "hint", hint: "start" }, drawn: Event = { type: "line" };
const [back, leave, solution, skip, next, again] =
  (["back", "leave", "solution", "skip", "next", "again"] as const).map((type): Event => ({ type }));

/** Each step of the design's table (item 3), as a player reaches it. */
const REACHED: Record<LearnStep, State> = {
  none: learnStart<Words>([]),
  find: start,
  first: run(start, first),
  waiting: run(start, first, second),
  evaluating: run(start, first, second, engine("running")),
  deeper: run(start, first, second, engine("running"), judged("deeper")),
  off: run(start, first, second, engine("off")),
  refused: run(start, first, second, judged(refused)),
  game: run(start, first, second, judged({ kind: "game" })),
  accepted: run(start, first, second, judged(accepted)),
  best: run(start, first, second, judged({ kind: "best" })),
  solution: run(start, solution),
  elsewhere: run(start, leave),
  end: run(start, skip, skip, skip),
};

test("each step of the design's table is reached", () => {
  for (const [step, s] of Object.entries(REACHED)) assert.equal(s.step, step);
});

test("a step takes the events of its buttons, and any other event changes nothing", () => {
  // What each event leads to, by step. An event that is not listed for a step must give the same state back.
  const TRIED = { best: "best", game: "game", accepted: "accepted", refused: "refused" };
  const ENGINE = { off: "off", waiting: "waiting", running: "evaluating" };
  const LEADS: Record<LearnStep, Record<string, LearnStep>> = {
    none: {}, end: { again: "find" }, elsewhere: { back: "find" },
    find: { first: "first", second: "waiting", hint: "find", solution: "solution", skip: "find", leave: "elsewhere" },
    refused: { first: "first", second: "waiting", hint: "refused", line: "refused", solution: "solution", skip: "find", leave: "elsewhere" },
    game: { first: "first", second: "waiting", hint: "game", solution: "solution", skip: "find", leave: "elsewhere" },
    first: { first: "first", second: "waiting", back: "find", leave: "elsewhere" },
    waiting: { ...ENGINE, ...TRIED, deeper: "waiting", back: "find", leave: "elsewhere" },
    evaluating: { ...ENGINE, ...TRIED, deeper: "deeper", back: "find", leave: "elsewhere" },
    deeper: { ...ENGINE, running: "deeper", ...TRIED, back: "find", leave: "elsewhere" },
    off: { ...ENGINE, ...TRIED, deeper: "off", back: "find", leave: "elsewhere", solution: "solution", skip: "find" },
    accepted: { next: "find", line: "accepted" }, best: { next: "find", line: "best" }, solution: { next: "find", line: "solution" },
  } as Record<LearnStep, Record<string, LearnStep>>;
  const EVENTS: Record<string, Event> = {
    first, second, back, leave, solution, skip, next, again, hint, line: drawn, off: engine("off"), waiting: engine("waiting"),
    running: engine("running"), best: judged({ kind: "best" }), game: judged({ kind: "game" }), accepted: judged(accepted),
    refused: judged(refused), deeper: judged("deeper"),
  };
  for (const [step, s] of Object.entries(REACHED) as [LearnStep, State][]) {
    for (const [name, event] of Object.entries(EVENTS)) {
      const to = LEADS[step][name], after = learnAfter(s, event);
      if (to) assert.equal(after.step, to, `${name} at ${step}`);
      else assert.equal(after, s, `${name} at ${step} changes nothing`);
    }
  }
});

test("solved, solution shown and skipped count apart, and the end keeps them", () => {
  const solve: Event[] = [first, second, judged(accepted)];
  const s = run(start, ...solve, next, solution, next, skip);
  assert.deepEqual([s.step, learnCounts(s)], ["end", { solved: 1, shown: 1, skipped: 1 }]);
  assert.deepEqual(s.outcomes, ["solved", "shown", "skipped"]);
  assert.deepEqual(learnCounts(run(start, first, second, judged({ kind: "best" }))), { solved: 1, shown: 0, skipped: 0 });
  // A refused try, a try left and a hint give the moment no outcome
  const open = run(start, hint, first, second, judged(refused), first, back, leave, back);
  assert.deepEqual(learnCounts(open), { solved: 0, shown: 0, skipped: 0 });
});

test("the moments come one after the other, and the last one leads to the end", () => {
  const s = run(start, solution, next);
  assert.deepEqual([s.at, s.step], [1, "find"]);
  assert.deepEqual([run(s, skip).at, run(s, skip).step], [2, "find"]);
  assert.equal(run(s, skip, solution).step, "solution"); // the last moment's solution shows before the end
  assert.equal(run(s, skip, solution, next).step, "end");
});

test("start again clears the outcomes, the tries and the hints", () => {
  const s = run(start, hint, first, second, judged(refused), skip, skip, skip);
  assert.deepEqual([s.tries, s.hintsShown], [1, 1]);
  assert.deepEqual(run(s, again), start);
});

test("a verdict shows until the next step, and only a try with a verdict counts as a try", () => {
  const s = run(start, first, second, judged(refused));
  assert.deepEqual([s.verdict, s.tries], [refused, 1]);
  assert.deepEqual([run(s, first).verdict, run(s, first).tries], [undefined, 1]);
  assert.equal(run(s, first, second, back).tries, 1);
  assert.equal(run(s, first, second, leave).tries, 1);
  assert.equal(run(s, first, second, judged(accepted)).tries, 2);
  assert.equal(run(s, leave, back).verdict, undefined);
});

test("the first look comes once for a try, also when the engine stops and starts again after it", () => {
  const looked = REACHED.deeper;
  assert.equal(looked.looked, true);
  assert.equal(run(looked, engine("off"), engine("waiting"), engine("running")).step, "deeper");
  // The look's answer can come once the search has stopped: the look is taken, and the card keeps its state
  for (const now of ["off", "waiting"] as const) {
    const stopped = run(REACHED.evaluating, engine(now), judged("deeper"));
    assert.deepEqual([stopped.step, stopped.looked, run(stopped, engine("running")).step], [now, true, "deeper"]);
  }
  const other = run(looked, back, first, second, engine("running")); // another try has a first look of its own
  assert.deepEqual([other.step, other.looked], ["evaluating", false]);
  assert.equal(run(looked, judged(refused), first, second, engine("running")).step, "evaluating");
});

test("the hints come one at a time, each once, and each moment starts with none", () => {
  const s = run(start, hint);
  assert.deepEqual([s.hints, s.hintsShown], [["map"], 1]);
  assert.deepEqual([run(s, start2).hints, run(s, start2).hintsShown], [["map", "start"], 2]);
  assert.equal(run(s, hint), s, "a hint that shows is not given again");
  assert.deepEqual(run(s, first, second, judged(refused)).hints, ["map"]); // a refused try keeps the hints that show
  assert.deepEqual(run(s, leave, back).hints, ["map"]);
  assert.deepEqual([run(s, skip).hints, run(s, skip, hint).hintsShown], [[], 2]);
});

test("a hint that cannot come gives its place to the next one, in each step of an open moment", () => {
  const lost: Event = { type: "lost", hint: "map", instead: "start" };
  const s = run(start, hint, lost);
  assert.deepEqual([s.hints, s.hintsShown, s.asked], [["start"], 1, "hint"]);
  assert.deepEqual(run(start, hint, start2, lost).hints, ["start"]);
  assert.deepEqual(run(start, hint, { ...lost, instead: null }).hints, [], "a game with no other hint");
  assert.deepEqual(run(start, hint, first, second, engine("running"), lost).hints, ["start"]);
  assert.deepEqual(run(start, hint, leave, lost, back).hints, ["start"]);
  for (const at of [start, run(start, start2), run(start, hint, solution)]) assert.equal(run(at, lost), at);
});

test("the card keeps what the player asked for, a hint or the step's line, until the next step", () => {
  const s = REACHED.refused;
  assert.equal(s.asked, undefined);
  assert.equal(run(s, hint).asked, "hint");
  assert.equal(run(s, hint, drawn).asked, "line", "the line takes the hint's place");
  assert.equal(run(s, drawn, hint).asked, "hint", "and a hint the line's");
  assert.equal(run(s, drawn, drawn).asked, undefined, "the button again hides the line");
  assert.equal(run(s, drawn).verdict, s.verdict);
  for (const event of [first, solution, skip, leave]) assert.equal(run(s, drawn, event).asked, undefined, event.type);
  assert.equal(run(REACHED.accepted, drawn, next).asked, undefined);
});

// --- What the hint of the best turn's start points at, and the answer to a turn ------------------------------------------
const at = (moves: string, best: string): Moment<Words> => ({ ...three[0], moves: moves.split(" "), best: best.split(" ") });
const choice = (line: string) => analysis(0.5, [line]);

test("the hint points at the best turn's first move, or at its other one where the game's turn has the first", () => {
  assert.deepEqual(bestStart(twos, at("d e", "x y")), { move: "x", before: [], right: null });
  assert.deepEqual(bestStart(twos, at("d e", "x d")), { move: "x", before: [], right: null }, "the game's turn lacks x");
  // The game's first move is right: the first choice of the search after it, else the best turn's second move
  assert.deepEqual(bestStart(twos, at("d e", "d y"), choice("z r")), { move: "z", before: ["d"], right: 0 });
  assert.deepEqual(bestStart(twos, at("d e", "d y")), { move: "y", before: ["d"], right: 0 });
  // Its second move is the best turn's first
  assert.deepEqual(bestStart(twos, at("e d", "d y"), choice("z")), { move: "y", before: ["d"], right: 1 });
  // An edge, and a best turn of one move
  assert.deepEqual(bestStart(twos, at("d", "x")), { move: "x", before: [], right: null });
  assert.deepEqual(bestStart(twos, at("d e", "d")), { move: "d", before: [], right: null }, "nothing else is known");
  // The game's first move is the best one under another name (Blueprints' twins by position). A mirror image is not it
  const twin = (samePosition?: true): Moment<Words> => ({ ...at("d e", "x y"), analysis: { ...choice("x y"),
    candidates: [...choice("x y").candidates, { edge: "d", visits: 512, blueWin: 0.5, twinOf: "x", samePosition }] } });
  assert.deepEqual(bestStart(twos, twin(true), choice("z r")), { move: "z", before: ["d"], right: 0 });
  assert.deepEqual(bestStart(twos, twin(true)), { move: "y", before: ["d"], right: 0 });
  assert.deepEqual(bestStart(twos, twin()), { move: "x", before: [], right: null });
});

test("the answer to a turn is the enemy's next turn from the engine's line, and no more", () => {
  const movers = (...who: Player[]) => (n: number) => who.slice(0, n), turn = movers(0, 0, 1, 1, 0, 0);
  assert.deepEqual(withAnswer(0, ["a", "b"], choice("r s x y"), turn), { line: ["a", "b", "r", "s"], answer: ["r", "s"] });
  // By edge, after the turn's first one: the player's own second edge comes before the answer
  assert.deepEqual(withAnswer(0, ["a"], choice("b r s x"), turn), { line: ["a", "b", "r", "s"], answer: ["r", "s"] });
  assert.deepEqual(withAnswer(0, ["a"], choice("b"), turn), { line: ["a"], answer: [] }, "the line stops before the enemy's turn");
  assert.deepEqual(withAnswer(0, ["a", "b"], choice("r"), turn), { line: ["a", "b", "r"], answer: ["r"] });
  assert.deepEqual(withAnswer(0, ["a", "b"], undefined, turn), { line: ["a", "b"], answer: [] }, "the game ends there");
  // As far as the search trusts the line
  const thin = choice("r s");
  Object.assign(thin.candidates[0], { lineVisits: [300, 3] });
  assert.deepEqual(withAnswer(0, ["a", "b"], thin, turn).answer, ["r"]);
});

test("a moment is open until it has an outcome: solved, its solution shown, or skipped", () => {
  const [one, two] = start.moments;
  for (const s of [start, REACHED.deeper, run(start, first, second, judged(refused)), run(start, { type: "leave" })])
    assert.equal(momentOpen(s), one);
  assert.equal(momentOpen(run(start, first, second, judged({ kind: "best" }))), null);
  assert.equal(momentOpen(run(start, { type: "solution" })), null);
  assert.equal(momentOpen(run(start, { type: "solution" }, { type: "next" })), two);
  assert.equal(momentOpen(run(start, skip)), two);
  assert.equal(momentOpen(start.moments.reduce(s => run(s, skip), start)), null); // the end
  assert.equal(momentOpen(learnStart([])), null);
});

test("a turn of one move, and a first edge that ends the game, wait for no second edge", () => {
  const [opening] = momentsOf(reviewed(["a"], [0.8, 0.5]), "turn", BLUE);
  assert.equal(run(learnStart([opening]), { type: "play", after: position(1) }).step, "waiting");
  assert.equal(run(start, { type: "play", after: position(24, true) }).step, "waiting");
  assert.equal(run(learnStart(momentsOf(line, "edge", BLUE)), { type: "play", after: position(4) }).step, "waiting");
});

test("the bar of a try's search fills toward the next look", () => {
  // The first look: 10 seconds and 256 visits, whichever is further from its end
  assert.equal(lookProgress(0, 0, 512, false), 0);
  assert.equal(lookProgress(5, 256, 1024, false), 0.5);
  assert.equal(lookProgress(10, 128, 1024, false), 0.5);
  // The review's depth gives the verdict sooner on a fast machine
  assert.equal(lookProgress(1, 384, 512, false), 0.75);
  // The second look: 30 seconds
  assert.equal(lookProgress(15, 256, 1024, true), 0.5);
  // A slow search goes on past the seconds until it has the visits, and the bar never passes its end
  assert.equal(lookProgress(60, 192, 512, true), 0.75);
  assert.equal(lookProgress(60, 900, 512, true), 1);
});
