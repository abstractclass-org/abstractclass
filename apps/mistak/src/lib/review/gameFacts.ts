// What the review's view (takView.ts) and the page "How a review works" both say of Tak (@abstractclass/review/game.ts,
// GameFacts), with no board and no engine code, so that the page stays light. The view takes its values from here, and
// gameFacts.test.ts holds the two together.
import type { GameFacts, GameWords } from "@abstractclass/review/game.ts";
import { PLAYER_NAMES } from "../board/position.ts";

/** Tak's word for a move: the shared glossary's (a ply is a move). The status line counts the positions in plies and
 *  names the notation's row a move, as PTN does ("Ply 15 of 15 · Move 8 · White to play"). The candidates' table heads
 *  the mover's win with "Wins", and its title names the side ("White wins"), so that the heading fits its column. Tak
 *  has no pass: the threat is the other player's best move if the player skips a move (design 34, "The threat"). */
export const WORDS: GameWords = { move: "move", moves: "moves", Move: "Move", opponent: "opponent", ply: "ply", Ply: "Ply", Turn: "Move",
                                  Wins: "Wins",
                                  pass: { you: "skip your move", side: "skips a move", noun: "skipped move" } };
export const GAME_FACTS: GameFacts = {
  words: WORDS,
  players: PLAYER_NAMES,
  oneMoveATurn: true,
  noLearn: true, // learning from mistakes comes to Mistak with abscls-7e9.9
  hints: { map: false, kindOf: false, startOf: false },
};
