// How the lists write a note's moves in glyphs (game.ts, inGlyphs): a middle dot between two moves side by side. A
// game's result in words (resultText, smallMargin, endingWords), and the three chances of a game with draws (winParts).
// The rule for a draw has its own tests (@abstractclass/analysis's result.test.ts).
// Run: npm test.
import { test } from "node:test";
import assert from "node:assert/strict";
import { advantageLines, cardWord, endingWords, fmtScore, GLYPH_SEPARATOR, inGlyphs, resultOfScores, resultText, smallMargin,
         winParts, winPartsNote, winPartsText, type NotePart, type ViewGame, type ViewTypes } from "./game.ts";
import type { ReviewData } from "@abstractclass/analysis/model.ts";

/** A move as a note names it: an object, as each game's played move is. */
const move = (name: string) => ({ player: 0, edge: name }) as unknown as NotePart<ViewTypes>;

test("in glyphs, a turn's two moves in a note have a middle dot between them; the note keeps its space", () => {
  const note: NotePart<ViewTypes>[] = ["Mistake. ", move("a"), " ", move("b"), " was best."];
  assert.deepEqual(inGlyphs(note), ["Mistake. ", note[1], GLYPH_SEPARATOR, note[3], " was best."]);
  assert.equal(GLYPH_SEPARATOR, " · ");
  assert.deepEqual(note, ["Mistake. ", note[1], " ", note[3], " was best."]); // the note's own parts are unchanged
});

test("a note of one move, a note of text, and the text round the moves keep their spaces", () => {
  const one: NotePart<ViewTypes>[] = ["Mistake. ", move("a"), " was best."];
  assert.deepEqual(inGlyphs(one), one);
  assert.deepEqual(inGlyphs(["Best."]), ["Best."]);
  const words: NotePart<ViewTypes>[] = [move("a"), " or ", move("b")]; // not a space alone: the note's own words
  assert.deepEqual(inGlyphs(words), words);
});

test("a result in words: a draw on a tie, else the winner and the margin in the game's format, with no unit", () => {
  const halves = (m: number) => m.toFixed(1), whole = (m: number) => String(Math.round(m));
  assert.equal(resultText(resultOfScores([20, 20]), halves), "A draw");
  assert.equal(resultText(resultOfScores([40, 12.5]), halves), "Blue won by 27.5");
  assert.equal(resultText(resultOfScores([3, 27]), whole), "Red won by 24");
});

test("a margin that one decimal writes as 0.0 takes the decimals that it needs, up to six: never \"0.0\"", () => {
  assert.deepEqual([0.03, 0.0349, 0.0004, 0.000001].map(smallMargin), ["0.03", "0.03", "0.0004", "0.000001"]);
  for (const m of [0.05, 0.1, 27.5]) assert.equal(smallMargin(m), undefined, `${m}`); // one decimal writes these
});

test("a game's outcome in words: by the scores when the rules ended it, else as its record says", () => {
  type Data = Parameters<typeof endingWords>[0];
  const data = (blue: number, red: number, result: string | null) =>
    ({ moves: [{}, {}], result: { blue, red }, ending: { result } }) as Data;
  const ending = (over: boolean, d: Data) => endingWords(d, over, "move", m => m.toFixed(1));
  assert.equal(ending(true, data(40, 12.5, "b+27.5")), "Blue won by 27.5");
  assert.equal(ending(true, data(20, 20, "0")), "A draw");
  assert.equal(ending(false, data(3, 9, "r+12")), "Red won by 12.0"); // the record's result, not the scores
  assert.equal(ending(false, data(3, 9, "0")), "A draw");
  assert.equal(ending(false, data(3, 9, "b+R")), "Blue won: Red resigned after move 2");
  assert.equal(ending(false, data(3, 9, "r+F")), "Red won: Blue left the game after move 2");
  assert.equal(ending(false, data(3, 9, "*")), "Unfinished after move 2");
  assert.equal(ending(false, data(3, 9, null)), "Unfinished after move 2");
});

test("a game's outcome in words takes the model's end rule: its type gives no position's `over`", () => {
  type EndingOf = ViewGame<ViewTypes>["ending"];
  // The type check is the test: it fails where a line marked below has no error.
  const byModel: EndingOf = (data, endedByRules) => (endedByRules ? "the rules" : `the record: ${data.ending?.result}`);
  // @ts-expect-error A game's words cannot read the end from the last position.
  const byPosition: EndingOf = data => String(data.positions[data.moves.length]?.over);
  // @ts-expect-error Nor can they ask for the whole data, whose positions have `over`.
  const byWholeData: EndingOf = (data: ReviewData<ViewTypes>) => String(data.positions.length);
  const data = { moves: [], positions: [], ending: { result: "b+R" } } as unknown as Parameters<EndingOf>[0];
  assert.deepEqual([byModel(data, true), byModel(data, false)], ["the rules", "the record: b+R"]);
  assert.equal(typeof byPosition, typeof byWholeData);
});

test("the game's own result in words: the words that the game gives, with no margin", () => {
  const whole = (m: number) => String(Math.round(m));
  assert.equal(resultText({ winner: 0, words: "White won by a road" }, whole), "White won by a road");
  assert.equal(resultText({ winner: null, words: "A draw: 50 plies" }, whole), "A draw: 50 plies");
});

test("a game's outcome in words: the last position's own result, then the record's own, before the scores", () => {
  type Data = Parameters<typeof endingWords>[0];
  const road = { winner: 1, words: "Black won by a road" } as const, resigned = { winner: 0, words: "White won: Black resigned" } as const;
  const data = (over: boolean, result?: typeof road, own?: typeof resigned): Data =>
    ({ moves: [{}, {}], result: { blue: 9, red: 4 }, positions: [{}, {}, { player: 0, over, scores: [9, 4], ...(result ? { result } : {}) }],
       ending: { result: "1-0", ...(own ? { own } : {}) } }) as unknown as Data;
  const ending = (d: Data, over: boolean) => endingWords(d, over, "move", m => m.toFixed(1));
  assert.equal(ending(data(true, road), true), "Black won by a road"); // the scores favour the loser
  assert.equal(ending(data(true, road, resigned), true), "Black won by a road"); // what the rules say, not the record
  assert.equal(ending(data(true), true), "Blue won by 5.0"); // a flat win: by the scores
  assert.equal(ending(data(false, undefined, resigned), false), "White won: Black resigned");
  assert.equal(ending(data(false), false), "Unfinished after move 2"); // the shared code does not read "1-0"
});

test("the players' names: the game's where it gives them (Tak's White and Black), else Blue and Red", () => {
  type Data = Parameters<typeof endingWords>[0];
  const names = ["White", "Black"] as const, halves = (m: number) => m.toFixed(1);
  assert.equal(resultText(resultOfScores([40, 12.5]), halves, names), "White won by 27.5");
  assert.equal(resultText(resultOfScores([3, 27]), halves, names), "Black won by 24.0");
  assert.equal(resultText(resultOfScores([3, 27]), halves), "Red won by 24.0");
  const data = (result: string, over = false) =>
    ({ moves: [{}, {}], result: { blue: 9, red: 4 }, positions: [{}, {}, { player: 0, over, scores: [9, 4] }],
       ending: { result } }) as unknown as Data;
  assert.equal(endingWords(data("b+R"), false, "move", halves, names), "White won: Black resigned after move 2");
  assert.equal(endingWords(data("r+F"), false, "move", halves, names), "Black won: White left the game after move 2");
  assert.equal(endingWords(data("", true), true, "move", halves, names), "White won by 5.0");
  assert.equal(endingWords(data("b+R"), false, "move", halves), "Blue won: Red resigned after move 2");
  assert.equal(endingWords(data("", true), true, "move", halves), "Blue won by 5.0");
});

test("the word after a card's number: the singular where the card writes 1, and a word without one stays", () => {
  const card = (n: number, word?: string, one?: string) => `${fmtScore(n)} ${cardWord(n, word, one)}`;
  // Cyanotype, which names no word. A score can have halves
  assert.deepEqual([0, 0.5, 1, 1.4, 1.5, 2, 1001].map(n => card(n)),
                   ["0 points", "1 point", "1 point", "1 point", "2 points", "2 points", "1,001 points"]);
  assert.deepEqual([0, 1, 2].map(n => card(n, "stars", "star")), ["0 stars", "1 star", "2 stars"]); // Cyanotype's second
  assert.deepEqual([0, 1, 2, 21].map(n => card(n, "flats", "flat")), ["0 flats", "1 flat", "2 flats", "21 flats"]);
  assert.deepEqual([0, 0.5, 1, 2].map(n => card(n, "gold")), ["0 gold", "1 gold", "1 gold", "2 gold"]);
});

test("the chart's lines: Hedge School's and Cyanotype's as on dev; Tak's names its score and has no second line", () => {
  const move = { opponent: "enemy", move: "edge", moves: "edges", Move: "Edge" };
  const area = { legend: "Area difference", setting: "Area line", help: "Shown when a review opens: the difference of the areas each player encloses, above the middle when Blue's is larger. Its box under the chart shows or hides it for the moment.", swatch: "bg-area", tint: "accent-area" };
  const stars = { ...area, legend: "Star difference", setting: "Star line" };
  const second = (chart?: typeof area) => ({ of: () => [1, 2] as const, word: "area", title: "", after: "", name: "Area", ...(chart ? { chart } : {}) });
  const dev = { legend: "Score difference", name: "Score", setting: "Score line",
                help: "Shown when a review opens: the score difference after each edge, above the middle when Blue leads. Its box under the chart shows or hides it for the moment." };
  assert.deepEqual(advantageLines({ words: move, second: second(area) }, "Blue"), { score: dev, second: area }); // Hedge School
  assert.deepEqual(advantageLines({ words: { ...move, move: "move" }, second: second(stars) }, "Blue"),
                   { score: { ...dev, help: dev.help.replace("each edge", "each move") }, second: stars }); // Cyanotype
  const flats = { legend: "Flat count difference", name: "Flat count", setting: "Flat count line", help: "…" };
  assert.deepEqual(advantageLines({ words: move, second: second(), score: { word: "flats", chart: flats } }, "White"),
                   { score: flats, second: null }); // Tak
});

test("a game with draws: the three chances add up to 1, from a win chance that counts a draw as half", () => {
  const p = winParts(0.52, 0.42)!;
  assert.equal(p.draw, 0.42);
  assert.ok(Math.abs(p.blue - 0.31) < 1e-12, `Blue's win ${p.blue}`);
  assert.ok(Math.abs(p.red - 0.27) < 1e-12, `Red's win ${p.red}`);
  assert.ok(Math.abs(p.blue + p.draw + p.red - 1) < 1e-12);
  assert.equal(winPartsNote(p, ["White", "Black"]), "White wins 31.0% · Draw 42.0% · Black wins 27.0%");
  assert.equal(winPartsNote(winParts(0.5, 0)!), "Blue wins 50.0% · Draw 0.0% · Red wins 50.0%");
});

test("a game with draws: a side's win that the engine's rounding puts below 0 is 0, and the draw keeps its chance", () => {
  // A stored pair, each rounded to 9 digits: 0.012345679 − 0.024691359 / 2 is −0.0000000005
  const stored = winParts(0.012345679, 0.024691359)!;
  assert.ok(0.012345679 - 0.024691359 / 2 < 0);
  assert.equal(stored.blue, 0);
  assert.equal(stored.draw, 0.024691359);
  assert.ok(stored.red >= 0 && stored.red <= 1 && Math.abs(stored.blue + stored.draw + stored.red - 1) < 1e-12);
  assert.deepEqual(winParts(0.005, 0.03), { blue: 0, draw: 0.03, red: 0.97 });
  assert.deepEqual(winParts(0.995, 0.03), { blue: 0.97, draw: 0.03, red: 0 });
  assert.deepEqual(winParts(0.5, 1), { blue: 0, draw: 1, red: 0 });
});

test("the three chances as text add up to 100.0%, by the largest remainder in tenths of a percent", () => {
  assert.deepEqual(winPartsText(winParts(0.52, 0.42)!), { blue: "31.0%", draw: "42.0%", red: "27.0%" });
  // Each rounded alone: 12.3% + 44.4% + 43.2% = 99.9%. The tenth left goes to Blue's 0.47, the largest remainder.
  assert.deepEqual(winPartsText({ blue: 0.12347, draw: 0.44445, red: 0.43208 }),
                   { blue: "12.4%", draw: "44.4%", red: "43.2%" });
  // Three equal remainders: the tenth goes to the first, Blue's
  assert.deepEqual(winPartsText({ blue: 1 / 3, draw: 1 / 3, red: 1 / 3 }), { blue: "33.4%", draw: "33.3%", red: "33.3%" });
});

test("the three chances as text: chancePct's rule holds where the largest remainder would write 0.0% or 100.0%", () => {
  // 0.04%, 0.03% and 99.93%: the largest remainder gives 0.1%, 0.0% and 99.9%. The draw is above 0, so it reads <0.1%.
  assert.deepEqual(winPartsText({ blue: 0.0004, draw: 0.0003, red: 0.9993 }),
                   { blue: "0.1%", draw: "<0.1%", red: "99.9%" });
  // 99.996%, 0.002% and 0.002%: the largest remainder gives 100.0%, 0.0% and 0.0%, and none of them is exact
  assert.deepEqual(winPartsText({ blue: 0.99996, draw: 0.00002, red: 0.00002 }),
                   { blue: ">99.9%", draw: "<0.1%", red: "<0.1%" });
  assert.deepEqual(winPartsText({ blue: 1, draw: 0, red: 0 }), { blue: "100.0%", draw: "0.0%", red: "0.0%" });
  assert.deepEqual(winPartsText({ blue: 0, draw: 1, red: 0 }), { blue: "0.0%", draw: "100.0%", red: "0.0%" });
});

test("the three chances in whole percents: the same rule, adding up to 100%, with its two limits", () => {
  // 35.1%, 34.4% and 30.5%: the percent left goes to Red's 0.5, the largest remainder
  assert.deepEqual(winPartsText({ blue: 0.351, draw: 0.344, red: 0.305 }, 0), { blue: "35%", draw: "34%", red: "31%" });
  // Three equal remainders, and two: the percent goes to the first, Blue's, then to the draw's
  assert.deepEqual(winPartsText({ blue: 1 / 3, draw: 1 / 3, red: 1 / 3 }, 0), { blue: "34%", draw: "33%", red: "33%" });
  assert.deepEqual(winPartsText({ blue: 0.25, draw: 0.375, red: 0.375 }, 0), { blue: "25%", draw: "38%", red: "37%" });
  // Two halves and no draw. And 100 * 0.29 is a little below 29 in floating point: the remainders give it back
  assert.deepEqual(winPartsText({ blue: 0.5, draw: 0, red: 0.5 }, 0), { blue: "50%", draw: "0%", red: "50%" });
  assert.deepEqual(winPartsText({ blue: 0.29, draw: 0.42, red: 0.29 }, 0), { blue: "29%", draw: "42%", red: "29%" });
  // 0.4%, 0.3% and 99.3%: the largest remainder gives 1%, 0% and 99%. The draw is above 0, so it reads <1%.
  assert.deepEqual(winPartsText({ blue: 0.004, draw: 0.003, red: 0.993 }, 0), { blue: "1%", draw: "<1%", red: "99%" });
  // 99.4%, 0.3% and 0.3%: the largest remainder gives 100%, 0% and 0%, and none of them is exact
  assert.deepEqual(winPartsText({ blue: 0.994, draw: 0.003, red: 0.003 }, 0), { blue: ">99%", draw: "<1%", red: "<1%" });
  assert.deepEqual(winPartsText({ blue: 1, draw: 0, red: 0 }, 0), { blue: "100%", draw: "0%", red: "0%" });
  assert.deepEqual(winPartsText({ blue: 0, draw: 1, red: 0 }, 0), { blue: "0%", draw: "100%", red: "0%" });
});

test("no draw chance, or no win chance: no three chances, so the bar keeps its two parts", () => {
  assert.equal(winParts(0.5, undefined), null);
  assert.equal(winParts(Number.NaN, 0.2), null);
});
