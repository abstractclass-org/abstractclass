// What the review's view (enclosureView.ts) and the page "How a review works" both say of Enclosure
// (@abstractclass/review/game.ts, GameFacts), with no board and no engine code, so that the page stays light. The view
// takes its values from here, and gameFacts.test.ts holds the two together.
import type { GameFacts, GameWords } from "@abstractclass/review/game.ts";

/** Enclosure's word for a move: the review's, and a shared review's intro (Arrival.svelte). */
export const WORDS: GameWords = { move: "edge", moves: "edges", Move: "Edge", opponent: "enemy" };
export const GAME_FACTS: GameFacts = { words: WORDS, hints: { map: true, kindOf: false, startOf: true } };
