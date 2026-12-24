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

// Enclosure's facts, and Blueprints' and Tak's as they are once those sites have the mode, with the ring as their hint.
const EDGE = { move: "edge", moves: "edges", Move: "Edge" }, MOVE = { move: "move", moves: "moves", Move: "Move" };
const ENCLOSURE = { words: EDGE, hints: { map: true, startOf: true } };
const BLUEPRINTS = { words: MOVE, hints: { map: false, startOf: true } };
const TAK = { words: { ...MOVE, pass: { you: "", side: "", noun: "" } }, players: ["White", "Black"] as const, oneMoveATurn: true,
              hints: { map: false, startOf: true } };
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
  const button = (b: "hint" | "solution", hints: Hint[]) => learnButtonText(b, { ...state, step: "find", hints }, "", "turn", true);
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
  assert.doesNotMatch(blueprints, /edge|map|"Next hint"/);
  assert.match(blueprints, /"Hint" puts a ring/);
  assert.match(tak, /"Learn from White's mistakes" and "Learn from Black's mistakes"/);
  assert.doesNotMatch(tak, /\bturns?\b|edge|with a pass|"Review by"/); // each turn is one move, and Tak has no pass
  const noHints = textOf({ ...TAK, hints: { map: false, startOf: false } });
  assert.doesNotMatch(noHints, /hint/i);
  assert.match(noHints, /"Show the solution" plays the engine's best move/); // the card has this button with no hint too
});
