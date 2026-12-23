// Checks the Notation page's examples (notationExamples.ts): Mistak's own reader reads each one and gives the main line
// back, the site's writer (review/ptn.ts) writes the annotated ones as the page shows them, and the engine's rules take
// each move (without the engine's files, npm run engine, that test is skipped). Run: npm test.
import { test } from "node:test";
import assert from "node:assert/strict";
import { NEEDS_ENGINE, nodeRules } from "../review/nodeRules.ts";
import { writePtn, type PtnGame, type PtnMove } from "../review/ptn.ts";
import { recordChecked } from "../review/recordCheck.ts";
import { readMove } from "./notation.ts";
import * as examples from "./notationExamples.ts";
import { parseRecord, takeRecord, writeRecord } from "./record.ts";
import { readPosition, writePosition } from "./tps.ts";

const MAIN = ["a6", "f1", "c3", "d4", "d3", "c4", "e3", "c5"];
const TAGS = { Size: "6", Komi: "2", Player1: "Ana", Player2: "Bo" };
const TAG_TEXT = '[Size "6"]\n\n';
const ANSWER = ["e3", "c2"]; // the engine's line after White's move 3

/** The game of the page's annotated record, with the player's lines `lines`, each a whole path from the start. */
function gameOf(lines: string[][]): PtnGame {
  const moves = new Map<string, PtnMove>();
  for (const line of [MAIN, ...lines])
    line.forEach((text, i) => {
      const path = line.slice(0, i + 1), key = path.join(" ");
      if (!moves.has(key)) moves.set(key, { path, text, words: "" });
    });
  const at = (path: string[]) => moves.get(path.join(" "))!;
  Object.assign(at(MAIN.slice(0, 5)), {
    words: "Blunder. c4 was best.", mark: "??",
    analysis: { blueWin: 0.4, visits: 512,
                candidates: [{ edge: ANSWER[0], visits: 300, blueWin: 0.4, line: ANSWER }] },
  });
  return { main: MAIN.map((_, i) => at(MAIN.slice(0, i + 1))),
           children: path => [...moves.values()]
             .filter(m => m.path.length === path.length + 1 && path.every((p, i) => m.path[i] === p)) };
}
const start = MAIN.slice(0, 4);
const LINES = [[...start, "c4", "d3", "e4", "f4"], [...start, "c4", "d3", "e4", "e5"], [...start, "d3", "e3"]];
const LINE_AFTER = [...MAIN, "d5", "e4"]; // a line after the game's last move
const INPUT = { tags: TAGS, result: null, engine: "Takumi", note: "Reviewed by Mistak." };

test("the reader reads each move of the page, and gives its short form", () => {
  const { flatByLetter, long, ...short } = examples.MOVES;
  const name = (word: string) => {
    const move = readMove(word);
    return typeof move === "string" ? `refused: ${move}` : move.name;
  };
  for (const word of Object.values(short)) assert.equal(name(word), word);
  assert.equal(name(flatByLetter), "a1");
  assert.equal(name(long), short.shortOfLong);
});

test("the reader gives the moves, the flattening and the tags of the page's first record", () => {
  const { moves, marked, tags, result } = takeRecord(examples.RECORD);
  assert.deepEqual(moves, ["a6", "f1", "c3", "d4", "d3", "c4", "Sd5", "Cc5", "e3", "c5>", "b3", "e4", "a3", "f3"]);
  assert.deepEqual(moves.filter((_, i) => marked[i]), ["c5>"]);
  assert.deepEqual({ tags, result }, { tags: TAGS, result: null });
  assert.deepEqual(parseRecord(TAG_TEXT + examples.FIRST_PAIR).moves, ["a6", "f1"]);
});

test("the reader gives the main line of the page's annotated record, which is as the site writes it", () => {
  const { moves, tags, result } = takeRecord(examples.ANNOTATED);
  assert.deepEqual({ moves, tags, result }, { moves: MAIN, tags: TAGS, result: null });
  assert.equal(writePtn(gameOf(LINES), INPUT), examples.ANNOTATED);
});

test("the reader takes the notes at the game's last move, which are as the site writes them", () => {
  const game = gameOf([...LINES, LINE_AFTER]);
  const after = writePtn(game, INPUT);
  assert.ok(after.includes(`4. e3 c5 ${examples.AFTER_THE_GAME}\n\n${examples.VARIATION}\n`), after);
  assert.deepEqual(takeRecord(after).moves, MAIN);
  const link = writePtn(game, { ...INPUT, result: "R-0", through: [...MAIN, "d5"] });
  assert.ok(link.includes(`4. e3 c5 ${examples.GAME_ENDS}\n5. d5 e4\n\n`), link);
  assert.deepEqual(takeRecord(link).moves, LINE_AFTER);
  assert.equal(takeRecord(link).result, null);
});

test("the engine's rules take each move of the page's records", { skip: NEEDS_ENGINE }, async () => {
  const rules = await nodeRules(), record = takeRecord(examples.RECORD);
  const { problem, flattens } = await recordChecked(rules, record);
  assert.deepEqual({ problem, flattens }, { problem: null, flattens: record.marked });
  for (const moves of [...LINES, LINE_AFTER, [...MAIN.slice(0, 5), ...ANSWER]]) {
    const text = writeRecord({ tags: TAGS, moves, marked: moves.map(() => false), result: null });
    assert.equal((await recordChecked(rules, takeRecord(text))).problem, null, text);
  }
});

test("the reader reads the page's positions, and the site writes them so", () => {
  const { EMPTY, AFTER_ONE, TWO_FLATS, STACK } = examples;
  const inCorner = (stack: string) => `${stack},x5/x6/x6/x6/x6/x6 1 5`;
  for (const text of [EMPTY, AFTER_ONE, inCorner(TWO_FLATS), inCorner(STACK)]) {
    const position = readPosition(text);
    assert.ok(typeof position !== "string", `${text}: ${String(position)}`);
    assert.equal(writePosition(position), text);
  }
});
