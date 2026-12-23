// The player's games, kept in this browser (as Hedge School's src/lib/game/store.ts and Cyanotype's): the shared store
// (@abstractclass/analysis/games.ts), with Mistak's part: its record's reader, its game's id and the key that names
// the last game reviewed. A game's variations are in the `branches` store under the same id
// (@abstractclass/analysis/kept.ts).
import { gameStore } from "@abstractclass/analysis/games.ts";
import { komiPrefix } from "@abstractclass/record/record.ts";
import { parseRecord, startOf, type GameRecord } from "./record.ts";
import { LAST_REVIEW_KEY } from "../site.ts";

// The marks of a game's review and its own settings: the shared store's.
export { markReviewed, reviewAgainWhy, reviewCovers, reviewMark, setGamePartner, setGameSettings, type ReviewMark,
         type StoredGame } from "@abstractclass/analysis/games.ts";

/** A short name of a game's start, komi and moves, its key in this browser's store: two games with the same start, komi
 *  and moves are one game, and share their variations, as their positions share the engine's results. Every Tak game
 *  names its start (the record's TPS, or its size's empty board: record.ts, startOf), so the same moves on 5x5 and on
 *  6x6 are two games. FNV-1a, 32 bits, as Cyanotype's. */
export function gameId(moves: string[], komi: number, start: string): string {
  let h = 0x811c9dc5;
  for (const c of `start ${start} | ` + komiPrefix(komi) + moves.join(" ")) h = Math.imul(h ^ c.charCodeAt(0), 0x01000193) >>> 0;
  return `review-${moves.length}-${h.toString(16).padStart(8, "0")}`;
}

/** A game's start: its record's TPS, or its size's empty board (record.ts, startOf). Its id (gameId) and its results'
 *  keys name it so: the board's start is the same (board.ts, boardOfRecord). */
export const gameStart = (record: GameRecord) => startOf(record.tags);

/** The store's calls (games.ts), as Cyanotype's: `saveGame` keeps a game and answers its id and whether the browser
 *  kept it, `keepGame` keeps an imported game and throws why the browser did not keep it, `loadGame` reads one,
 *  `listGames` reads them all, newest first, `deleteGame` deletes a game, its variations and the Review link's pointer
 *  to it, for good. `lastReview` and `rememberReview` read and keep the id of the last game reviewed in this browser.
 *  `readGames` reads the records of stored games, each with its start, for the removal of earlier results
 *  (earlierResults.ts). */
export const { saveGame, keepGame, loadGame, listGames, readGames, deleteGame, lastReview, rememberReview } =
  gameStore<GameRecord>({
    parse: parseRecord, lastReviewKey: LAST_REVIEW_KEY, start: gameStart,
    result: record => record.result, // the reader's: playtak's `0-0` is `*`, and a Result tag's counts (record.ts)
    id: record => gameId(record.moves, record.komi, gameStart(record)),
  });
