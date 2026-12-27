// A reviewed game as a file (design 13): the shared review file (@abstractclass/analysis/reviewFile.ts), in Hedge
// School's format, with its record's reader, its store of games and its import (import.ts). The file holds the game's
// record, the player's variations, and the engine's results for every position of the game and its variations, so
// that another browser opens the review without searching again. The game's record alone, with evaluations and labels,
// is the annotated record (review/annotate.ts).
import { parseRecord, playerNames } from "./record.ts";
import { gameStart, loadGame } from "./store.ts";
import { networkName } from "#lib/analysis/engineSettings.ts";
import { sharedRecord, type SharedReview } from "./share.ts";
import { importRecord, type MoveCheck } from "./import.ts";
import { positionKeys } from "@abstractclass/analysis/kept.ts";
import { keepShare } from "@abstractclass/analysis/games.ts";
import { reviewFiles } from "@abstractclass/analysis/reviewFile.ts";
import { download } from "@abstractclass/site/download.ts";

export const REVIEW_FORMAT = "hedge-school-review";
export { REVIEW_FILE_VERSION, gameAnalyses, shippedModules, type FileReview, type ReviewFile } from "@abstractclass/analysis/reviewFile.ts";

// The moves of every position of a game and its variations, as the results' keys spell them, at the game's komi: the
// shared ones (@abstractclass/analysis/kept.ts).
export { positionKeys };
// Which results belong to a file, and the networks a manifest ships: the shared ones (@abstractclass/analysis/files.ts).
export { belongs, shippedModels } from "@abstractclass/analysis/files.ts";

/** Hedge School's review files. A file's game comes in as a pasted record does (design 13, importRecord): the review
 *  refuses a game of other rules (design 18) or from a set-up start (design 21), the engine's rules check its moves
 *  (check.ts's, or a test's own `check`), its record gets its cut marks, and a browser that cannot keep it says so. So
 *  the list keeps no game that the review refuses. */
export const hedgeSchoolFiles = (check?: MoveCheck) => reviewFiles({
  name: "Hedge School", format: REVIEW_FORMAT, prefix: "hedge-school", parse: parseRecord, start: gameStart,
  players: r => playerNames(r.tags), networkName, loadGame,
  keep: (text, record, manifest) => importRecord(text, record, check, manifest),
});
const files = hedgeSchoolFiles();

/** The review file of a game, its record and its variations, with its results among `entries` (of `models` when
 *  given), the site's version, and the game's mark. */
export const buildReviewFile = files.build;

/** Reads a review file (@abstractclass/analysis/files.ts, readSiteFile, for its frame and its results). Throws an Error
 *  that tells the player what is wrong. */
export const readReviewFile = files.read;

/** Reads a review file and keeps it in this browser (importReview), with the networks and the CPU modules that the
 *  manifest ships. Answers the game's id, and the file for the load's count. Throws an Error that tells the player what
 *  is wrong. */
export const loadReviewFile = files.load;

/** The variations kept for a game after an import: the shared rule (@abstractclass/analysis/kept.ts). */
export { mergeBranches } from "@abstractclass/analysis/kept.ts";

/** A file name for the game: its players, and its id so that two games of the same players differ. */
export const reviewFileName = files.fileName;

/** The review file of a stored game, with the results of `models`, the networks this site ships. */
export const exportReview = files.exportReview;

/** Keeps a shared review's game, imported as a pasted record is, with the sender's variations, network and depth: the
 *  shared steps (@abstractclass/analysis/games.ts, keepShare). `network`: this site's id of the sender's network,
 *  null when it has no such network. Returns the game's id. */
export const importShare = (shared: SharedReview, network: string | null) =>
  keepShare(shared, network, () => {
    const text = sharedRecord(shared);
    return importRecord(text, parseRecord(text));
  });

/** Keeps a review file's game, variations and results in this browser (@abstractclass/analysis/reviewFile.ts). `models`
 *  are the networks that this site ships (their SHA-256), `modules` the CPU modules of this site's search. The
 *  file's review is the game's mark when it ran with a network kept: done here when it ran with one of these modules,
 *  else a review by an earlier engine, which opens as it was (design 20). */
export const importReview = files.importReview;

/** Gives the player a file to save: the shared one (@abstractclass/site/download.ts). */
export { download };
