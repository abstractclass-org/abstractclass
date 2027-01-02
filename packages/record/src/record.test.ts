// Checks the record's frame with a test game unlike Enclosure (design 29): its moves are words, their one spelling in
// lower case, and its mark `#N` counts what a move takes (`apple#2`), never `#0`. Run: npm test.
import { test } from "node:test";
import assert from "node:assert/strict";
import {
  gamePage, isKomi, komiKind, komiLimitProblem, komiOf, komiPrefix, komiRange, markMoves, pastedError, quoted, quotedTag, readRecord, RecordError, refusedBox, refusedPart,
  refusedWord, setUpRefusal, startTags, withStartTag, withTags,
  readEnding, readResult, writeRecord, writeTags, type Notation, type Ptn,
} from "./record.ts";

/** The test game: its mark is what a move takes, or null for none. A set-up start gives its first turn's label in a
 *  `Start` tag: `3.`, or `2...` for a turn's second move. */
const words: Notation<number | null> = {
  read(word) {
    const m = /^([a-z]+)(?:#(\d+))?$/i.exec(word);
    if (!m) return "not a word, a turn label or a result";
    if (m[2] === "0") return "a move that takes nothing has no mark";
    return { name: m[1].toLowerCase(), mark: m[2] ? Number(m[2]) : null, markAt: m[1].length };
  },
  mark: n => (n === null ? "" : `#${n}`),
  none: null,
  start: tags => ({ turn: parseInt(tags.Start ?? "1"), first: !tags.Start?.endsWith("...") }),
};
const read = (text: string) => readRecord(text, words);
/** The message and the offset of the RecordError that a text gives. */
const at = (text: string) => {
  try { read(text); } catch (e) { assert.ok(e instanceof RecordError, `${text}: ${e}`); return [e.message, e.offset]; }
  assert.fail(`no error: ${text}`);
};

test("the game's moves in their one spelling, its marks, a pass, and the result", () => {
  const r = read("1. Apple 2. bee#2 cat 3. PASS dog b+12");
  assert.deepEqual(r.moves, ["apple", "bee", "cat", "pass", "dog"]);
  assert.deepEqual(r.marked, [null, 2, null, null, null]);
  assert.equal(r.result, "b+12");
  // The frame numbers the turns and leaves their length to the game: one move a turn reads too.
  assert.deepEqual(read("1. apple 2. bee 3. cat *").moves, ["apple", "bee", "cat"]);
});

test("tags, evaluations and clocks in comments", () => {
  const r = read(`[Event "Casual"]\n[Blue "a \\"quoted\\" name"]\n\n1. apple { [%eval 0.55 +95 205] } 2. bee { [%clk 0:00:41] } cat *`);
  assert.equal(r.tags.Blue, 'a "quoted" name');
  assert.deepEqual(r.evals, [{ blueWin: 0.55, margin: 95, spread: 205 }, null, null]);
  assert.deepEqual(r.clocks, [null, "0:00:41", null]);
});

test("variations are skipped, and a turn label can touch its first move", () => {
  const r = read("1.apple 2. bee cat (2. dog emu (2... fox)) 3. gnu *");
  assert.deepEqual(r.moves, ["apple", "bee", "cat", "gnu"]);
});

test("quality marks: read after any move, a pass or a mark, and dropped", () => {
  const r = read("1. apple! 2. bee#3?! cat?? 3. pass? *");
  assert.deepEqual(r.moves, ["apple", "bee", "cat", "pass"]);
  assert.deepEqual(r.marked, [null, 3, null, null]);
});

test("the game's marks are written after a move, before its quality mark, where the record has none", () => {
  const text = "1. apple?? 2. bee#3 cat { [%clk 0:00:41] } 3. PASS dog *";
  assert.equal(markMoves(text, read(text), [4, 3, 1, null, null], words),
               "1. apple#4?? 2. bee#3 cat#1 { [%clk 0:00:41] } 3. PASS dog *");
});

test("the first turn's number comes from the game's start", () => {
  assert.deepEqual(read('[Start "3."]\n\n3. apple bee 4. cat *').moves, ["apple", "bee", "cat"]);
  assert.deepEqual(read('[Start "2..."]\n\n2... apple 3. bee *').moves, ["apple", "bee"]);
  assert.throws(() => read('[Start "3."]\n\n1. apple *'), /turn 1\. where the notation gives turn 3\./);
  assert.throws(() => read("1... apple *"), /turn 1\.\.\. where the notation gives turn 1\./);
});

test("a game with no set-up start refuses a Position tag, at the tag", () => {
  const standard: Notation<number | null> = { ...words, start: undefined };
  const refused = (text: string) => {
    try { readRecord(text, standard); } catch (e) { assert.ok(e instanceof RecordError); return [e.message, e.offset]; }
    assert.fail(`no error: ${text}`);
  };
  const message = "this site reads a game from the standard start only: remove the Position tag";
  assert.deepEqual(refused('[Event "x"]\n[Position "something"]\n\n5. apple *'), [message, 12]); // before the turn's number
  assert.deepEqual(refused('[Position "something"]\n\napple'), [message, 0]);
  assert.deepEqual(readRecord('[Position "?"]\n[Round "-"]\n\n1. apple *', standard).moves, ["apple"]);
  assert.deepEqual(read('[Position "something"]\n\n1. apple *').moves, ["apple"]); // a game with a start reads it
});

test("errors name what is wrong and where", () => {
  assert.deepEqual(at("1. apple 2. bee b4"), ['"b4" is not a word, a turn label or a result', 16]);
  assert.deepEqual(at("1. apple#0!"), ['"apple#0!": a move that takes nothing has no mark', 3]);
  assert.deepEqual(at("1. apple 3. bee"), ["the record gives turn 3 where the notation gives turn 2", 9]);
  assert.deepEqual(at("1. apple *  2. bee"), ["nothing may follow the result (*)", 12]);
  assert.deepEqual(at('1. apple [Blue "x"]'), ["tags come before the moves", 9]);
  assert.deepEqual(at("1. apple (2. bee"), ["a ( has no closing )", 16]);
  assert.deepEqual(at("1. apple ) 2. bee"), ["a ) has no opening (", 9]);
  assert.deepEqual(at(""), ["the record has no moves", 0]);
});

test("a refused word stands first, in quotes, and the site's own words end the sentence", () => {
  assert.deepEqual(at("1. apple b9?"), ['"b9?" is not a word, a turn label or a result', 9]);
  assert.equal(refusedWord("a9?", "not a move"), '"a9?" is not a move');
  assert.equal(refusedWord("3a1", "a placement has no count"), '"3a1": a placement has no count');
  assert.equal(quotedTag("Size", "9"), 'the Size tag "9"');
  assert.equal(quotedTag("Size", "who?"), 'the Size tag "who?"');
});

test("a player's text in quotes: as it is written, and a long one cut", () => {
  // A quote or a line break in the text stays: the quotes around the text are the first and the last.
  assert.deepEqual([quoted('a9"'), quoted("a\nb"), quoted("")], ['"a9""', '"a\nb"', '""']);
  assert.equal(quoted("x".repeat(100)), `"${"x".repeat(100)}"`);
  assert.equal(quoted("x".repeat(5000)), `"${"x".repeat(100)}…"`);
  assert.equal(quoted("😀".repeat(101)), `"${"😀".repeat(100)}…"`); // no half of a character
  assert.equal(quoted("a\n".repeat(51)), `"${"a\n".repeat(50)}…"`); // a line break counts as any character
  assert.equal(at(`1. ${"x9".repeat(2500)}`)[0], `"${"x9".repeat(50)}…" is not a word, a turn label or a result`);
});

test("a mark that turns the text's direction shows as \uFFFD, so that the site's words after it keep theirs", () => {
  // The word's place is still its place in the player's text.
  assert.deepEqual(at("1. apple b\u202E9"), ['"b\uFFFD9" is not a word, a turn label or a result', 9]);
  assert.equal(quotedTag("Komi", "\u202A5\u202C"), 'the Komi tag "\uFFFD5\uFFFD"');
  assert.equal(quoted("\u2067a\u2069"), '"\uFFFDa\uFFFD"');
  assert.equal(quoted("שלום é"), '"שלום é"'); // letters written from the right turn no other word
});

test("a ] or a } that nothing opened is a RecordError at that character", () => {
  assert.deepEqual(at("1. a ] b"), ["a ] has no opening [", 5]);
  assert.deepEqual(at("1. a } b"), ["a } has no opening {", 5]);
  assert.deepEqual(at("]"), ["a ] has no opening [", 0]);
  assert.deepEqual(at("}"), ["a } has no opening {", 0]);
  assert.deepEqual(at("1. apple] 2. bee"), ["a ] has no opening [", 8]);
});

test("any short mix of brackets, quotes and spaces gives a record or a RecordError, never another error", () => {
  const alphabet = ["[", "]", "{", "}", "(", ")", '"', " ", "1.", "apple", "*", "\n"];
  const ptn: Ptn = { result: w => (w === "*" ? "*" : null), tagName: n => n, tagsProblem: () => null };
  const check = (text: string) => {
    for (const notation of [words, { ...words, ptn }]) {
      try { readRecord(text, notation); } catch (e) {
        assert.ok(e instanceof RecordError, `${JSON.stringify(text)}: ${e}`);
      }
    }
  };
  const walk = (prefix: string, left: number) => {
    check(prefix);
    if (left) for (const a of alphabet) walk(prefix + a, left - 1);
  };
  walk("", 4);
});

test("the Komi tag: Red's starting score, 0 without it, and an error where it is not a komi", () => {
  assert.equal(read("1. apple *").komi, 0);
  assert.equal(read('[Komi "300"]\n\n1. apple *').komi, 300);
  assert.equal(read('[Komi "-120.5"]\n\n1. apple *').komi, -120.5);
  assert.equal(read('[Komi "+7"]\n\n1. apple *').komi, 7);
  for (const none of ["", "?", "-", "0", "-0"]) assert.equal(read(`[Komi "${none}"]\n\n1. apple *`).komi, 0);
  for (const bad of ["6.25", "abc", "1e3", "300 points", "123456"]) {
    assert.throws(() => read(`[Event "x"]\n[Komi "${bad}"]\n\n1. apple *`),
                  (e: unknown) => e instanceof RecordError && e.offset === 12 && e.message.includes("Komi"));
  }
  assert.equal(komiOf("nonsense"), null);
});

test("a komi's limit in the site's numbers, and why a komi passes it", () => {
  assert.equal(komiRange(90_980), "from -90,980 to 90,980 points");
  assert.equal(komiLimitProblem(5052, 5052, "5052"), null);
  assert.equal(komiLimitProblem(-5052, 5052, "-5052"), null);
  // The komi as its source writes it
  assert.equal(komiLimitProblem(5052.5, 5052, "+5052.5"), 'the Komi tag "+5052.5" must be from -5,052 to 5,052 points');
  assert.equal(komiLimitProblem(-6000, 5052, -6000, "the file's komi"),
    'the file\'s komi "-6000" must be from -5,052 to 5,052 points');
});

test("a game that names no unit for its komi (null): each message has the number alone", () => {
  assert.equal(komiRange(5052, null), "from -5,052 to 5,052");
  assert.equal(komiLimitProblem(6000, 5052, 6000, undefined, null), 'the Komi tag "6000" must be from -5,052 to 5,052');
  assert.deepEqual([komiKind(null), komiKind("points")], ["a whole or half number", "a number of points, whole or half"]);
  const plain = { ...words, maxKomi: 5052, komiWords: { unit: null, example: "300" } };
  assert.throws(() => readRecord('[Komi "6000"]\n\n1. apple *', plain), /: the Komi tag "6000" must be from -5,052 to 5,052$/);
  assert.throws(() => readRecord('[Komi "x"]\n\n1. apple *', plain),
                /: the Komi tag "x" must be a whole or half number, such as "300" or "-300"$/);
});

test("a game's limit on the komi: a Komi tag beyond it is an error that names the limit, thousands separated", () => {
  const limited = (text: string) => readRecord(text, { ...words, maxKomi: 5000 });
  assert.equal(limited('[Komi "5000"]\n\n1. apple *').komi, 5000);
  assert.equal(limited('[Komi "-5000"]\n\n1. apple *').komi, -5000);
  for (const beyond of ["5000.5", "-5001", "99999"]) {
    assert.throws(() => limited(`[Event "x"]\n[Komi "${beyond}"]\n\n1. apple *`),
                  (e: unknown) => e instanceof RecordError && e.offset === 12 &&
                    e.message === `the Komi tag "${beyond}" must be from -5,000 to 5,000 points`);
  }
  // A value that is not a komi keeps its own error, and a game without a limit takes what the reader takes.
  assert.throws(() => limited('[Komi "abc"]\n\n1. apple *'), /whole or half/);
  assert.equal(read('[Komi "99999"]\n\n1. apple *').komi, 99999);
});

/** Numbers of whole and half points that are too large for any game: from 6 digits to more than a number holds. */
const HUGE = ["100000", "-100000", "+100000.5", "1".repeat(17), "1".repeat(22), "9".repeat(400), `-${"9".repeat(400)}.5`];

test("a komi of any number of digits is a number: beyond the game's limit, the error names the limit", () => {
  const bySize = { ...words, maxKomi: () => 5000 };
  for (const komi of HUGE) for (const notation of [{ ...words, maxKomi: 5000 }, bySize])
    assert.throws(() => readRecord(`[Event "x"]\n[Komi "${komi}"]\n\n1. apple *`, notation), (e: unknown) =>
      e instanceof RecordError && e.offset === 12 && e.message === `the Komi tag ${quoted(komi)} must be from -5,000 to 5,000 points`);
  // Zeros before a number do not change it.
  assert.equal(read('[Komi "000005"]\n\n1. apple *').komi, 5);
  assert.equal(read(`[Komi "-${"0".repeat(400)}7.5"]\n\n1. apple *`).komi, -7.5);
  assert.equal(read('[Komi "-000000"]\n\n1. apple *').komi, 0);
});

test("a game with no komi limit of its own takes no komi beyond 99,999.5, and never Infinity", () => {
  // Mistak's limit is Infinity for a size that its network does not learn.
  for (const komi of HUGE) for (const notation of [words, { ...words, maxKomi: () => Infinity }])
    assert.throws(() => readRecord(`[Komi "${komi}"]\n\n1. apple *`, notation),
                  { message: `the Komi tag ${quoted(komi)} must be from -99,999.5 to 99,999.5 points` });
  assert.equal(read('[Komi "-99999.5"]\n\n1. apple *').komi, -99999.5);
  assert.equal(komiLimitProblem(Infinity, Infinity, "x"), 'the Komi tag "x" must be from -99,999.5 to 99,999.5 points');
});

test("a game of several board sizes: each size's komi limit, by the record's tags, in either order", () => {
  // Tak's limit depends on the size (Mistak's design 34, item 8): here 2 on 5x5 and 4 on 6x6, by a `Size` tag.
  const bySize = (text: string) =>
    readRecord(text, { ...words, maxKomi: tags => (tags.Size === "6" ? 4 : 2) });
  assert.equal(bySize('[Size "6"]\n[Komi "4"]\n\n1. apple *').komi, 4);
  assert.equal(bySize('[Komi "4"]\n[Size "6"]\n\n1. apple *').komi, 4); // the size after the komi
  assert.equal(bySize('[Size "5"]\n[Komi "2"]\n\n1. apple *').komi, 2);
  for (const text of ['[Size "5"]\n[Komi "4"]\n\n1. apple *', '[Komi "4"]\n[Size "5"]\n\n1. apple *'])
    assert.throws(() => bySize(text), (e: unknown) => e instanceof RecordError &&
      e.offset === text.indexOf("[Komi") && e.message === 'the Komi tag "4" must be from -2 to 2 points');
  // A record of tags alone ends its tags at its end: the komi's error comes before "no moves".
  assert.throws(() => bySize('[Komi "4"]\n[Size "5"]'), /from -2 to 2 points/);
});

test("isKomi: a number that a Komi tag can give, whole or half points, to 99,999.5 either way", () => {
  for (const n of [0, 300, -300, 120.5, -0.5, 99999.5]) assert.equal(isKomi(n), true, String(n));
  for (const n of [6.25, 1e5, -1e5, 1e6, 1e17, 1e22, NaN, Infinity, -Infinity, "300", null, undefined]) assert.equal(isKomi(n), false, String(n));
});

test("setUpRefusal: the site's name in the text that sends a set-up start to the Analysis board", () => {
  assert.equal(setUpRefusal("A site"),
    "This game starts from another position. A site reviews only games from the standard start. Open this game on the Analysis board.");
});

test("startTags: a set-up start's Position tag, then a komi's Komi tag, each only when there is one", () => {
  // None at komi 0, so that a game at 0 records as before the komi.
  assert.deepEqual(startTags(null, 0), {});
  assert.deepEqual(startTags(undefined), {});
  assert.deepEqual(startTags("a b c", 0), { Position: "a b c" });
  assert.deepEqual(startTags(null, -300), { Komi: "-300" });
  assert.deepEqual(Object.entries(startTags("a b c", 300)), [["Position", "a b c"], ["Komi", "300"]]);
});

test("withTags: tags before a text in their order, in the form that writeTags writes, each followed by its separator", () => {
  assert.equal(withTags("apple", startTags("a b", -300)), '[Position "a b"]\n[Komi "-300"]\napple');
  assert.equal(withTags("apple bee", startTags(null, 120.5), " "), '[Komi "120.5"] apple bee');
  assert.equal(withTags("apple", {}), "apple");
  // A quote or a backslash in a value is escaped, as writeTags escapes it, and the reader reads it back.
  const odd = 'a "b" \\c';
  assert.equal(withTags("", { Event: odd }, ""), writeTags({ Event: odd }).split("\n")[0]);
  assert.equal(read(withTags("1. apple *", { Event: odd })).tags.Event, odd);
});

test("komiPrefix: what a game's id covers before its moves at a komi, nothing at komi 0", () => {
  assert.equal(komiPrefix(0), "");
  assert.equal(komiPrefix(-300), "komi -300 | ");
  assert.equal(komiPrefix(120.5), "komi 120.5 | ");
});

test("a record written and read back", () => {
  const moves = ["apple", "bee#2", "cat", "pass", "dog"];
  const text = writeRecord({ Blue: "ann", Red: "bob" }, moves, [{ number: 1, moves: 1 }, { number: 2, moves: 2 }, { number: 3, moves: 2 }], "r+R");
  assert.match(text, /^\[Event "\?"\]\n\[Site "\?"\]\n\[Date "\?\?\?\?\.\?\?\.\?\?"\]\n\[Round "-"\]\n\[Blue "ann"\]\n\[Red "bob"\]\n\[Result "r\+R"\]\n\n1\. apple 2\. bee#2 cat 3\. pass dog r\+R\n$/);
  const r = read(text);
  assert.deepEqual([r.moves, r.marked, r.result], [["apple", "bee", "cat", "pass", "dog"], [null, 2, null, null, null], "r+R"]);
});

test("the result that a word gives, or null for a word that is not a result", () => {
  for (const word of ["b+28", "r+0.5", "b+R", "r+R", "b+F", "r+F", "0", "*"]) assert.equal(readResult(word), word);
  for (const word of ["?", "1-0", "", "-", "b+", "b+12 r+5", " b+12"]) assert.equal(readResult(word), null, `"${word}"`);
});

test("the ending that a result says: the winner, and the margin or how the game ended", () => {
  assert.deepEqual(readEnding("b+28.5"), { winner: 0, margin: 28.5 });
  assert.deepEqual(readEnding("r+3"), { winner: 1, margin: 3 });
  assert.deepEqual(readEnding("0"), { winner: null, margin: 0 });
  assert.deepEqual(readEnding("b+R"), { winner: 0, by: "R" });
  assert.deepEqual(readEnding("r+F"), { winner: 1, by: "F" });
  for (const word of ["*", "?", "-", "", "b+", "1-0", " b+12"]) assert.equal(readEnding(word), null, `"${word}"`);
});

test("a record's result: the word that ends its moves, else its Result tag's, and a tag that says no ending is none", () => {
  const result = (tag: string, end = "") => read(`[Result "${tag}"]\n\n1. apple 2. bee${end}`).result;
  for (const tag of ["b+28.5", "r+R", "b+F", "0"]) {
    assert.equal(result(tag), tag);
    assert.equal(result(` ${tag} `), tag, "spaces around it");
    assert.equal(result(tag, " r+1"), "r+1", "the moves' end wins, with no error");
    assert.equal(result(tag, " *"), "*", "also when it is no result");
  }
  for (const tag of ["?", "-", "", " ", "*", "unknown", "1-0"]) {
    assert.equal(result(tag), null, `"${tag}"`);
    assert.equal(result(tag, " b+R"), "b+R", `"${tag}", with a result after the moves`);
  }
  assert.equal(read("1. apple 2. bee").result, null);
  const { result: tagged, tags, moves } = read('[Result " b+R "]\n\n1. apple');
  assert.deepEqual([tagged, tags.Result, moves], ["b+R", " b+R ", ["apple"]]); // the tag stays as the record writes it
});

test("a record written with a Result tag that differs from the result after its moves", () => {
  const text = writeRecord({ Blue: "ann", Result: "b+1" }, ["apple"], [{ number: 1, moves: 1 }], "*", "?");
  assert.match(text, /^\[Result "\?"\]\n\n1\. apple \*\n$/m);
  const { result, tags } = read(text);
  assert.deepEqual([result, tags.Result], ["*", "?"]);
});

test("a start given apart becomes the record's Position tag, unless the record has one", () => {
  assert.equal(withStartTag("apple bee", "a start"), '[Position "a start"]\napple bee');
  assert.equal(withStartTag('[Position "its own"]\napple', "a start"), '[Position "its own"]\napple');
  assert.equal(withStartTag("apple", undefined), "apple"); // the standard start
});

test("an engine's refusal is about the box of the field that it names, and of no box for another field", () => {
  assert.deepEqual([{ field: "position" }, { field: "moves" }, { field: "komi" }, {}].map(refusedBox),
                   ["position", "moves", undefined, undefined]);
});

test("an Import's refusal names the position only for a problem of a position given apart, and else the moves", () => {
  assert.equal(refusedPart("a start", "position"), "this position");
  assert.equal(refusedPart("", "position"), "these moves"); // the start in the moves' own tag
  assert.equal(refusedPart("a start", "moves"), "these moves");
  assert.equal(refusedPart("a start"), "these moves"); // about no one box
});

test("a pasted record's problem says where it is in the pasted text, without the start's tag, and is about the moves", () => {
  const problem = (text: string) => { try { read(text); } catch (e) { return e as RecordError; } throw new Error("read"); };
  const pasted = "apple\nbee 9z", tagged = withStartTag(pasted, "x");
  assert.equal(pastedError(problem(pasted), pasted, pasted).message, '"9z" is not a word, a turn label or a result (line 2, column 5).');
  const { message, box } = pastedError(problem(tagged), pasted, tagged);
  assert.deepEqual([message, box], ['"9z" is not a word, a turn label or a result (line 2, column 5).', "moves"]);
});

test("a problem that ends with what to do: the place follows the fault, and what to do comes after it", () => {
  const shown = (e: RecordError) => pastedError(e, "a\nb c", "a\nb c").message;
  assert.equal(shown(new RecordError("a comma has no word. Write x for none", 4, "Write x for none")),
               "a comma has no word (line 2, column 3). Write x for none.");
  // A player's text can hold a full stop and a blank, and the words of what to do: the place stays after the fault.
  assert.equal(shown(new RecordError('the Start tag "a. B. Write x for none": a comma has no word. Write x for none', 4, "Write x for none")),
               'the Start tag "a. B. Write x for none": a comma has no word (line 2, column 3). Write x for none.');
  assert.equal(shown(new RecordError('the Start tag "a. B" is not a start', 4)),
               'the Start tag "a. B" is not a start (line 2, column 3).');
});

test("a PTN game's tag gives what to do with its problem, and the message holds both", () => {
  const ptn: Ptn = { result: () => null, tagName: n => n,
                     tagsProblem: () => ({ tag: "Start", problem: "no start. Write 1", todo: "Write 1" }) };
  assert.throws(() => readRecord('[Event "x"]\n[Start "q"]\n\napple', { ...words, ptn }),
                { message: "no start. Write 1", offset: 12, todo: "Write 1" });
});

test("a first number that is not the start's is about no one box, and each later problem is about the moves", () => {
  const box = (text: string) => { try { read(text); } catch (e) { return pastedError(e as RecordError, text, text).box; } throw new Error("read"); };
  for (const before of ["", '[Event "a. 1"]\n\n', "{1. a note}\n"]) assert.equal(box(`${before}7. apple`), undefined, before);
  assert.deepEqual(["1. apple 7. bee", "7z", '[Event "x"]', "[7. apple"].map(box), Array(4).fill("moves"));
});

test("the game's own page comes from a web address in Site, and from nothing else", () => {
  assert.deepEqual(gamePage({ Site: "https://www.enclosuregame.com/game/abc" }), { href: "https://www.enclosuregame.com/game/abc", host: "enclosuregame.com" });
  assert.equal(gamePage({ Site: "meaf.us" }), null);
  assert.equal(gamePage({ Site: "javascript:alert(1)" }), null);
  assert.equal(gamePage({}), null);
});
