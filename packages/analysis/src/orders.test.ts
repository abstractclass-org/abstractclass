// Checks the rules' answers on a turn's other order (orders.ts; docs/design/29-shared-packages.md, item 9), through the
// analysis of a game (analysis.svelte.ts): the game's turns as it loads, a variation's turn, and a try in learning from
// mistakes. The test game's turns are Enclosure's, and its other order gives the same position, at a score that the test
// sets. Run: npm test.
import { test } from "node:test";
import assert from "node:assert/strict";
import "./testing/svelteModules.ts";
import { EngineError, WorkerFailed } from "@abstractclass/engine/channel.ts";
import type { EnginePool } from "@abstractclass/engine/pool.ts";
import type { PositionQuery } from "@abstractclass/engine/protocol.ts";
import { memoryDb } from "@abstractclass/storage/memoryDb.ts";
import { SWEEP_VISITS, analysisKey, cachePut } from "./cache.ts";
import type { Game, PositionInfo } from "./game.ts";
import { momentsOf } from "./learn.ts";
import { isSameTurn, review } from "./model.ts";
import { wordFields, words, type Words } from "./testing/game.ts";
import { fakePool, turns } from "./testing/pool.ts";
import { moverOf, turnFromCount } from "./turns.ts";

memoryDb();

const { GameAnalysis } = await import("./analysis.svelte.ts");

/** Turns of two moves with no rule for the other order: the same moves in either order are the same turn. */
const plain: Game<Words> = { ...words, turn: turnFromCount };
/** The same turns, where only the rules know whether the other order gives the same score. */
type Known = PositionInfo & { either?: string[] };
const swaps: Game<Words> = {
  ...plain,
  turnKey: (moves, before: Known) => (before.either?.includes(moves.join(" ")) ? moves.toSorted() : moves).join(" "),
  otherOrder: (moves, before: Known) => (moves.length < 2 || before.either?.includes(moves.join(" ")) ? null : moves.toReversed()),
  settleOrder: (before: Known, moves, after, other): Known => (String(after.scores) === String(other.scores)
    ? { ...before, either: [...(before.either ?? []), moves.join(" "), moves.toReversed().join(" ")] } : before),
};

/** The same turns, where an order that gives the mover the better margin is as good as the other (asGoodTurn). */
type Scored = Known & { good?: string[] };
const scored: Game<Words> = {
  ...swaps,
  settleOrder: (before: Scored, moves, after, other): Scored => {
    const margin = (p: PositionInfo) => p.scores[before.player] - p.scores[1 - before.player];
    const good = [...(margin(after) >= margin(other) ? [moves.join(" ")] : []),
                  ...(margin(other) >= margin(after) ? [moves.toReversed().join(" ")] : [])];
    return { ...swaps.settleOrder!(before, moves, after, other), good: [...(before.good ?? []), ...good] } as Scored;
  },
  asGoodTurn: (moves, other, before: Scored) => moves.join(" ") === other.toReversed().join(" ") && !!before.good?.includes(moves.join(" ")),
};

/** Blue's a, Red's b c, Blue's d e. Red's turn loses 0.03 of win chance by the searches, and the engine's best turn
 *  there is `best`. */
const GAME = ["a", "b", "c", "d", "e"], WINS = [0.5, 0.5, 0.5, 0.53, 0.53, 0.53];
/** What the rules do at a line: Blue's score there, or the error that they throw. */
type Lines = Record<string, number | Error>;
let games = 0;

async function loaded({ game = swaps, lines = {}, best = "c b", held }:
                      { game?: Game<Words>; lines?: Lines; best?: string; held?: Promise<void> } = {}) {
  const id = `orders-${++games}`, asked: string[] = [], { pool } = fakePool();
  Object.assign(pool, { search: id, model: { sha256: "m" }, rules: { describeGame: async (q: PositionQuery, from = 0) => {
    const line = q.moves.join(" "), at = lines[line];
    asked.push(line);
    if (asked.length > 1) await held; // the game itself is described at once
    if (at instanceof Error) throw at;
    return { reply: { positions: Array.from({ length: q.moves.length + 1 - from }, (_, j) => ({ ...wordFields(from + j),
      mover: moverOf(from + j).player, scores: [lines[q.moves.slice(0, from + j).join(" ")] ?? 0, 0] })) } };
  } } });
  for (const [i, blueWin] of WINS.entries()) {
    const line = i === 1 ? best.split(" ") : ["z"];
    await cachePut(analysisKey(id, "m", GAME.slice(0, i), SWEEP_VISITS),
                   { blueWin, visits: SWEEP_VISITS, lead: 0, candidates: [{ edge: line[0], visits: SWEEP_VISITS, blueWin, lead: 0, line }] });
  }
  const g = new GameAnalysis(game, pool as unknown as EnginePool, GAME, id), started = g.start();
  const labels = async () => {
    await started;
    await g.fromStore(id, "m");
    const R = review(game, g.data({ blue: "Blue", red: "Red" })!, "lead", 0);
    return { R, turn: R.turnOf[1].label };
  };
  return { g, asked, started, labels };
}

test("the engine's turn in the other order is Best only where the rules give it the played turn's score", async () => {
  const same = await loaded();
  assert.equal((await same.labels()).turn, "best");
  // Each whole turn asks once, after the game itself. Blue's first turn has one move and asks nothing
  assert.deepEqual(same.asked, ["a b c d e", "a c b", "a b c e d"]);
  assert.notEqual((await (await loaded({ lines: { "a c b": 5 } })).labels()).turn, "best");
});

test("the engine's position with more points than its order is Best, by turn and by edge, and with fewer it is not", async () => {
  // Blue's points after the engine's order. Red played the other one, at 0 to 0
  for (const [points, best] of [[5, true], [0, true], [-5, false]] as const) {
    const { asked, labels } = await loaded({ game: scored, lines: { "a c b": points } }), { R, turn } = await labels();
    assert.equal(turn === "best", best, `${points}: ${turn}`);
    assert.equal(R.turnOf[1].edges.every(e => e.label === "best"), best, `${points}: ${R.turnOf[1].edges.map(e => e.label)}`);
    assert.deepEqual(asked, ["a b c d e", "a c b", "a b c e d"]); // the questions of the same turn, and no other
  }
  const refused = await loaded({ game: scored, lines: { "a c b": new EngineError({ id: "g", error: "illegal move" }) } });
  assert.notEqual((await refused.labels()).turn, "best");
});

test("an order that the rules refuse, or fail at, stays not known, and the game loads", async () => {
  for (const error of [new EngineError({ id: "g", error: "illegal move" }), new Error("RuntimeError: unreachable")]) {
    const { g, labels } = await loaded({ lines: { "a c b": error } }), { turn } = await labels();
    assert.deepEqual([g.rulesReady, g.error], [true, ""], error.message);
    assert.notEqual(turn, "best", error.message);
    // The other turn's answer came
    assert.ok(isSameTurn(swaps, ["d", "e"], ["e", "d"], g.positions[3]));
  }
});

test("a rules worker that fails as a whole at a question fails the load", async () => {
  const { g, started } = await loaded({ lines: { "a c b": new WorkerFailed("out of memory") } });
  await started;
  assert.equal(g.rulesReady, false);
  assert.match(g.error!, /out of memory/);
});

test("the questions go out together, and no label shows before their answers", async () => {
  let release = () => {};
  const { g, asked, started } = await loaded({ held: new Promise(resolve => (release = resolve)) });
  await turns();
  assert.equal(asked.length, 3);
  assert.deepEqual([g.rulesReady, g.data({ blue: "Blue", red: "Red" })], [false, null]);
  release();
  await started;
  assert.equal(g.rulesReady, true);
});

test("a variation's turn asks once, with its second move, from a position of the game and from its own", async () => {
  const { g, asked, started } = await loaded({ lines: { "a x y q p": 3 } });
  await started;
  asked.length = 0;
  const same = (path: string[], turn: string[]) => isSameTurn(swaps, turn, turn.toReversed(), g.positionAt(path)!);
  await g.addLine(["a", "x"], false);
  assert.deepEqual(asked, ["a x"]);
  await g.addLine(["a", "x", "y"], false);
  assert.deepEqual(asked.splice(0), ["a x", "a x y", "a y x"]);
  assert.ok(same(["a"], ["x", "y"]));
  assert.ok(same(["a"], ["b", "c"])); // the game's turn from there keeps its answer
  // The same turn in its other order is known now. The next turn starts on an added position, at another score
  await g.addLine(["a", "y", "x"], false);
  await g.addLine(["a", "x", "y", "p", "q"], false);
  assert.deepEqual(asked.splice(0), ["a y x", "a x y p q", "a x y q p"]);
  assert.ok(!same(["a", "x", "y"], ["p", "q"]));
  // A whole turn at once, from a position of the game and from a variation's
  await g.addLine(["a", "r", "s"], false);
  await g.addLine(["a", "r", "s", "t", "u"], false);
  assert.deepEqual(asked, ["a r s", "a s r", "a r s t u", "a r s u t"]);
  assert.ok(same(["a"], ["r", "s"]) && same(["a"], ["x", "y"]) && same(["a", "r", "s"], ["t", "u"]));
});

test("a new analysis takes the answers with the variations of the old one (takeFrom)", async () => {
  const { g: old, started } = await loaded(), { g, asked, started: again } = await loaded();
  await Promise.all([started, again]);
  await old.addLine(["a", "x", "y", "p", "q"], false);
  asked.length = 0;
  await g.takeFrom(old);
  assert.ok(isSameTurn(swaps, ["x", "y"], ["y", "x"], g.positionAt(["a"])!)); // a position of the game
  assert.ok(isSameTurn(swaps, ["p", "q"], ["q", "p"], g.positionAt(["a", "x", "y"])!)); // a variation's
  assert.deepEqual(asked, []);
});

test("two lines added at once keep each turn's answer, on a position that the other line added too", async () => {
  const { g, started } = await loaded();
  await started;
  await Promise.all([g.addLine(["a", "x", "y"], false), g.addLine(["a", "x", "y", "p", "q"], false)]);
  assert.ok(isSameTurn(swaps, ["x", "y"], ["y", "x"], g.positionAt(["a"])!));
  assert.ok(isSameTurn(swaps, ["p", "q"], ["q", "p"], g.positionAt(["a", "x", "y"])!));
});

test("a try in the other order of the engine's turn, or of the game's, has its verdict with no search", async () => {
  const { g, labels } = await loaded({ best: "x y" }), { R } = await labels();
  const moment = momentsOf({ ...R, turns: R.turns.map(t => ({ ...t, label: "mistake" as const })) }, "turn", 1)[0];
  assert.deepEqual([moment.start, moment.best], [1, ["x", "y"]]);
  for (const [line, kind] of [["y x", "best"], ["c b", "game"]]) {
    g.openMoment({ ...moment });
    const verdicts: unknown[] = [], [m, n] = line.split(" ");
    const tell = (e: { type: string; verdict?: unknown }) => { if (e.type === "judged") verdicts.push(e.verdict); };
    await g.playTry(["a", m], tell);
    await g.playTry(["a", m, n], tell);
    assert.deepEqual(verdicts, [{ kind }], line);
  }
});

test("a try with more points than the engine's order is Best with no search, and one with more than the game's is searched", async () => {
  // Red's tries: the other order of the engine's turn x y, then of the game's turn b c. Blue's points after each order
  for (const [line, lines, kinds] of [["y x", { "a x y": 5 }, ["best"]], ["y x", { "a y x": 5 }, []],
                                      ["c b", { "a b c": 5 }, []], ["c b", {}, ["game"]]] as [string, Lines, string[]][]) {
    const { g, labels } = await loaded({ game: scored, best: "x y", lines }), { R } = await labels();
    const [moment] = momentsOf({ ...R, turns: R.turns.map(t => ({ ...t, label: "mistake" as const })) }, "turn", 1);
    g.openMoment({ ...moment });
    const verdicts: string[] = [], [m, n] = line.split(" ");
    const tell = (e: { type: string; verdict?: unknown }) => { if (e.type === "judged") verdicts.push((e.verdict as { kind: string }).kind); };
    await g.playTry(["a", m], tell);
    await g.playTry(["a", m, n], tell);
    assert.deepEqual(verdicts, kinds, `${line} ${JSON.stringify(lines)}`);
  }
});

test("a game that gives no other order asks the rules nothing more", async () => {
  const { g, asked, labels } = await loaded({ game: plain });
  assert.equal((await labels()).turn, "best"); // the same moves in either order
  await g.addLine(["a", "x", "y"], false);
  assert.deepEqual(asked, ["a b c d e", "a x y"]);
});
