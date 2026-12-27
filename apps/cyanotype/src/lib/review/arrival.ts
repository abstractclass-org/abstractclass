// Cyanotype's parts of a review that arrives after the review page's `#` (@abstractclass/review's SharedArrival.svelte and
// PartnerArrival.svelte; design 33): a shared review and a review that a partner site kept, on the review page, and the
// partner's on the import page too.
import type { ArrivalSite } from "@abstractclass/review/arrivals.ts";
import { networkName } from "#lib/analysis/engineSettings.ts";
import { engineError, track } from "#lib/analytics.svelte.ts";
import { importShare } from "#lib/game/import.ts";
import { receiveKeptReview } from "#lib/game/partners.ts";
import { parseRecord, playerNames } from "#lib/game/record.ts";
import { loadReviewFile } from "#lib/game/reviewFile.ts";
import { decodeShare } from "#lib/game/share.ts";
import { trackLoad, trackLoadFailed } from "#lib/game/sources.ts";
import { ENGINE_NAME, SITE_NAME } from "#lib/site.ts";
import { WORDS } from "./gameFacts.ts";
import { manifestToLoad } from "./recordCheck.ts";

export const ARRIVAL: ArrivalSite = {
  name: SITE_NAME, engine: ENGINE_NAME, words: WORDS, paste: "a game record", source: "strategyjam.org",
  manifest: () => manifestToLoad(), decodeShare, importShare: (shared, network) => importShare(shared, network),
  receiveKeptReview, loadReviewFile, moves: record => parseRecord(record).moves.length, playerNames, networkName,
  track, trackLoad, trackLoadFailed, engineError,
};
