// Checks Tak's game record in PTN (record.ts) and the komi limit of each size (komi.ts). The records are written by hand
// for these tests or are the examples of ptn.ninja's documents: none is a game that was played. Run: npm test.
import { test } from "node:test";
import assert from "node:assert/strict";
import { komiLimit } from "./komi.ts";
import { markFlattenings, markProblem, namedMove, openingOf, parseRecord, playerNames, RecordError, reservesProblem, startOf,
         takeRecord, turnsOf, writeRecord } from "./record.ts";

const refused = (text: string): [string, number] => {
  try { parseRecord(text); } catch (e) { assert.ok(e instanceof RecordError, String(e)); return [e.message, e.offset]; }
  assert.fail(`no error: ${text}`);
};
const SIX = '[Size "6"]\n\n';
/** The largest number that JavaScript holds exactly, and the largest that a record's numbers take. */
const MAX = Number.MAX_SAFE_INTEGER;

// Records in the form that writeRecord writes: each is read and written back as the same text.
const RECORDS: Record<string, string> = {
  "a swap opening and a road win": `[Player1 "Ann Example"]
[Player2 "Bob Example"]
[Result "R-0"]
[Size "5"]

1. e1 a1
2. a2 e2
3. a3 e3
4. a4 e4
5. a5 R-0
`,
  "a flat win with komi": `[Date "2026.11.24"]
[Player1 "Ann Example"]
[Rating1 "1500"]
[Player2 "Bob Example"]
[Rating2 "1600"]
[Result "0-F"]
[Size "6"]
[Komi "2.5"]
[Opening "swap"]

1. a1 f6
2. Sb2 Cc3
3. b1 c4 0-F
`,
  "a draw of the 50-ply rule, in which a wall is flattened": `[Result "1/2-1/2"]
[Size "6"]
[Komi "0"]

1. a1 f6
2. Cb2 Sb3
3. b2+* f6-
4. b3- f5+
5. b2+ f6- 1/2-1/2
`,
  "an unfinished game that ends with White's move": `[Site "PlayTak.com"]
[Size "6"]
[PlayTakID "1"]

1. a1 f6
2. 3b2+12 *
`,
  "a set-up start with Black to move": `[Size "5"]
[TPS "x5/x5/x2,1,x2/x5/x5 2 4"]

4. -- a1
5. b1 c1
6. d1 F-0
`.replace('[Size', '[Result "F-0"]\n[Size'),
  "a double black stack": `[Result "0-1"]
[Size "6"]
[Opening "double black stack"]

1. 2a1 f6
2. b2 b3 0-1
`,
  "a tag that PTN does not name": `[Result "1-0"]
[Size "6"]
[Annotator "Ann Example"]

1. a1 f6 1-0
`,
};

for (const [what, text] of Object.entries(RECORDS))
  test(`written and read back unchanged: ${what}`, () => assert.equal(writeRecord(parseRecord(text)), text));

test("the moves, the marks and the result of a record", () => {
  const draw = parseRecord(RECORDS["a draw of the 50-ply rule, in which a wall is flattened"]);
  assert.deepEqual(draw.moves.slice(2, 6), ["Cb2", "Sb3", "b2+", "f6-"]);
  assert.deepEqual(draw.marked.slice(2, 6), [false, false, true, false]);
  assert.equal(draw.result, "1/2-1/2");
  assert.equal(parseRecord(RECORDS["a flat win with komi"]).komi, 2.5);
  assert.equal(parseRecord(RECORDS["an unfinished game that ends with White's move"]).result, "*");
  assert.equal(parseRecord(SIX + "1. a1 f6").result, null);
});

test("playtak's form: explicit counts and drops, its tags in its order, the result on its own line", () => {
  const r = parseRecord(`[Site "PlayTak.com"]
[Event "Online Play"]
[Date "2026.11.24"]
[Time "12:00:00"]
[Player1 "Ann Example"]
[Player2 "Bob Example"]
[Clock "10:00 +5"]
[Result "0-0"]
[Size "6"]
[Komi "2"]
[Flats "30"]
[Caps "1"]

1. a1 f6
2. Cb2 Sb3
3. 1b2+1* 1f6-1
4. 2b3-11
0-0
`);
  assert.deepEqual(r.moves, ["a1", "f6", "Cb2", "Sb3", "b2+", "f6-", "2b3-11"]);
  assert.deepEqual([r.marked[4], r.result, r.komi], [true, "*", 2]);
  // Written, it is the short form, with no Result tag for a game with no result.
  assert.match(writeRecord(r), /\n1\. a1 f6\n2\. Cb2 Sb3\n3\. b2\+\* f6-\n4\. 2b3-11 \*\n$/);
  assert.doesNotMatch(writeRecord(r), /Result/);
});

test("ptn.ninja's document: its tags, its turns and its branches", () => {
  const r = parseRecord(`[Size "6"]
[Opening "swap"]

1. a1 b1
2. a2 b2
3. a3 b3
4. a4 b4

{3w1}
3. c1 b3
4. c2 b4

{3w1/4w1}
4. d1 b4
5. d2 b5
`);
  assert.deepEqual(r.moves, ["a1", "b1", "a2", "b2", "a3", "b3", "a4", "b4"]);
});

test("a branch after the game's last move stays out of the game", () => {
  const game = '[Size "5"]\n[Komi "2"]\n\n1. a1 e5\n2. c3 c2', moves = ["a1", "e5", "c3", "c2"];
  for (const branches of ["{3w1}\n3. e1 e2", "{3w1}\n3. e1 e2\n4. d1 d2\n\n{3w1/4b1}\n4. -- d3", "{3w1}\n3. e1 e2\n\n{3w2}\n3. d1 d2",
                          "{3b1}\n3. -- e2"]) {
    assert.deepEqual(parseRecord(`${game}\n\n${branches}\n`).moves, moves, branches);
    const won = parseRecord(`${game} R-0\n\n${branches}\n`);
    assert.deepEqual([won.moves, won.result], [moves, "R-0"], branches);
  }
  // The game ends with White's move, and the branch is Black's of the same number.
  assert.deepEqual(parseRecord(`${game}\n3. e1\n\n{3b1}\n3. -- e2\n`).moves, [...moves, "e1"]);
  // A comment that is no branch's name, and Mistak's own note of a line after the last move (review/ptn.ts).
  for (const comment of ["\n\n{a last word}", " {*After the game: 3. e1 e2 (3... d1)}", "\n\n{*After the game: 3. e1 e2}"])
    assert.deepEqual(parseRecord(`${game}${comment}\n`).moves, moves, comment);
  assert.deepEqual(parseRecord(`${game}\n\n{a note}\n3. e1 e2\n`).moves, [...moves, "e1", "e2"]);
});

test("each spelling is read as the short form, and comments and marks leave the moves as they are", () => {
  const r = parseRecord(`[size "6"]\n[KOMI "2"]\n\n{a first note} 1. Fa1 F6! {a note (with parens)} 2. sB2??` +
                        `\n2... cc3'' 3. 1a1+1 4f6-4"\n4. 3c3>12* f1 r-0`);
  assert.deepEqual(r.moves, ["a1", "f6", "Sb2", "Cc3", "a1+", "4f6-", "3c3>12", "f1"]);
  assert.deepEqual([r.komi, r.result, r.tags.Size], [2, "R-0", "6"]);
});

test("results: each of PTN's, from the moves' end or from the tag", () => {
  for (const [word, result] of [["R-0", "R-0"], ["0-R", "0-R"], ["F-0", "F-0"], ["0-F", "0-F"], ["1-0", "1-0"], ["0-1", "0-1"],
                                ["1/2-1/2", "1/2-1/2"], ["1/2", "1/2-1/2"], ["*", "*"], ["0-0", "*"], ["0-f", "0-F"]]) {
    assert.equal(parseRecord(`${SIX}1. a1 f6 ${word}`).result, result, word);
    assert.equal(parseRecord(`[Result "${word}"]${SIX}1. a1 f6`).result, result === "*" ? null : result, word);
  }
  assert.equal(refused(`[Result "R-0"]${SIX}1. a1 f6 0-R`)[0], "the Result tag (R-0) is not the result that ends the moves (0-R)");
  assert.equal(refused(`${SIX}1. a1 f6 b+12`)[0], '"b+12" is not a move, a number or a result');
});

test("the double black stack: 2a1 is its first move alone", () => {
  const stack = (text: string) => `[Size "6"]\n[Opening "Double Black Stack"]\n\n${text}`;
  for (const text of ["1. 2a1 f6", "1. a1 f6", "1. 2A1 f6"]) assert.deepEqual(parseRecord(stack(text)).moves, ["a1", "f6"]);
  assert.deepEqual(parseRecord(stack("1. 2a1! f6")).moves, ["a1", "f6"]);
  assert.equal(refused(SIX + "1. 2a1 f6")[0], '"2a1": a placement has no count'); // the swap opening places one
  assert.equal(refused(stack("1. 2a1 2f6"))[0], '"2f6": a placement has no count');
  assert.equal(refused(stack("1. 3a1 f6"))[0], '"3a1": a placement has no count');
  assert.equal(refused(stack("1. 2a1 f6").replace("\n\n", '\n[TPS "x6/x6/x6/x6/x6/x5,1 1 2"]\n\n').replace("1. ", "2. "))[0],
               '"2a1": a placement has no count');
});

test("the start: the size's empty board, or the TPS tag's in its one spelling", () => {
  assert.equal(startOf(parseRecord('[Size "5"] 1. a1').tags), "x5/x5/x5/x5/x5 1 1");
  assert.equal(startOf(parseRecord('[TPS "x2,x/x3/X3 2 3"] 3. -- a1').tags), "x3/x3/x3 2 3");
  // The size is the TPS's without a Size tag, and the first number is the TPS's.
  assert.equal(refused('[TPS "x5/x5/x5/x5/x5 1 3"]\n\n1. a1')[0], "the record gives number 1 where the notation gives 3");
  assert.deepEqual(parseRecord('[TPS "x5/x5/x5/x5/x5 2 3"]\n\n3... a1 4. b1').moves, ["a1", "b1"]);
});

test("a refusal gives a number of more than 20 digits by its first 10 and …, and keeps its words and its place", () => {
  const long = "9".repeat(400), shown = "9999999999…", zeros = "0".repeat(400);
  const start = (number: string) => `[TPS "x5/x5/x5/x5/x5 1 ${number}"]

`;
  // The record's own number.
  assert.deepEqual(refused(`${SIX}${long}. a1`), [`"${shown}": a number before a move must be ${MAX} or less`, SIX.length]);
  // The TPS tag's text before the sentence: a number of the move that long is refused at the tag.
  assert.deepEqual(refused(`${start(long)}${long}. a1 b2`),
                   [`the TPS tag "x5/x5/x5/x5/x5 1 ${shown}": a position's number of the move must be ${MAX} or less`, 0]);
  assert.deepEqual(refused(`[TPS "x5/x5/x5/x5/x5 1 ${zeros}"]

1. a1`),
                   ['the TPS tag "x5/x5/x5/x5/x5 1 0000000000…": a position\'s number of the move starts at 1', 0]);
  assert.equal(refused(`[Size "6"]
[Size "${long}"]

1. a1`)[0].includes(long), false);
  // 20 digits stay whole, in the import's refusals too.
  const whole = "9".repeat(20);
  assert.equal(refused(`${start("3")}${whole}. a1`)[0], `"${whole}": a number before a move must be ${MAX} or less`);
  assert.throws(() => takeRecord(`${start(long)}${long}. a1 b2`),
                (e: Error) => e instanceof RecordError &&
                  e.message === `the TPS tag "x5/x5/x5/x5/x5 1 ${shown}": a position's number of the move must be ${MAX} or less`);
});

test("a number that JavaScript holds exactly is read, and a larger one is refused at its place", () => {
  const start = (number: number) => `[TPS "x5/x5/x5/x5/x5 1 ${number}"]\n\n`;
  assert.deepEqual(turnsOf(parseRecord(`${start(MAX)}${MAX}. a1 b2`)), [{ number: MAX, white: "a1", black: "b2" }]);
  // One over the limit, in the TPS tag and before a move. The test above has the longer numbers.
  assert.deepEqual(refused(`${start(MAX + 1)}1. a1`),
                   [`the TPS tag "x5/x5/x5/x5/x5 1 ${MAX + 1}": a position's number of the move must be ${MAX} or less`, 0]);
  assert.deepEqual(refused(`${start(MAX)}${MAX}. a1 b2 ${MAX + 1}. c3`),
                   [`"${MAX + 1}": a number before a move must be ${MAX} or less`, start(MAX).length + `${MAX}. a1 b2 `.length]);
});

test("the opening: swap without a tag, in any case", () => {
  assert.equal(openingOf({}), "swap");
  assert.equal(openingOf({ Opening: "?" }), "swap");
  assert.equal(openingOf({ Opening: "No-Swap" }), "no-swap");
  assert.equal(openingOf({ Opening: "other" }), null);
});

test("a wrong record is refused, at the tag or the move that is wrong", () => {
  assert.deepEqual(refused("1. a1 f6"), ['the record must have a Size tag, such as [Size "6"]', 0]);
  assert.deepEqual(refused('[Site "x"]\n[Size "9"]\n\n1. a1'), ['the Size tag "9" must be a number from 3 to 8', 11]);
  assert.equal(refused('[Size "6"]\n[TPS "x5/x5/x5/x5/x5 1 1"]\n\n1. a1')[0], 'the Size tag "6" is not the size of the TPS tag\'s board (5)');
  assert.equal(refused('[TPS "x5"]\n\n1. a1')[0], 'the TPS tag "x5": a position must look like x5/x5/x5/x5/x5 1 1');
  assert.equal(refused('[Size "6"]\n[Opening "other"]\n\n1. a1')[0], 'the Opening tag "other" must be one of swap, no-swap, double black stack');
  assert.equal(refused('[Size "6"]\n[position "x"]\n\n1. a1')[0], 'the Position tag "x": a Tak record gives its start in a TPS tag, not in a Position tag');
  assert.equal(refused('[Size "6"]\n[Position "x"]\n\n1. a1')[0], 'the Position tag "x": a Tak record gives its start in a TPS tag, not in a Position tag');
  assert.equal(refused(SIX)[0], "the record has no moves");
  assert.deepEqual(refused(SIX + "1. a1 f6 2. 3c3>11"), ['"3c3>11": the move takes 3 and drops 2', SIX.length + 12]);
  assert.equal(refused(SIX + "1. a1 f6 2. a2*")[0], '"a2*": only a stack move flattens a wall (*)');
  assert.equal(refused(SIX + "1. a1 f6 3. a2")[0], "the record gives number 3 where the notation gives 2");
  assert.equal(refused(SIX + "1. a1 pass")[0], '"pass" is not a move, a number or a result');
  // The rules are the engine's: a move that no position allows is a move here.
  assert.deepEqual(parseRecord('[Size "5"] 1. h8 Ch8 2. h8> h8').moves, ["h8", "Ch8", "h8>", "h8"]);
});

test("the komi: half flats within the limit of the record's size", () => {
  assert.equal(parseRecord(`[Size "6"]\n[Komi "0.5"]\n\n1. a1`).komi, 0.5);
  // ptn.ninja takes a half with no 0: the one spelling has it.
  for (const [komi, half, tag] of [[".5", 0.5, "0.5"], ["-.5", -0.5, "-0.5"]] as const) {
    const r = parseRecord(`[Size "6"]\n[Komi "${komi}"]\n\n1. a1`);
    assert.deepEqual([r.komi, r.tags.Komi], [half, tag]);
  }
  for (const komi of [".", ".0", ".25", "5."])
    assert.match(refused(`[Size "6"]\n[Komi "${komi}"]\n\n1. a1`)[0], /^the Komi tag "[\d.]+" must be a number of flats/, komi);
  assert.equal(parseRecord(`[Komi "5"]\n[Size "6"]\n\n1. a1`).komi, 5); // the size after the komi
  assert.deepEqual(refused('[Komi "5"]\n[Size "5"]\n\n1. a1'), ['the Komi tag "5" must be from -3 to 3 flats', 0]);
  assert.equal(refused('[Komi "5.5"]\n[Size "6"]\n\n1. a1')[0], 'the Komi tag "5.5" must be from -5 to 5 flats');
  assert.equal(refused('[Komi "4"]\n[TPS "x5/x5/x5/x5/x5 1 1"]\n\n1. a1')[0], 'the Komi tag "4" must be from -3 to 3 flats');
  assert.equal(refused('[Komi "0.25"]\n[Size "6"]\n\n1. a1')[0],
    'the Komi tag "0.25" must be a number of flats, whole or half, such as "2" or "-2"');
  // Of any number of digits: a long one shows its first 10.
  for (const [size, limit] of [[5, 3], [6, 5]]) for (const sign of ["", "-"]) for (const half of ["", ".5"]) {
    const said = (komi: string) => refused(`[Size "${size}"]\n[Komi "${sign}${komi}${half}"]\n\n1. a1`)[0];
    assert.equal(said("100000"), `the Komi tag "${sign}100000${half}" must be from -${limit} to ${limit} flats`);
    assert.equal(said("9".repeat(400)), `the Komi tag "${sign}9999999999…" must be from -${limit} to ${limit} flats`);
  }
  // A size with no limit takes no komi of 6 digits either, and never Infinity.
  for (const komi of ["100000", "9".repeat(400)])
    assert.match(refused(`[Size "7"]\n[Komi "${komi}"]\n\n1. a1`)[0], /must be from -99,999\.5 to 99,999\.5 flats$/);
  // A board's check and the record's read one table.
  assert.equal(komiLimit("x5/x5/x5/x5/x5 1 1"), 3);
  assert.equal(komiLimit("x6/x6/x6/x6/x6/x5,1 2 7"), 5);
  assert.equal(komiLimit("x7/x7/x7/x7/x7/x7/x7 1 1"), Infinity); // refused for its size, before the review
  assert.equal(komiLimit(null), 3);
});

test("the reserve: the reader takes any tag, and the engine's reserve checks it", () => {
  // The engine's reserve on an empty board of 6 x 6 (describe's reserves): the record check gives it (recordCheck.ts).
  const own = { stones: 30, capstones: 1 };
  assert.deepEqual(parseRecord('[Size "6"]\n[Flats "31"]\n[Caps2 "4"]\n\n1. a1').moves, ["a1"]);
  const tags = (text: string) => parseRecord(`[Size "6"]\n${text}\n\n1. a1`).tags;
  const all = ["", "1", "2"].map(player => `[Flats${player} "30"]\n[Caps${player} "1"]`).join("\n");
  assert.equal(reservesProblem(tags(all), 6, own), null);
  for (const player of ["", "1", "2"]) {
    assert.equal(reservesProblem(tags(`[Flats${player} "31"]`), 6, own),
                 `the Flats${player} tag "31" must be 30, each player's stones on 6 × 6`);
    assert.equal(reservesProblem(tags(`[Caps${player} "2"]`), 6, own),
                 `the Caps${player} tag "2" must be 1, each player's capstones on 6 × 6`);
  }
  assert.equal(reservesProblem(tags('[Caps "1?"]'), 6, own), `the Caps tag "1?" must be 1, each player's capstones on 6 × 6`);
  assert.equal(reservesProblem(tags('[flats "no"]'), 6, own),
               `the Flats tag "no" must be 30, each player's stones on 6 × 6`);
  // An empty tag names nothing.
  assert.equal(reservesProblem(tags('[Flats "?"]\n[Caps ""]'), 6, own), null);
});

test("a move's name has its place in the record, the record's spelling and its number as the turn", () => {
  const record = parseRecord('[Size "5"]\n\n1. a1 e5 2. b1 c1 3. Sb2 1b2-*');
  assert.deepEqual([0, 1, 2, 5].map(i => namedMove(record, i)),
                   [["Move", 0, "a1", 1], ["Move", 1, "e5", 1], ["Move", 2, "b1", 2], ["Move", 5, "b2-*", 3]]);
  const black = parseRecord('[TPS "x5/x5/x5/x5/1,2,x3 2 4"]\n\n4... c1 5. d1');
  assert.deepEqual([0, 1].map(i => namedMove(black, i)), [["Move", 0, "c1", 4], ["Move", 1, "d1", 5]]);
});

test("a false flattening mark: the move's name, then what is wrong", () => {
  assert.equal(markProblem(parseRecord('[Size "5"]\n\n1. e5 a1 2. b1 c1 3. b1<*'), 4),
               "Move 5 (b1<*), in turn 3, has the mark *, but the move flattens no wall.");
});

test("a flattening's mark goes where the record has none, before the evaluation marks", () => {
  const text = SIX + "1. a1 f6 2. Cb2 Sb3 3. 1b2+1! f6-";
  const r = parseRecord(text);
  assert.equal(markFlattenings(text, r, [false, false, false, false, true, false]), text.replace("1b2+1!", "1b2+1*!"));
});

test("a tag's value has no escapes: a quote is written as two apostrophes", () => {
  const text = writeRecord({ tags: { Size: "6", Player1: 'Ann "A" Example' }, moves: ["a1"], marked: [false], result: null });
  assert.equal(text, '[Player1 "Ann \'\'A\'\' Example"]\n[Size "6"]\n\n1. a1 *\n');
  assert.equal(parseRecord('[Size "6"] [Event "a \\ b"] 1. a1').tags.Event, "a \\ b");
});

// The import's reader (takeRecord): what the network does not learn. Each case gives the record's tags.
const notTaken = (tags: string): string => {
  const text = `${tags}\n\n1. a1 b2 *\n`;
  try { takeRecord(text); } catch (e) { assert.ok(e instanceof RecordError, String(e)); return e.message; }
  assert.fail(`taken: ${tags}`);
};

test("the import takes 5x5 and 6x6 with the swap opening, a komi in the size's range, and the size's own reserve", () => {
  for (const tags of ['[Size "5"]', '[Size "6"]', '[Size "5"]\n[Komi "3"]', '[Size "6"]\n[Komi "-5"]', '[Size "6"]\n[Komi "2.5"]',
                      '[Size "6"]\n[Opening "swap"]', '[Size "6"]\n[Flats "30"]\n[Caps "1"]', '[Size "5"]\n[Flats "21"]\n[Caps "1"]',
                      '[TPS "x6/x6/x6/x6/x6/x6 1 1"]'])
    assert.deepEqual(takeRecord(`${tags}\n\n1. a1 b2 *\n`).moves.map(String), parseRecord(`${tags}\n\n1. a1 b2 *\n`).moves.map(String), tags);
});

test("a tag's value that ends in ? stands in quotes after the tag's name, and the site's words end the sentence", () => {
  const six = (tag: string) => refused(`[Size "6"]\n${tag}\n\n1. a1`)[0];
  assert.equal(refused('[Size "9?"]\n\n1. a1')[0], 'the Size tag "9?" must be a number from 3 to 8');
  assert.equal(six('[Opening "swap?"]'), 'the Opening tag "swap?" must be one of swap, no-swap, double black stack');
  assert.equal(six('[TPS "x5?"]'), 'the TPS tag "x5?": a position must look like x5/x5/x5/x5/x5 1 1');
  assert.equal(six('[Komi "2?"]'), 'the Komi tag "2?" must be a number of flats, whole or half, such as "2" or "-2"');
  assert.equal(six('[Position "x?"]'), 'the Position tag "x?": a Tak record gives its start in a TPS tag, not in a Position tag');
  assert.equal(six('[Result "who?"]'), 'the Result tag "who?" is not a result');
  assert.equal(refused(SIX + "1. a9?")[0], '"a9?" is not a move, a number or a result');
  assert.equal(refused('[TPS "x5/x5/x9,x4/x5/x5 1 1"]\n\n1. a1')[0],
    'the TPS tag "x5/x5/x9,x4/x5/x5 1 1": "X9" is not a square of a position');
});

test("the import takes a record with the result * and with none", () => {
  assert.equal(takeRecord('[Size "6"]\n[Result "*"]\n\n1. a1 b2 *\n').result, "*");
  assert.equal(takeRecord('[Size "6"]\n\n1. a1 b2\n').result, null);
});

test("the import refuses a size that the network does not learn", () => {
  const why = "the engine learned the sizes 5 × 5 and 6 × 6 only, so the site does not take a game of another size";
  for (const size of [3, 4, 7, 8]) assert.equal(notTaken(`[Size "${size}"]`), `the Size tag "${size}": ${why}`);
  assert.equal(notTaken('[TPS "x4/x4/x4/x4 1 1"]'), `${why}: 4`);
});

test("the import refuses an opening that the network does not learn", () => {
  const why = "the engine learned the swap opening only, so the site does not take a game with another opening";
  assert.equal(notTaken('[Size "6"]\n[Opening "no-swap"]'), `the Opening tag "no-swap": ${why}`);
  assert.equal(notTaken('[Size "6"]\n[Opening "double black stack"]'), `the Opening tag "double black stack": ${why}`);
});

test("the import refuses a komi out of the size's range", () => {
  assert.match(notTaken('[Size "5"]\n[Komi "3.5"]'), /Komi tag "3\.5" must be from -3 to 3 flats$/);
  assert.match(notTaken('[Size "6"]\n[Komi "-5.5"]'), /Komi tag "-5\.5" must be from -5 to 5 flats$/);
});

test("of several refusals the import names the size first, then the opening and the komi", () => {
  const size = '[Size "8"]', six = '[Size "6"]', opening = '[Opening "no-swap"]', komi = '[Komi "9"]';
  assert.match(notTaken([komi, opening, size].join("\n")), /another size/);
  assert.match(notTaken([komi, opening, six].join("\n")), /another opening/);
  assert.match(notTaken([komi, six].join("\n")), /Komi tag/);
  // The reserve is the engine's check, after the reader (recordCheck.ts).
  assert.match(notTaken(['[Flats "9"]', komi, six].join("\n")), /Komi tag/);
});

test("the turns of a record: a turn with one move, and Black's move first from a set-up start", () => {
  assert.deepEqual(turnsOf(parseRecord('[Size "6"]\n\n1. a1 f6\n2. b1\n')),
                   [{ number: 1, white: "a1", black: "f6" }, { number: 2, white: "b1", black: null }]);
  assert.deepEqual(turnsOf(parseRecord('[TPS "x6/x6/x6/x6/x6/2,x4,1 2 2"]\n\n2. -- b2\n3. c3\n')),
                   [{ number: 2, white: null, black: "b2" }, { number: 3, white: "c3", black: null }]);
});

test("the players' names: Player1 is White's and Player2 Black's, the colour where a tag is missing or ?", () => {
  assert.deepEqual(playerNames({ Player1: "Ann Example", Player2: "?" }), { blue: "Ann Example", red: "Black" });
  assert.deepEqual(playerNames({}), { blue: "White", red: "Black" });
});
