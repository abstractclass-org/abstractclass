// Checks the words of learning from mistakes' card (learnText.ts) against the table of the design
// (docs/design/35-learning-from-mistakes.md, item 3), read from the document, so that the two stay one. Run: npm test.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import type { Hint, LearnState, LearnStep, Outcome, Verdict } from "@abstractclass/analysis/learn.ts";
import type { Words } from "@abstractclass/analysis/testing/game.ts";
import { LEARN_BUTTONS, learnButtonText, learnText, type LearnWords } from "./learnText.ts";

/** The design's table, by state: its text and its buttons. */
const table = new Map(readFileSync(new URL("../../../docs/design/35-learning-from-mistakes.md", import.meta.url), "utf8")
  .split(/\r?\n/).map(line => line.split("|").slice(1, -1).map(cell => cell.trim())).filter(cells => cells.length === 3)
  .map(([state, text, buttons]) => [state, { text: /^"(.*)"/.exec(text)?.[1] ?? "", buttons: buttons.split(", ").filter(Boolean) }]));

const ROWS: Record<LearnStep, string> = {
  none: "No moments", find: "Find", first: "After a first edge", waiting: "Waiting for a worker", evaluating: "Evaluating",
  deeper: "Not accepted at the first look (item 4)", off: "The engine is off", refused: "Refused", game: "The game's turn",
  accepted: "Accepted", best: "The engine's best turn", solution: "Solution", elsewhere: "Another position", end: "End",
};
/** The buttons of the design's row `state`, but for the title's Close. */
const buttons = (state: string) => table.get(state)?.buttons.filter(b => b !== "Close");

const WORDS = { side: "Blue", enemy: "Red", unit: "turn", move: "edge", played: "7. G10-J13 H13-L14", first: "N9-Q10", best: "N9-Q10 M6-N9",
                answer: "N12-Q11 Q11-R10", ring: "N9" };
const BUTTON = { other: "Red", unit: "turn", opponent: "enemy" };
const VERDICTS: Partial<Record<LearnStep, Verdict>> = {
  refused: { kind: "refused", loss: 0.1234, label: "mistake" }, accepted: { kind: "accepted", loss: 0.0118, label: "good" },
};
/** The state at the first of six mistakes, or at mistake `at`. */
const state = (step: LearnStep, outcomes: Outcome[] = ["solved", "solved", "solved", "solved", "shown", "skipped"], at = 0) =>
  ({ step, verdict: VERDICTS[step], outcomes, moments: Array(6).fill({ loss: 0.2584 }), at, looked: false, hints: [], asked: undefined, tries: 0,
     hintsShown: 0 }) as unknown as LearnState<Words>;
/** The words of a state's buttons. `more`: another hint follows. `own`: what they name, where it is not BUTTON's. */
const words = (s: LearnState<Words>, more = true, own: Partial<typeof BUTTON> = {}) =>
  LEARN_BUTTONS[s.step].map(b => learnButtonText(b, s, { ...BUTTON, ...own }, more));
const STEPS = Object.keys(ROWS) as LearnStep[];

test("each state has the design's words", () => {
  for (const step of STEPS) {
    const row = table.get(ROWS[step]);
    assert.ok(row, `the design has no row "${ROWS[step]}"`);
    assert.equal(learnText(state(step), WORDS).text, row.text, step);
  }
});

test("each state has the design's buttons", () => {
  for (const step of STEPS) assert.deepEqual(words(state(step)), buttons(ROWS[step]), step);
});

/** The design's rows for what the player asked the card for, each with its state. */
const ASKED: [string, LearnState<Words>, Partial<LearnWords>?][] = [
  ["Find, after the area map", { ...state("find"), hints: ["map"] }],
  ["Find, after the ring", { ...state("find"), hints: ["map", "start"] }],
  ["Find, after the ring, where the first edge of the game's turn is right", { ...state("find"), hints: ["map", "start"] }, { ring: "M6", right: 0 }],
  ["Find, after the ring, where only its second edge is right", { ...state("find"), hints: ["map", "start"] }, { ring: "M6", right: 1 }],
  ["Refused, or The game's turn, after a hint there", { ...state("refused"), hints: ["map"], asked: "hint" }],
  ["Refused, with the enemy's answer on the board", { ...state("refused"), hints: ["map"], asked: "line" }],
  ["Solved, or Solution, with the game's turn on the board", { ...state("accepted"), asked: "line" }],
];
test("the hints, the enemy's answer and the game's turn have the design's words and buttons", () => {
  for (const [row, s, more] of ASKED) {
    const { text, short } = learnText(s, { ...WORDS, ...more });
    assert.equal(text, table.get(row)?.text, row);
    assert.ok(short && text.includes(short), row);
    assert.deepEqual(words(s, s.hints.at(-1) === "map"), buttons(row), row);
  }
  const hinted = ASKED[4][1];
  assert.equal(learnText({ ...hinted, step: "game" }, WORDS).text, learnText(hinted, WORDS).text);
});

/** The design's rows of Blueprints' hints (item 7), each with its state. */
const PLACE = { noun: "a placement of blueprint 1" }, EDIT = { noun: "an edit that takes a cell from blueprint 2", short: "an edit from blueprint 2" };
const kinds = (more: Hint[] = []) => ({ ...state("find"), hints: ["kind" as const, ...more] });
const BLUEPRINTS: [string, LearnState<Words>, Partial<LearnWords>][] = [
  ["Find, after the kind of an edit", kinds(), { kind: EDIT }],
  ["Find, after the kind of a placement", kinds(), { kind: PLACE }],
  ["Find, after the kind, where the first move of the game's turn is right", kinds(), { kind: PLACE, right: 0 }],
  ["Find, after the kind, where only its second move is right", kinds(), { kind: EDIT, right: 1 }],
  ["Find, after the ring on a cell of a hand", kinds(["start"]), { ring: "2:1,0" }],
  ["Find, after the ring on a hex of the field", kinds(["start"]), { ring: "3,-1", right: 0 }],
  ["Refused, after the kind of a move there", { ...state("refused"), hints: ["kind"], asked: "hint" }, { kind: PLACE }],
];
test("the hint in words and the ring have the design's words on Cyanotype, and the buttons name the opponent", () => {
  for (const [row, s, more] of BLUEPRINTS) {
    const { text, short } = learnText(s, { ...WORDS, move: "move", ...more });
    assert.equal(text, table.get(row)?.text, row);
    assert.ok(s.hints.at(-1) === "kind" && s.asked !== "line" ? short.endsWith(`: ${more?.kind?.short ?? more?.kind?.noun}.`) : short && text.includes(short), row);
    assert.deepEqual(words(s, s.hints.at(-1) === "kind", { opponent: "opponent" }), buttons(row), row);
  }
});

test("in a game of one move a turn, the hint in words names the move's kind, in the game's own verb where it has one", () => {
  const tak = { ...WORDS, side: "White", unit: "move", move: "move" }, s = { ...state("find"), hints: ["kind"] } as LearnState<Words>;
  assert.equal(learnText(s, { ...tak, kind: { noun: "a stack move" } }).text, "The best move is a stack move. Find a better move for White.");
  assert.equal(learnText(s, { ...tak, kind: { noun: "a flat", does: "places a flat" } }).text, "The best move places a flat. Find a better move for White.");
});

test("a verdict's words come before those of an earlier hint, and an unknown answer is left out", () => {
  for (const step of ["refused", "game"] as const)
    assert.equal(learnText({ ...state(step), hints: ["map"] }, WORDS).text, table.get(ROWS[step])?.text);
  assert.equal(learnText({ ...state("best"), asked: "line" }, { ...WORDS, answer: "" }).text, "The game's turn lost 25.8% of win chance.");
});

test("the hint's button keeps its words once the last hint shows", () => {
  const hint = (hints: Hint[], more: boolean) => learnButtonText("hint", { ...state("find"), hints }, BUTTON, more);
  assert.deepEqual([hint([], true), hint(["map"], true), hint(["map", "start"], false)], ["Hint", "Next hint", "Next hint"]);
  assert.equal(hint(["start"], false), "Hint", "the only hint");
});

test("on the last mistake, the button after its outcome says that it finishes", () => {
  const row = buttons("The last mistake, solved or with its solution shown");
  assert.deepEqual(row, ["Finish", "Show the game's turn"]);
  for (const step of ["accepted", "best", "solution"] as const)
    assert.deepEqual(words(state(step, undefined, 5)), row, step);
  assert.equal(words(state("accepted", undefined, 4))[0], "Next mistake");
});

test("an accepted turn whose loss reads 0.0% names no loss", () => {
  const accepted = (loss: number) => learnText({ ...state("accepted"), verdict: { kind: "accepted", loss, label: "good" } }, WORDS);
  const row = table.get("Accepted, with a loss that reads 0.0%");
  for (const loss of [0, 0.0004, -0.0004]) assert.deepEqual(accepted(loss), { text: row?.text, short: "Good turn." }, `${loss}`);
  assert.match(accepted(0.0006).text, /^Good turn\. It loses 0\.1% of win chance\. /);
});

test("the status line's short words are a sentence of the card's", () => {
  for (const step of STEPS) {
    const { text, short } = learnText(state(step), WORDS);
    assert.ok(short && text.includes(short), step);
  }
});

test("by edge the words name the edge, and a wait can have the page's own words", () => {
  const edge = { ...WORDS, unit: "edge", played: "7... H13-L14", best: "M6-N9" };
  assert.equal(learnText(state("find"), edge).text, "Blue played 7... H13-L14. Find a better edge for Blue.");
  assert.equal(learnText(state("solution"), edge).text, "The engine's best edge: M6-N9.");
  assert.equal(learnText(state("waiting"), { ...WORDS, wait: "Loading the engine's network…" }).text, "Loading the engine's network…");
  assert.equal(learnText({ ...state("find"), hints: ["map"] }, edge).text, "The minus signs show where the game's edge lost area for Blue. Find a better edge for Blue.");
  assert.equal(learnButtonText("line", state("accepted"), { ...BUTTON, unit: "edge" }, true), "Show the game's edge");
  assert.match(learnText(state("end", ["shown", "shown"]), WORDS).text, /0 solved, 2 solutions shown, 0 skipped\.$/);
});

test("by edge, the best turn's other move has the design's words, and they do not call it the best edge", () => {
  const row = "By edge, the other edge of the engine's best turn", other = { ...state("best"), verdict: { kind: "best" as const, otherMove: true as const } };
  const said = table.get(row)?.text, edge = { ...WORDS, unit: "edge" };
  assert.equal(said, "This edge is in the engine's best turn too.");
  assert.deepEqual(learnText(other, edge), { text: said, short: said });
  assert.equal(learnText(other, { ...WORDS, unit: "move", move: "move" }).text, "This move is in the engine's best turn too.");
  assert.equal(learnText({ ...other, verdict: { kind: "best" } }, edge).text, "This is the engine's best edge.");
  assert.deepEqual(words(other, true, { unit: "edge" }), buttons(row));
});

test("the status line gives a hint in words in short, because nothing on the board shows it", () => {
  const words = { ...WORDS, move: "move", kind: { noun: "a placement of blueprint 1" } };
  const said = { ...state("find"), hints: ["kind"] } as Parameters<typeof learnText>[0];
  assert.equal(learnText(said, words).short, "First move: a placement of blueprint 1.");
  assert.equal(learnText(said, { ...words, right: 0 }).short, "Second move: a placement of blueprint 1.");
  assert.equal(learnText(said, { ...words, right: 1 }).short, "Other move: a placement of blueprint 1.");
  assert.equal(learnText(said, { ...words, unit: "move" }).short, "Best move: a placement of blueprint 1.");
});
