// The review's Export menu (@abstractclass/review/ExportMenu.svelte, design 13): its entries and what each delivers, on
// the review page and beside each game in the Review tab, with Hedge School's parts. "Save to …" comes first for a game
// that came from a partner site by its link (design 18).
import { reviewLink } from "@abstractclass/analysis/share.ts";
import { reviewDelivery } from "@abstractclass/review/exports.ts";
import { SITE_VERSION } from "#lib/edition.ts";
import { saveToPartner } from "#lib/game/partners.ts";
import { exportReview, reviewFileName } from "#lib/game/reviewFile.ts";
import { ENCLOSURE_CODE } from "#lib/game/share.ts";
import { loadGame } from "#lib/game/store.ts";

/** The review's entries: the shared menu's. */
export { reviewExports } from "@abstractclass/review/exports.ts";

/** Delivers an export of a game's review: the shared delivery. */
export const deliverExport = reviewDelivery({
  version: SITE_VERSION, loadGame, fileName: reviewFileName, exportReview, saveToPartner,
  link: (origin, record, branches, run) => reviewLink(origin, run, record, branches, ENCLOSURE_CODE),
});
