// The section "Learn from mistakes" of the pages "How a review works", in both states of the switch `noLearn`, and
// its words and numbers against the mode's own (learnText.ts, learn.ts).
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { registerHooks } from "node:module";
import { fileURLToPath } from "node:url";
import { compile } from "svelte/compiler";
import { render } from "svelte/server";
import { GOOD_WIN } from "@abstractclass/analysis/labels.ts";
import { FIRST_LOOK_SECONDS, learnStart, SECOND_LOOK_SECONDS, type Hint } from "@abstractclass/analysis/learn.ts";
import type { GameFacts } from "../game.ts";
import { learnButtonText } from "../learnText.ts";
import { wholePct } from "./format.ts";

// Node loads the section as the server's build, so that a test renders it to text (as chartDots.test.ts).
registerHooks({
  load(url, context, next) {
    if (!url.endsWith(".svelte")) return next(url, context);
    const file = fileURLToPath(url);
    const { js } = compile(readFileSync(file, "utf8"), { filename: file, generate: "server" });
    return { format: "module", source: js.code, shortCircuit: true };
  },
});
const { default: LearnMistakes } = await import("./LearnMistakes.svelte");

// Enclosure's facts and Blueprints', and Tak's as they are once Mistak has the mode. The last two have the kind in words and
// the ring as their hints.
const EDGE = { move: "edge", moves: "edges", Move: "Edge", opponent: "enemy" }, MOVE = { move: "move", moves: "moves", Move: "Move", opponent: "opponent" };
const ENCLOSURE = { words: EDGE, hints: { map: true, kindOf: false, startOf: true } };
const BLUEPRINTS = { words: MOVE, hints: { map: false, kindOf: true, startOf: true } };
const TAK = { words: { ...MOVE, pass: { you: "", side: "", noun: "" } }, players: ["White", "Black"] as const, oneMoveATurn: true,
              hints: { map: false, kindOf: true, startOf: true } };
/** The section's text, with no tags. */
const textOf = (game: GameFacts) => render(LearnMistakes, { props: { game } }).body
  .replace(/<!--.*?-->|<[^>]+>/gs, " ").replace(/\s+/g, " ").trim();

test("a game with noLearn gets no section, and the switch alone turns it on", () => {
  for (const game of [ENCLOSURE, BLUEPRINTS, TAK]) {
    assert.equal(textOf({ ...game, noLearn: true }), "");
    assert.match(textOf(game), /^Learn from mistakes /);
  }
});

test("the section names the buttons as the card has them", () => {
  const text = textOf(ENCLOSURE), state = learnStart([]);
  const button = (b: "hint" | "solution", hints: Hint[]) => learnButtonText(b, { ...state, step: "find", hints }, { other: "", unit: "turn", opponent: "enemy" }, true);
  for (const name of [button("hint", []), button("hint", ["map"]), button("solution", [])])
    assert.ok(text.includes(`"${name}"`), name);
  for (const side of ["Blue", "Red"]) assert.ok(text.includes(`"Learn from ${side}'s mistakes"`), side);
});

test("the section's numbers are the code's", () => {
  const text = textOf(ENCLOSURE);
  assert.ok(text.includes(`loses ${wholePct(GOOD_WIN)} of win chance or less`));
  assert.ok(text.includes(`After ${FIRST_LOOK_SECONDS} seconds of search`));
  assert.ok(text.includes(`after ${SECOND_LOOK_SECONDS} seconds of search`));
  assert.match(text, /quality label Mistake or Blunder/);
  // A search at the review's depth before the first look gives both answers at once (learn.ts, judgeTry)
  assert.match(text, /On a fast computer, both answers take the same time\./);
});

test("the section has the game's own words, and only the hints that it has", () => {
  const blueprints = textOf(BLUEPRINTS), tak = textOf(TAK);
  assert.doesNotMatch(blueprints, /edge|enemy|area|map|minus/i);
  assert.match(blueprints, /"Hint" tells you in words which kind of move starts the engine's best turn\. "Next hint" puts a ring/);
  assert.match(blueprints, /the hints are about the other move\./);
  assert.match(textOf({ ...BLUEPRINTS, hints: { map: false, kindOf: false, startOf: true } }), /The hints: "Hint" puts a ring/);
  assert.match(textOf(ENCLOSURE), /the ring shows where the other edge starts\. If the page has no map to show,/);
  assert.match(tak, /"Learn from White's mistakes" and "Learn from Black's mistakes"/);
  assert.doesNotMatch(tak, /\bturns?\b|edge|with a pass|"Review by"/); // each turn is one move, and Tak has no pass
  assert.match(tak, /"Hint" tells you in words which kind of move the engine's best move is\. "Next hint" puts a ring/);
  const noHints = textOf({ ...TAK, hints: { map: false, kindOf: false, startOf: false } });
  assert.doesNotMatch(noHints, /hint/i);
  assert.match(noHints, /"Show the solution" plays the engine's best move/); // the card has this button with no hint too
});
