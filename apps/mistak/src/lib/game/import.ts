// A game record into the player's games (as Hedge School's src/lib/game/import.ts and Cyanotype's): refused when the
// review does not take it (a size, an opening or a komi that the network does not learn: record.ts, takeRecord),
// checked by the engine's rules (a start or a move that they refuse, a flattening mark that they do not confirm:
// review/recordCheck.ts), given its flattening marks, and kept in this browser (store.ts). So the list keeps no game
// that the review refuses. The Review tab's paste, a review file and a shared review's page (review/SharedArrival.svelte)
// come here (importRecord), and so does the import page's review, with the check that the page ran already
// (keepChecked). Each shows the outcome.
import { errorSentence } from "@abstractclass/engine/errors.ts";
import { STORES, dbGet, dbPut } from "@abstractclass/storage/db.ts";
import { mergeBranches, type KeptBranches } from "@abstractclass/analysis/kept.ts";
import { bringRecord } from "../import/ways.ts";
import { markFlattenings, type GameRecord } from "./record.ts";
import { sharedRecord, type SharedReview } from "./share.ts";
import { saveGame, setGameSettings } from "./store.ts";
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
  if (problem) throw new Error(`${SITE_NAME} cannot review this game: ${errorSentence(problem)}`);
  // The record is kept with a mark on every move that flattens a wall, as the notation writes it.
  const { id, kept } = await saveGame(markFlattenings(text, record, flattens), record);
  if (!kept) throw new Error("This browser does not let the site keep games (a private window, or blocked site data).");
  return id;
}

/** Keeps a shared review's game and variations in this browser, beside the variations it may have already, and the
 *  sender's network and depth with the game (`network`: this site's id of the sender's network, null when it has no
 *  such network), as Hedge School's importShare does. Its review is not in the link: the review page searches again.
 *  Returns the game's id. */
export async function importShare(shared: SharedReview, network: string | null,
                                  check: RecordCheck = checkRecord): Promise<string> {
  const id = await importRecord(sharedRecord(shared), check);
  if (shared.branches.length)
    await dbPut(STORES.branches, id, mergeBranches((await dbGet<KeptBranches>(STORES.branches, id)) ?? null,
                                                   { version: 2, nodes: shared.branches }));
  if (network) await setGameSettings(id, { network, visits: shared.visits });
  return id;
}
