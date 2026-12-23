// What the review's view (blueprintsView.ts) and the page "How a review works" both say of Blueprints
// (@abstractclass/review/game.ts, GameFacts), with no board and no engine code, so that the page stays light. The view
// takes its values from here, and gameFacts.test.ts holds the two together.
import type { GameFacts, GameWords } from "@abstractclass/review/game.ts";

/** Blueprints' word for a move: the review's (blueprintsView.ts) and a shared review's intro (SharedArrival.svelte). */
export const WORDS: GameWords = { move: "move", moves: "moves", Move: "Move" };
export const GAME_FACTS: GameFacts = {
  words: WORDS,
  noLearn: true, // learning from mistakes comes to Cyanotype with abscls-7e9.5
  hints: { map: false, startOf: false },
};
