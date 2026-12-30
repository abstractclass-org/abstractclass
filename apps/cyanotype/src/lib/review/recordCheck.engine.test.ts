import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import * as engine from "@abstractclass/engine/nodeRules.ts";
import { engineTests } from "@abstractclass/engine/testing/engineTests.ts";
import { sitePosition } from "../board/described.ts";
import { hexKey, parseHex, shift, TOUCHING } from "../board/hex.ts";
import { moveText } from "../game/notation.ts";
import { readPosition, STANDARD_START, writePosition } from "../game/position.ts";
import { parseRecord, writeRecord } from "../game/record.ts";
import { moverOf, turnFromCount } from "@abstractclass/analysis/turns.ts";
import { practiceTurns } from "@abstractclass/practice/practice.ts";
import { EngineError } from "@abstractclass/engine/client.ts";
import { EngineFailed } from "@abstractclass/engine/startCheck.ts";
import { answeredStartProblem, engineProblem, lineProblem, recordProblem, rulesBy, startChecked } from "./recordCheck.ts";

// A record's check by the engine's rules (recordCheck.ts), which the import page and the Analysis board make before
// they open a record: on the review's test game (fixtures/stampduty.txt, StampDuty against itself), on that game
// with a wrong capture mark, on a move that the rules refuse, and on the game's later moves from a set-up start (its
// position after 40 moves), that start without a cell, and starts that no game reaches (the engine's position check,
// protocol 0.8.0). The engine runs on the CPU in Node from the site's static/engine: without its files, these
// tests fail (engineTests.ts).
const app = join(import.meta.dirname, "..", "..", "..");
const { engineTest } = engineTests(app);
const text = readFileSync(join(import.meta.dirname, "fixtures", "stampduty.txt"), "utf8");
/** The site's rules (rulesBy) on the engine in Node. */
const nodeRules = async () => rulesBy(await engine.nodeRules(app));

engineTest("the engine's rules confirm a record, or say what is wrong with it", async () => {
  const rules = await nodeRules();
  assert.equal(await recordProblem(rules, parseRecord(text)), null);
  // The first three turns, with an x on 2@1,-5, which captures nothing: the move's name gives its turn too
  const marked = parseRecord("1. 1:-1,1>2:0,-1 2. 1:-1,1>2:-2,1 1:0,2>2:0,3 3. 1:0,2>2:2,2 2@1,-5x *");
  assert.equal(await recordProblem(rules, marked),
               "Move 5 (2@1,-5x), in turn 3, has the mark x, but the move captures no opponent cells.");
  // A move that the rules refuse: the site's words name it, counted from 1 with its turn, as the record writes it. The
  // first move, a placement on Blue's own cells
  assert.equal(await recordProblem(rules, parseRecord("1. 1@0,0 *")),
               "Move 1 (1@0,0), in turn 1, is not legal in its position. Check the record from there.");
  // A later move: the third moves a cell from 1:-1,1 again, which the first move emptied
  assert.equal(await recordProblem(rules, parseRecord("1. 1:-1,1>2:0,-1 2. 1:-1,1>2:-2,1 1:-1,1>2:0,3 *")),
               "Move 3 (1:-1,1>2:0,3), in turn 2, is not legal in its position. Check the record from there.");
  // The last move, with its capture mark: the game's fifth placement again, on the hexes that it filled
  const game = parseRecord(text), again = game.moves.findIndex((m, i) => i >= 4 && m.includes("@"));
  const played = game.moves.slice(0, again + 1).map((m, i) => moveText(m, game.marked[i] ?? null));
  const repeated = writeRecord({}, [...played, `${game.moves[again]}x`], turnsOf(0, again + 2));
  assert.equal(await recordProblem(rules, parseRecord(repeated)),
               `Move ${again + 2} (${game.moves[again]}x), in turn ${turnFromCount(again + 1).turn}, is not legal in its `
               + "position. Check the record from there.");

  // The same game from a set-up start: its position after 40 moves, then the rest of its moves with their marks, as
  // the record numbers them from the start (a pasted position and moves on the Analysis board).
  const record = parseRecord(text), k = 40;
  const at = (await rules.describeGame(record.moves.slice(0, k)))[k];
  const start = writePosition(sitePosition(at));
  const withMarks = record.moves.map((m, i) => `${m}${record.marked[i] ? (record.marked[i]!.points ? `x+${record.marked[i]!.points}` : "x") : ""}`);
  const fromStart = writeRecord({ Position: start }, withMarks.slice(k), turnsOf(k, record.moves.length));
  assert.equal(await recordProblem(rules, parseRecord(fromStart)), null);
  // A move that the rules refuse after the start: its number counts the record's moves, and its turn the start's too
  const next = record.moves.findIndex((m, i) => i > k && m.includes("@"));
  const refusedLater = writeRecord({ Position: start }, [...withMarks.slice(k, next + 1), record.moves[next]],
                                   turnsOf(k, next + 2));
  assert.equal(await recordProblem(rules, parseRecord(refusedLater)),
               `Move ${next - k + 2} (${record.moves[next]}), in turn ${turnFromCount(next + 1).turn}, is not legal in `
               + "its position. Check the record from there.");
  // A start that the engine refuses: Blue's blueprint 3 without its last cell, a hand of 20 cells.
  const fields = start.split(" ");
  fields[2] = fields[2].replace(/;[^;|]+$/, "");
  const refused = await recordProblem(rules, parseRecord(`[Position "${fields.join(" ")}"]\n\n${withMarks[k]}`));
  assert.match(refused ?? "", /hold 20 cells, not 21/);
  // A Red cell beside a Blue cell that is not a wall: no game reaches the start, so the record's moves are not played
  // (beside one such Blue cell only: two pairs get other words)
  const p = readPosition(start), near = (h: string) => TOUCHING.map(d => hexKey(shift([parseHex(h)], d)[0]));
  const blue = (h: string) => p.cells[h]?.[0] === 0 && p.cells[h][1] !== "wall";
  const beside = Object.keys(p.cells).filter(blue).flatMap(near)
    .find(h => !p.cells[h] && near(h).filter(blue).length === 1)!;
  const touching = writePosition({ ...p, cells: { ...p.cells, [beside]: [1, "plain"] } });
  const unreached = await recordProblem(rules, parseRecord(`[Position "${touching}"]\n\n${withMarks[k]}`));
  assert.match(unreached ?? "", new RegExp(`^no game can reach its start\\. Blue's cell on \\S+ touches Red's cell on ${beside}, `
    + "and neither is a wall: a placement captures each cell of the opponent that touches it, except walls\\.$"));
  // The Import's moves name their start
  assert.match(await recordProblem(rules, parseRecord(`[Position "${touching}"]\n\n${withMarks[k]}`), "their start") ?? "",
               /^no game can reach their start\. Blue's cell/);
});

engineTest("a start alone: the engine's refusal, or whether a game can reach it, with the hexes that each reason names", async () => {
  const rules = await nodeRules();
  assert.deepEqual(await startChecked(rules, STANDARD_START), { refused: null, check: { possible: true, reasons: [] } });
  // A cell more at the standard start, with no move played: only the start is a position of 0 moves
  const s = readPosition(STANDARD_START), added = writePosition({ ...s, cells: { ...s.cells, "0,9": [0, "plain"] } });
  const read = await startChecked(rules, added);
  assert.equal(read.refused, null);
  assert.equal(read.check?.possible, false);
  assert.deepEqual(read.check?.reasons.map(r => [r.code, r.hexes]), [["start", ["0,9"]]]);
  // The words that follow "cannot open this position:", and those that follow "cannot load this link:"
  const why = "No move has been played, so the position is the standard start: its cells, both hands and the scores 0/0.";
  assert.equal(await answeredStartProblem(rules, added, "it"), `no game can reach it. ${why}`);
  assert.equal(await answeredStartProblem(rules, added, "its start"), `no game can reach its start. ${why}`);
  // The same cell after 3 moves: a game can reach it
  assert.equal(await answeredStartProblem(rules, writePosition({ ...readPosition(added), ply: 3 }), "it"), null);
  // A start that the engine cannot read: its refusal, and no check
  const fields = STANDARD_START.split(" ");
  fields[2] = fields[2].replace(/;[^;|]+$/, "");
  const cut = await startChecked(rules, fields.join(" "));
  assert.equal(cut.check, null);
  assert.match(cut.refused ?? "", /Blue's blueprints hold 20 cells, not 21/);
});

engineTest("the main line of a link or a file: the move that the rules refuse, named with its turn, and no record", async () => {
  const rules = await nodeRules(), main = ["1:-1,1>2:0,-1", "1:-1,1>2:-2,1", "1:0,2>2:0,3"];
  assert.equal(await lineProblem(rules, { main, komi: 2 }), null);
  assert.equal(await lineProblem(rules, { main: [...main.slice(0, 2), "1:-1,1>2:0,3", main[2]] }),
               "Move 3 (1:-1,1>2:0,3), in turn 2, is not legal in its position.");
  // From a set-up start after two moves, Red's first of turn 2 played: the turn is the start's
  const start = writePosition(sitePosition((await rules.describeGame(main))[2]));
  assert.equal(await lineProblem(rules, { main: [main[2], main[2]], start }),
               `Move 2 (${main[2]}), in turn 3, is not legal in its position.`);
});

test("an engine that fails says nothing of a link's main line", async () => {
  const fails = async () => { throw new Error("unreachable"); };
  await assert.rejects(lineProblem({ describeGame: fails, checkOf: fails }, { main: ["1@0,0"] }), e => e instanceof EngineFailed);
});

/** A record's turns for the moves played from count `from` to count `to` (writeRecord), as Practice writes them: a
 *  turn is one player's moves in a row, and a record that starts after a turn's first move starts with its second. */
const turnsOf = (from: number, to: number) =>
  practiceTurns(Array.from({ length: to - from }, (_, i) => moverOf(from + i).player), turnFromCount(from));

test("an engine's refusal shows its words, with the players' names and no field's name", () => {
  const refusal = new EngineError({ id: "d", error: "player 1's blueprints hold 20 cells, not 21", field: "position" });
  assert.equal(refusal.message, "player 1's blueprints hold 20 cells, not 21 (position)");
  assert.equal(engineProblem(refusal), "Red's blueprints hold 20 cells, not 21");
  assert.equal(engineProblem(new Error("blueprint 2 of player 0 is not connected")), "blueprint 2 of Blue is not connected");
});
