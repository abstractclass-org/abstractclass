// A review from the browser's store alone, with no search: the shared steps (@abstractclass/analysis/storedReview.ts),
// with Mistak's step after the rules, the check of the record's flattening marks against what each move did, as
// Cyanotype's checks its capture marks. The review page (routes/review/+page.svelte) takes the first steps here
// (startChecked), then reads the stored results, and its review snapshot (Hedge School's design 20) takes the check
// here too (flatteningMarksStep), at the earlier review's depth.
import type { GameAnalysis } from "@abstractclass/analysis/analysis.svelte.ts";
import * as shared from "@abstractclass/analysis/storedReview.ts";
import { cannotReview } from "@abstractclass/engine/errors.ts";
import { moveLabel, type GameRecord } from "../game/record.ts";
import { SITE_NAME } from "../site.ts";
import type { Tak } from "./tak.ts";

/** The flattening marks of `record` against what each move of the game's analysis did, as Mistak's step after the
 *  rules: why the site cannot review the game, or null. The import marks each flattening (game/import.ts), so a mark
 *  that the move does not confirm comes only from a record that was kept before its check. */
export const flatteningMarksStep = (record: GameRecord): shared.StoredStep<Tak> => async g => {
  const wrong = record.marked.findIndex((marked, i) => marked && !g.played[i]?.flattened);
  return wrong < 0 ? null
    : cannotReview(SITE_NAME, `move ${moveLabel(record, wrong)} has the mark *, but the move flattens no wall`);
};

/** Starts the review of `g`'s game, whose record is `record`, at the review depth `visits`: the engine's rules
 *  (GameAnalysis.start), then the record's flattening marks (flatteningMarksStep). Answers why the site cannot review
 *  the game, or null, or false when the rules refuse the game (`g.error` says why). */
export const startChecked = (g: GameAnalysis<Tak>, record: GameRecord, visits: number) =>
  shared.startStored(g, visits, flatteningMarksStep(record));

/** Opens the review of `g`'s game from the store: startChecked, then the stored results of the search `search` with
 *  the network `model` (GameAnalysis.fromStore). Answers as startChecked. */
export const openStored = (g: GameAnalysis<Tak>, record: GameRecord, visits: number, search: string, model: string) =>
  shared.openStored(g, visits, search, model, flatteningMarksStep(record));
