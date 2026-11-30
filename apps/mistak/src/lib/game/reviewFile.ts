// A reviewed game as a file (Hedge School's design 13, as on Cyanotype): the shared review file
// (@abstractclass/analysis/reviewFile.ts), in Mistak's format. It holds the game's record, the player's variations,
// and the engine's results for every position of them, so that another browser opens the review without searching
// again. The results' keys name the game's start (record.ts, startOf): each size's empty board, or the record's TPS. A
// file's game comes in as a pasted record does (import.ts): the import's reader takes it, and the engine's rules check
// its record and its flattening marks. So the list keeps no game that the review refuses.
import { reviewFiles } from "@abstractclass/analysis/reviewFile.ts";
import { networkName } from "../analysis/engineSettings.ts";
import { SITE_NAME } from "../site.ts";
import { importRecord, type RecordCheck } from "./import.ts";
import { parseRecord, playerNames, startOf, type GameRecord } from "./record.ts";
import { loadGame } from "./store.ts";
import { checkRecord } from "../review/recordCheck.ts";

export const REVIEW_FORMAT = "mistak-review";
export type { ReviewFile } from "@abstractclass/analysis/reviewFile.ts";

/** A record with its start, which the results' keys name. */
const withStart = (record: GameRecord) => ({ ...record, start: startOf(record.tags) });

/** Mistak's review files, whose games the engine's rules check with `check` (a test gives its own). */
export const mistakFiles = (check: RecordCheck = checkRecord) => reviewFiles({
  name: SITE_NAME, format: REVIEW_FORMAT, prefix: "mistak", parse: text => withStart(parseRecord(text)),
  players: r => playerNames(r.tags), networkName,
  loadGame: async id => { const s = await loadGame(id); return s && { ...s, record: withStart(s.record) }; },
  keep: text => importRecord(text, check),
});

const files = mistakFiles();
/** The review file of a game, its record and its variations, with its results among `entries` (of `models` when
 *  given), the site's version, and the game's mark. */
export const buildReviewFile = files.build;
/** Reads a review file. Throws an Error that tells the player what is wrong. */
export const readReviewFile = files.read;
/** Reads a review file and keeps it in this browser, with the networks and the CPU modules that the manifest ships.
 *  Answers the game's id, and the file. Throws an Error that tells the player what is wrong. */
export const loadReviewFile = files.load;
/** A file name for the game: its players, and its id so that two games of the same players differ. */
export const reviewFileName = files.fileName;
/** The review file of a stored game, with the results of `models`, the networks this site ships. */
export const exportReview = files.exportReview;
