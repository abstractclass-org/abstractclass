// A game record into the player's games (as Hedge School's src/lib/game/import.ts and Cyanotype's): refused when the
// review does not take it (a size, an opening or a komi that the network does not learn: record.ts, takeRecord),
// checked by the engine's rules (a start or a move that they refuse, a flattening mark that they do not confirm:
// review/recordCheck.ts), given its flattening marks, and kept in this browser (store.ts). So the list keeps no game
// that the review refuses. The Review tab's paste, a review file and a shared review's page (review/SharedArrival.svelte)
// come here (importRecord), and so does the import page's review, with the check that the page ran already
// (keepChecked). Each shows the outcome.
import { cannotReview } from "@abstractclass/engine/errors.ts";
import { importShare as keepShare } from "@abstractclass/analysis/games.ts";
import { bringRecord } from "../import/ways.ts";
import { markFlattenings, type GameRecord } from "./record.ts";
import { sharedRecord, type SharedReview } from "./share.ts";
import { keepGame } from "./store.ts";
import { checkRecord, type Checked } from "../review/recordCheck.ts";
import { SITE_NAME } from "../site.ts";

/** A record's check by the engine's rules, with each move's flattening: recordCheck.ts's, in a worker of its own. A test
 *  gives its own. */
export type RecordCheck = (record: GameRecord) => Promise<Checked>;

/** Imports a record: the import's reader takes it (a size, an opening and a komi that the network learns), the engine's
 *  rules check it, then keepChecked keeps it. Returns the game's id, or throws an Error whose message tells the player
 *  what is wrong. */
export async function importRecord(text: string, check: RecordCheck = checkRecord): Promise<string> {
  const { game } = bringRecord(text, false);
  return keepChecked(text, game, await check(game));
}

/** Keeps a read record with the answer of its check by the engine's rules, `checked`: the import page's and the Review
 *  tab's, which checked their game before, so that the rules check it once. Returns the game's id, or throws as
 *  importRecord. */
export async function keepChecked(text: string, record: GameRecord, { problem, flattens }: Checked): Promise<string> {
  if (problem) throw new Error(cannotReview(SITE_NAME, problem));
  // The record is kept with a mark on every move that flattens a wall, as the notation writes it. A browser that does
  // not keep it throws why (keepGame, @abstractclass/analysis/games.ts).
  return keepGame(markFlattenings(text, record, flattens), record);
}

/** Keeps a shared review's game, imported as a record is, with the sender's variations, network and depth: the shared
 *  steps (@abstractclass/analysis/games.ts, importShare). `network`: this site's id of the sender's network, null when
 *  it has no such network. Returns the game's id. */
export const importShare = (shared: SharedReview, network: string | null, check: RecordCheck = checkRecord) =>
  keepShare(shared, network, () => importRecord(sharedRecord(shared), check));
