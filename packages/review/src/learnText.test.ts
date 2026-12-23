// Checks the words of learning from mistakes' card (learnText.ts) against the table of the design
// (docs/design/35-learning-from-mistakes.md, item 3), read from the document, so that the two stay one. Run: npm test.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import type { LearnState, LearnStep, Outcome, Verdict } from "@abstractclass/analysis/learn.ts";
import type { Words } from "@abstractclass/analysis/testing/game.ts";
import { LEARN_BUTTONS, learnButtonText, learnText } from "./learnText.ts";

/** The design's table, by state: its text and its buttons. */
const table = new Map(readFileSync(new URL("../../../docs/design/35-learning-from-mistakes.md", import.meta.url), "utf8")
  .split(/\r?\n/).map(line => line.split("|").slice(1, -1).map(cell => cell.trim())).filter(cells => cells.length === 3)
  .map(([state, text, buttons]) => [state, { text: /^"(.*)"/.exec(text)?.[1] ?? "", buttons: buttons.split(", ").filter(Boolean) }]));

const ROWS: Record<LearnStep, string> = {
  none: "No moments", find: "Find", first: "After a first edge", waiting: "Waiting for a worker", evaluating: "Evaluating",
  deeper: "Not accepted at the first look (item 4)", off: "The engine is off", refused: "Refused", game: "The game's turn",
  accepted: "Accepted", best: "The engine's best turn", solution: "Solution", elsewhere: "Another position", end: "End",
};
/** The buttons that come with the hints, the enemy's answer and the game's turn (abscls-7e9.4), and the title's
 *  Close. */
const LATER = ["Hint", "Show the enemy's answer", "Show the game's turn"], TITLE = "Close";

const WORDS = { side: "Blue", unit: "turn", move: "edge", played: "7. G10-J13 H13-L14", first: "N9-Q10", best: "N9-Q10 M6-N9" };
const VERDICTS: Partial<Record<LearnStep, Verdict>> = {
  refused: { kind: "refused", loss: 0.1234, label: "mistake" }, accepted: { kind: "accepted", loss: 0.0118, label: "good" },
};
const state = (step: LearnStep, outcomes: Outcome[] = ["solved", "solved", "solved", "solved", "shown", "skipped"]) =>
  ({ step, verdict: VERDICTS[step], outcomes, moments: [], at: 0, looked: false, hints: 0, tries: 0, hintsShown: 0 }) as LearnState<Words>;
const STEPS = Object.keys(ROWS) as LearnStep[];

test("each state has the design's words", () => {
  for (const step of STEPS) {
    const row = table.get(ROWS[step]);
    assert.ok(row, `the design has no row "${ROWS[step]}"`);
    assert.equal(learnText(state(step), WORDS).text, row.text, step);
  }
});

test("each state has the design's buttons, but for those of the parts to come", () => {
  for (const step of STEPS) {
    const row = table.get(ROWS[step])!.buttons.filter(b => !LATER.includes(b) && b !== TITLE);
    assert.deepEqual(LEARN_BUTTONS[step].map(b => learnButtonText(b, "Red")), row, step);
  }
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
  assert.match(learnText(state("end", ["shown", "shown"]), WORDS).text, /0 solved, 2 solutions shown, 0 skipped\.$/);
});
