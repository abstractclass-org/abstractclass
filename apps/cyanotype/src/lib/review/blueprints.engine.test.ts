import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { nodeEngine } from "@abstractclass/engine/node-engine.mjs";
import { engineTests } from "@abstractclass/engine/testing/engineTests.ts";
import { checkCaptures } from "../game/check.ts";
import { parseRecord } from "../game/record.ts";
import { isSameTurn, review, type Analysis } from "@abstractclass/analysis/model.ts";
import { ordersOf, settled } from "@abstractclass/analysis/orders.ts";
import { afterKey, blueprints, endingText, playedText, settleOrder, turnKey, type ReviewData } from "./blueprints.ts";
import type { DescribeReply, GamePosition } from "../board/described.ts";
import type { Move } from "../game/notation.ts";
import { enginePosition, STANDARD_START } from "../game/position.ts";

// Blueprints' game (blueprints.ts) on the review's test game, a game of StampDuty against itself
// (fixtures/stampduty.txt, scripts/selfplay.mjs), through the engine's describe_game, the request that the review's
// analysis sends: each move with what it did, and the record's capture marks confirmed by it. The engine runs on the
// CPU in Node from the site's static/engine: without its files, these tests fail (engineTests.ts).
const app = join(import.meta.dirname, "..", "..", "..");
const text = readFileSync(join(import.meta.dirname, "fixtures", "stampduty.txt"), "utf8");
const { engineTest } = engineTests(app);

/** The review's data of the game of `moves` from the engine's positions, with no analysis, and the engine's fields of
 *  each position. */
function reviewDataOf(call: Awaited<ReturnType<typeof nodeEngine>>["call"], moves: string[]) {
  const fields: GamePosition[] = call({ id: "g", action: "describe_game", moves }).positions;
  const positions = fields.map(blueprints.position);
  const played = moves.map((m, i) => blueprints.played(m, fields[i], fields[i + 1]));
  const [blue, red] = positions.at(-1)!.scores;
  const data: ReviewData = { players: { blue: "Blue", red: "Red" }, result: { blue, red }, moves: played, positions, analysis: [] };
  return { fields, data };
}

engineTest("the review's game reads each move of a game of StampDuty from the engine", async () => {
  const { call } = await nodeEngine(app);
  const record = parseRecord(text);
  const { fields, data } = reviewDataOf(call, record.moves), { positions, moves: played } = data;
  assert.equal(fields.length, record.moves.length + 1);
  // Every capture mark of the record is the engine's: the record writes each move as the move list does.
  const effects = played.map(p => ({ captured: Object.keys(p.did.captured).length, points: p.did.points }));
  assert.equal(checkCaptures(record, effects).problem, null);
  const words = text.slice(text.indexOf("\n\n")).split(/\s+/).filter(w => w && !/^\d+\.$/.test(w)).slice(0, -1);
  assert.deepEqual(played.map(playedText), words);
  // The players alternate as Enclosure's turns: one move, then two a turn.
  played.forEach((p, i) => assert.equal(p.player, positions[i].player, `move ${i + 1}`));
  // The game ends at its 120th move, with the record's result.
  assert.equal(positions.at(-1)!.over, true);
  const { blue, red } = data.result;
  const margin = Math.abs(blue - red).toLocaleString("en");
  assert.equal(endingText(data), `${blue > red ? "Blue" : "Red"} won by ${margin}`);
  assert.equal(record.result, `${blue > red ? "b" : "r"}+${Math.abs(blue - red)}`);
});

engineTest("each position of an unfinished game says that it is not over, and the review judges its end by its search", async () => {
  const { call } = await nodeEngine(app);
  // The game is the test game to the end of turn 20 (move 39), as in the review's stored test game
  // (cyanotype-review.json).
  const { data } = reviewDataOf(call, parseRecord(text).moves.slice(0, 39)), n = data.moves.length;
  // Every position says whether the game has ended there. The analysis searches the end where it says "not over"
  // (passCount), and the review judges the last move from that search.
  data.positions.forEach((p, i) => assert.equal(p.over, false, `position ${i}`));
  const analysis = data.positions.map((_, i) => ({ blueWin: i === n ? 0.3 : 0.5, visits: 100, candidates: [] }));
  const r = review(blueprints, { ...data, analysis });
  assert.equal(r.blueWin.at(-1), 0.3, "the end's win chance is its search's, not the scores as a result");
  assert.equal(endingText(data), "Unfinished after move 39");
});

engineTest("the key of the position after a move (afterKey) groups the legal moves as the engine's positions after them", async () => {
  const { call } = await nodeEngine(app);
  const moves = parseRecord(text).moves;
  const sorted = (o: object) => Object.entries(o).sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0));
  // The start, where blueprints 1 and 3 are equal, and the position after 83 moves, where two edits give one hand
  // (twins.test.ts). Each legal move's position after it, from the engine's describe, against its key.
  for (const [n, pair] of [[0, ["1@-1,-4", "3@-1,-4"]], [83, ["1:0,0>1:2,-1", "1:1,0>1:-1,1"]]] as const) {
    const before = moves.slice(0, n), d: DescribeReply = call({ id: "d", action: "describe", moves: before });
    const position = blueprints.position(d as never);
    const site = new Map<string, string>(), engine = new Map<string, string>();
    for (const m of d.legal) {
      const a: DescribeReply = call({ id: "d", action: "describe", moves: [...before, m] });
      const after = JSON.stringify([sorted(a.cells), a.blueprints.map(h => h.map(sorted)), a.scores, a.mover, a.movesLeft]);
      const key = afterKey(blueprints.parseMove(m), position);
      // One key for one position after, both ways
      assert.equal(site.get(key) ?? after, after, `${n} moves, ${m}: its key is another position's`);
      assert.equal(engine.get(after) ?? key, key, `${n} moves, ${m}: its position has another key`);
      site.set(key, after);
      engine.set(after, key);
    }
    assert.ok(site.size < d.legal.length, `${n} moves: two legal moves give one position`);
    assert.equal(afterKey(blueprints.parseMove(pair[0]), position), afterKey(blueprints.parseMove(pair[1]), position));
  }
});

engineTest("the engine's two placements in the other order are Best where the rules give them its score or more", async () => {
  const { call } = await nodeEngine(app);
  const moves = parseRecord(text).moves;
  // Turns of the test game that play the engine's best turn of its stored review (cyanotype-whole-review.json) in the
  // other order. Both orders give one position, by the engine's rules. `gain`: the mover's points as played less those
  // of the engine's order. Each turn places a star, so the rules are asked for the other order (orders.ts), as
  // GameAnalysis asks them.
  for (const [number, best, gain] of [[25, ["2@-13,-3", "2@7,1"], 0], [26, ["2@10,2", "2@9,-5"], 4],
                                      [33, ["2@-5,-6", "2@13,14"], -4]] as const) {
    const n = 2 * number - 3, turn = `turn ${number}`;
    assert.deepEqual(moves.slice(n, n + 2), best.toReversed(), turn);
    const { data, fields } = reviewDataOf(call, moves.slice(0, n + 2));
    const other = reviewDataOf(call, [...moves.slice(0, n), ...best]).fields.at(-1)!, after = fields.at(-1)!;
    assert.deepEqual([after.cells, after.blueprints], [other.cells, other.blueprints], `${turn}: one position`);
    const mover = data.positions[n].player;
    assert.equal(after.scores[mover] - other.scores[mover], gain, `${turn}: the mover's points`);
    assert.equal(after.scores[1 - mover], other.scores[1 - mover], `${turn}: the opponent's points`);
    // The played turn loses 3% by the searches: Best only as a turn as good as the engine's by the rules
    const asked: string[][] = [];
    data.positions = settled(data.positions, await ordersOf(blueprints, data.moves, data.positions, async (at, turn) => {
      if (at === n) asked.push(turn);
      const reply = call({ id: "o", action: "describe_game", moves: [...moves.slice(0, at), ...turn], from: at + 2 });
      if (reply.error) throw new Error(reply.error); // an illegal order: not known
      return blueprints.position(reply.positions[0]);
    }));
    assert.deepEqual(asked, [best], turn);
    const line = best.map(blueprints.parseMove);
    const at = (loss: number, candidates: Analysis<Move>["candidates"] = []): Analysis<Move> =>
      ({ blueWin: mover === 0 ? 0.5 - loss : 0.5 + loss, visits: 512, lead: 0, candidates });
    data.analysis = data.positions.map((_, i) =>
      at(i > n ? 0.03 : 0, i === n ? [{ edge: line[0], visits: 500, blueWin: 0.5, lead: 0, line }] : []));
    const r = review(blueprints, data), t = r.turnOf[n];
    assert.equal(t.label === "best", gain >= 0, `${turn}, by turn: ${t.label}`);
    assert.ok(t.edges.every(e => (e.label === "best") === gain >= 0), `${turn}, by move: ${t.edges.map(e => e.label)}`);
  }
});

engineTest("two placements that fill the hexes of two others, cut in another way, are another turn at another score", async () => {
  const { call } = await nodeEngine(app);
  // Blue's blueprints are three rows: 1 (3 cells) then 2 (11 cells) fill the hexes of 3 (7 cells) placed twice, with the
  // same kinds. Four stars of Red touch the row. The position is made for this test: no game can reach it.
  const position = enginePosition("1,1;9,1 1,-1s;5,-1s;9,-1s;11,-1s "
    + "0,0s;1,0;2,0|0,0s;1,0;2,0;3,0w;4,0s;5,0;6,0;7,0s;8,0;9,0;10,0w|0,0s;1,0;2,0;3,0s;4,0;5,0;6,0w "
    + `${STANDARD_START.split(" ")[3]} b2 0/0 63`);
  const positions = (moves: string[]) => {
    const reply = call({ id: "g", action: "describe_game", position, moves, from: 0 });
    assert.equal(reply.error, undefined, reply.error);
    return (reply.positions as GamePosition[]).map(blueprints.position);
  };
  const turns = [["1@0,0", "2@3,0"], ["3@0,0", "3@7,0"]], ends = turns.map(t => positions(t)[2]);
  assert.deepEqual(ends[0].cells, ends[1].cells);
  assert.deepEqual(ends.map(p => p.scores), [[3, 0], [4, 0]]);
  // The rules give each turn one score in both its orders
  let before = positions([])[0];
  for (const [k, names] of turns.entries())
    before = settleOrder(before, names.map(blueprints.parseMove), ends[k], positions(names.toReversed())[2]);
  const [a, b] = turns.map(t => t.map(blueprints.parseMove));
  assert.ok(isSameTurn(blueprints, a, a.toReversed(), before) && isSameTurn(blueprints, b, b.toReversed(), before));
  assert.ok(!isSameTurn(blueprints, a, b, before));
});

engineTest("two turns with one key (turnKey) give one position and one score, by the engine's rules", async () => {
  const { call } = await nodeEngine(app);
  const moves = parseRecord(text).moves, { data, fields } = reviewDataOf(call, moves);
  const seen = { oneKey: 0, otherKey: 0, otherScore: 0 };
  // Each turn of two moves against its moves in the other order, where the rules allow that order
  for (let n = 1; n + 1 < moves.length; n += 2) {
    const turn = moves.slice(n, n + 2), swapped = turn.toReversed(), before = data.positions[n];
    const reply = call({ id: "swapped", action: "describe_game", moves: [...moves.slice(0, n), ...swapped], from: n });
    if (reply.error) continue;
    const [a, b] = [turn, swapped].map(t => turnKey(t.map(blueprints.parseMove), before));
    const x = fields[n + 2], y = reply.positions.at(-1);
    const sameScore = String(x.scores) === String(y.scores);
    if (!sameScore) seen.otherScore++;
    if (a === null || a !== b) { seen.otherKey++; continue; }
    seen.oneKey++;
    assert.deepEqual([y.cells, y.blueprints, String(y.scores)], [x.cells, x.blueprints, String(x.scores)], turn.join(" "));
  }
  assert.ok(seen.oneKey > 0 && seen.otherKey > 0 && seen.otherScore > 0, JSON.stringify(seen));
});
