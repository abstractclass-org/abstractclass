// The review's Export menu (@abstractclass/review/ExportMenu.svelte, Hedge School's design 13, as on Cyanotype): its
// entries and what each delivers, on the review page and beside each game in the Review tab. Its link shares the review
// (game/share.ts) with what the game's mark names: its deepest review that ran to its end (game/store.ts). The review
// file (game/reviewFile.ts) holds the engine's results, of the networks that the site ships. The annotated record
// (exportText.ts: PTN with the review's notes) follows them, copied or as a file: the review page writes it from its
// review, and the Review tab from the store. A game that came from a partner site by its link goes back to it first:
// its review file, to the partner's save page (game/partners.ts).
import { reviewDelivery } from "@abstractclass/review/exports.ts";
import { saveToPartner } from "../game/partners.ts";
import { exportReview, reviewFileName } from "../game/reviewFile.ts";
import { reviewLink } from "../game/share.ts";
import { loadGame } from "../game/store.ts";
import { SITE_VERSION } from "../site.ts";

/** The review's entries: the shared menu's. */
export { reviewExports } from "@abstractclass/review/exports.ts";

/** Delivers an export of a game's review: the shared delivery. */
export const deliverExport = reviewDelivery({
  version: SITE_VERSION, loadGame, fileName: reviewFileName, exportReview, link: reviewLink, saveToPartner,
});
