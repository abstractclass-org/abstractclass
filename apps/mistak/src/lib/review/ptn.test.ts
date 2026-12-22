// Checks the annotated record's PTN (ptn.ts): PTN Ninja's branches, its engine note and its user note, as its reader
// takes them (docs/design/34-tak-site.md, "The annotated record"). Each expected text is one that PTN Ninja opened, and
// Mistak's own reader gives the main line back. Run: npm test.
import { test } from "node:test";
import assert from "node:assert/strict";
import { parseRecord } from "../game/record.ts";
import { branchAt, writePtn, type PtnGame, type PtnMove } from "./ptn.ts";

const TAGS = { Size: "5", Komi: "2" };
const MAIN = ["a1", "e5", "c3", "c2", "b3", "d2"];
/** A game of the moves `main` with the player's lines `lines`, each a whole path from the start, in the order made.
 *  `more` adds to the moves by their path. */
function gameOf(main: string[], lines: string[][] = [], more: Record<string, Partial<PtnMove>> = {}): PtnGame {
  const moves = new Map<string, PtnMove>();
  for (const line of [main, ...lines])
    line.forEach((text, i) => {
      const path = line.slice(0, i + 1), key = path.join(" ");
      if (!moves.has(key)) moves.set(key, { path, text, words: "", ...more[key] });
    });
  return { main: main.map((_, i) => moves.get(main.slice(0, i + 1).join(" "))!),
           children: path => [...moves.values()].filter(m => m.path.length === path.length + 1 && path.every((p, i) => m.path[i] === p)) };
}
const moveText = (text: string) => text.slice(text.indexOf("\n\n") + 2);

test("a line for each number, with the tags in PTN's order and the result last", () => {
  const text = writePtn(gameOf(MAIN), { tags: { Komi: "2", Size: "5", Player1: "Ann" }, result: "R-0" });
  assert.equal(text, '[Player1 "Ann"]\n[Result "R-0"]\n[Size "5"]\n[Komi "2"]\n\n1. a1 e5\n2. c3 c2\n3. b3 d2 R-0\n');
});

test("a game with no result ends with no `*`, which PTN Ninja reads as Black's placeholder", () => {
  assert.equal(moveText(writePtn(gameOf(MAIN.slice(0, 5)), { tags: TAGS, result: "*" })), "1. a1 e5\n2. c3 c2\n3. b3\n");
});

test("the variations are PTN Ninja's branches: White's, Black's after `--`, and a branch of a branch", () => {
  const game = gameOf(MAIN, [["a1", "e5", "b2", "b3", "d3", "d4"], ["a1", "e5", "c3", "d4", "c4"],
                             ["a1", "e5", "b2", "b3", "d3", "e4"], ["a1", "e5", "d1"]]);
  const text = writePtn(game, { tags: TAGS, result: "R-0" });
  assert.equal(moveText(text), "1. a1 e5\n2. c3 c2\n3. b3 d2 R-0\n\n{2w1}\n2. b2 b3\n3. d3 d4\n\n{2w1/3b1}\n3. -- e4\n\n"
    + "{2w2}\n2. d1\n\n{2b1}\n2. -- d4\n3. c4\n");
  assert.deepEqual(parseRecord(text).moves, MAIN);
});

test("the engine's note is PTN Ninja's, in White's view, after the words of the review in a note of their own", () => {
  const analysis = { blueWin: 0.4, visits: 32, candidates: [{ edge: "c2", visits: 20, blueWin: 0.4, line: ["c2", "b3"] }] };
  const text = writePtn(gameOf(MAIN, [], { "a1 e5 c3": { words: "Blunder. b2 was best.", mark: "??", analysis } }),
                        { tags: TAGS, result: null, note: "Reviewed by Mistak.", engine: 'Takumi "test" {x}' });
  assert.equal(moveText(text), "{*Reviewed by Mistak.}\n\n1. a1 e5\n"
    + "2. c3?? {*Blunder. b2 was best.} {name:\"Takumi test x\" -0.200 32 visits pv> c2 b3} c2\n3. b3 d2\n");
  assert.deepEqual(parseRecord(text).moves, MAIN);
});

test("a line of the player's after the last move is a note there, as no reader takes it for a branch", () => {
  for (const [main, line, note] of [
    [MAIN, ["e1", "e2", "d1"], "{*After the game: 4. e1 e2 5. d1}"],
    [MAIN.slice(0, 5), ["e2", "d1"], "{*After the game: 3... e2 4. d1}"],
  ] as const) {
    const text = writePtn(gameOf([...main], [[...main, ...line]]), { tags: TAGS, result: null });
    assert.ok(moveText(text).endsWith(`${main.at(-1)} ${note}\n`), text);
    assert.deepEqual(parseRecord(text).moves, main);
  }
  const two = gameOf(MAIN, [[...MAIN, "e1", "e2"], [...MAIN, "e1", "d1"], [...MAIN, "Sb1"]]);
  assert.match(writePtn(two, { tags: TAGS, result: null }), /d2 \{\*After the game: 4\. e1 e2 \(4\.\.\. d1\)\} \{\*After the game: 4\. Sb1\}\n$/);
});

test("the komi is in the one form that PTN Ninja takes, and a start in TPS gives its own numbers", () => {
  assert.match(writePtn(gameOf(MAIN), { tags: { Size: "5", Komi: "2.0" }, result: null }), /\[Komi "2"\]/);
  const tags = { TPS: "x5/x5/x2,1,x2/x5/2,x3,1 2 3", Komi: "0" };
  const text = writePtn(gameOf(["c2", "b3", "d2"], [["d4"]]), { tags, result: null });
  assert.equal(moveText(text), "3. -- c2\n4. b3 d2\n\n{3b1}\n3. -- d4\n");
  assert.deepEqual(parseRecord(text).moves, ["c2", "b3", "d2"]);
});

test("the place of a position in PTN Ninja: its branch, by the name that the record gives it", () => {
  const game = gameOf(MAIN, [["a1", "e5", "b2", "b3", "d3", "d4"], ["a1", "e5", "b2", "b3", "d3", "e4"], [...MAIN, "e1"]]);
  assert.equal(branchAt(game, TAGS, []), "");
  assert.equal(branchAt(game, TAGS, MAIN), "");
  assert.equal(branchAt(game, TAGS, ["a1", "e5", "b2", "b3", "d3"]), "2w1");
  assert.equal(branchAt(game, TAGS, ["a1", "e5", "b2", "b3", "d3", "e4"]), "2w1/3b1");
});

test("a record for a position after the last move goes on to it, and says where the game ends", () => {
  const game = gameOf(MAIN, [[...MAIN, "e1", "e2"], [...MAIN, "Sb1", "d1"]]), through = [...MAIN, "Sb1"];
  assert.equal(moveText(writePtn(game, { tags: TAGS, result: "0-1", through })),
               "1. a1 e5\n2. c3 c2\n3. b3 d2 {*The game ends here.}\n4. Sb1 d1\n\n{4w1}\n4. e1 e2\n");
  assert.equal(branchAt(game, TAGS, through, through), "");
});

test("the double black stack's first move keeps its count, in a branch too", () => {
  const tags = { Size: "5", Opening: "double black stack" };
  const text = writePtn(gameOf(["a1", "e5"], [["b2"]]), { tags, result: null });
  assert.equal(moveText(text), "1. 2a1 e5\n\n{1w1}\n1. 2b2\n");
  assert.deepEqual(parseRecord(text).moves, ["a1", "e5"]);
});
