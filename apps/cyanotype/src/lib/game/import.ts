// A game record into the player's games (design 33, as Hedge School's src/lib/game/import.ts): refused when the review
// does not take it (a game from a set-up start, setUpProblem), checked by the engine's rules (a move that they refuse,
// a capture mark that they do not confirm: review/recordCheck.ts), given its capture marks, and kept in this browser
// (store.ts). So the list keeps no game that the review refuses. The Review tab's paste and a shared review's page
// (review/SharedArrival.svelte) come here (importRecord), and so does the import page's review, with the check that
// the page ran already (keepChecked). Each shows the outcome.
import type { Manifest } from "@abstractclass/engine/client.ts";
import { cannotReview } from "@abstractclass/engine/errors.ts";
import { importShare as keepShare } from "@abstractclass/analysis/games.ts";
import type { Checked } from "./check.ts";
import { markCaptures, parseRecord, setUpProblem, type GameRecord } from "./record.ts";
import { sharedRecord, type SharedReview } from "./share.ts";
import { keepGame } from "./store.ts";
import { checkRecordMarks } from "../review/recordCheck.ts";
import { SITE_NAME } from "../site.ts";

/** A record's check by the engine's rules, with each move's capture mark: recordCheck.ts's, in a worker of its own. A
 *  test gives its own. `manifest`: the engine's files, when the caller has them already (a review file's load). */
export type RecordCheck = (record: GameRecord, manifest?: Manifest) => Promise<Checked>;

/** Throws the review's refusal of a game from a set-up start: before the engine's check, which it makes needless. */
function refuseSetUp(record: GameRecord) {
  const setUp = setUpProblem(record, SITE_NAME);
  if (setUp) throw new Error(setUp);
}

/** Imports a read record: the engine's rules check it, then keepChecked keeps it. Returns the game's id, or throws an
 *  Error whose message tells the player what is wrong. `manifest` goes to the check (RecordCheck). */
export async function importRecord(text: string, record: GameRecord,
                                   check: RecordCheck = checkRecordMarks, manifest?: Manifest): Promise<string> {
  refuseSetUp(record);
  return keepChecked(text, record, await check(record, manifest));
}

/** Keeps a read record with the answer of its check by the engine's rules, `checked`: the import page's, which checked
 *  its game before the choice, so that the rules check it once. Returns the game's id, or throws as importRecord. */
export async function keepChecked(text: string, record: GameRecord, { problem, captures }: Checked): Promise<string> {
  refuseSetUp(record);
  if (problem) throw new Error(cannotReview(SITE_NAME, problem));
  // The record is kept with a capture mark on every move that captures, as the notation writes it. A browser that does
  // not keep it throws why (keepGame, @abstractclass/analysis/games.ts).
  return keepGame(markCaptures(text, record, captures), record);
}

/** Keeps a shared review's game, imported as a record is, with the sender's variations, network and depth: the shared
 *  steps (@abstractclass/analysis/games.ts, importShare). `network`: this site's id of the sender's network, null when
 *  it has no such network. Returns the game's id. */
export const importShare = (shared: SharedReview, network: string | null, check: RecordCheck = checkRecordMarks) =>
  keepShare(shared, network, () => {
    const text = sharedRecord(shared);
    return importRecord(text, parseRecord(text), check);
  });
