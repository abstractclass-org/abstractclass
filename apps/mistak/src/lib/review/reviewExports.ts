// The review's Export menu (@abstractclass/review/ExportMenu.svelte, Hedge School's design 13, as on Cyanotype): its
// entries and what each delivers, on the review page and beside each game in the Review tab. Its link shares the review
// (game/share.ts) with what the game's mark names: its deepest review that ran to its end (game/store.ts). The review
// file (game/reviewFile.ts) holds the engine's results, of the networks that the site ships. A game that came from a
// partner site by its link goes back to it first: its review file, to the partner's save page (game/partners.ts).
//
// The annotated record (PTN with the review's notes) is not in the menu yet: it waits for its own ticket
// (abscls-shfz.18.13). Until then the menu has no "Copy the annotated record" and no "Annotated record as a file".
import { STORES, dbGet } from "@abstractclass/storage/db.ts";
import { branchNodes, type KeptBranches } from "@abstractclass/analysis/kept.ts";
import { shippedModels } from "@abstractclass/analysis/files.ts";
import type { Manifest } from "@abstractclass/engine/client.ts";
import { copyReviewLink, deliverFileOrRecord, reviewExports as sharedExports, type ExportItem, type ExportKind,
         type ExportResult } from "@abstractclass/review/exports.ts";
import { saveToPartner, type GamePartner } from "../game/partners.ts";
import { exportReview, reviewFileName } from "../game/reviewFile.ts";
import { reviewLink } from "../game/share.ts";
import { loadGame } from "../game/store.ts";
import { SITE_VERSION } from "../site.ts";

/** The review's entries: "Save to …" first for a game that came from a partner site, then a link that shares the
 *  review, and the review file. The shared menu's annotated record waits for abscls-shfz.18.13. */
export const reviewExports = (partner: string | null = null): ExportItem[] =>
  sharedExports(partner).filter(([kind]) => kind !== "record_copy" && kind !== "record_file");

/** The link that shares the review of the game `id`, kept in this browser, with its mark and its variations. Throws
 *  when its review is not done. */
async function shareLink(id: string, origin: string): Promise<string> {
  const stored = await loadGame(id), mark = stored?.game.reviewed;
  if (!stored || !mark) throw new Error("the game's review is not done");
  const branches = branchNodes((await dbGet<KeptBranches>(STORES.branches, id)) ?? null);
  return reviewLink(origin, stored.record, branches, mark);
}

/** Delivers an export of the game `id`, whose record is `record`: the review file to the partner site the game came
 *  from (`partner`); the link, copied; or the review file as a download, with the results of the networks that
 *  `manifest` ships. Answers what to tell the player, when that is more than the menu's own note. */
export async function deliverExport(kind: ExportKind, id: string, record: string, manifest: Manifest | null,
                                    partner?: GamePartner): Promise<ExportResult | void> {
  const fileName = reviewFileName(record, id), file = () => exportReview(id, SITE_VERSION, shippedModels(manifest));
  // As Hedge School's: the save page opens first, within the click, and the file goes to it once the page is ready.
  if (kind === "partner_save") {
    if (!partner) throw new Error("this game came from no partner site");
    await saveToPartner(partner, file().then(review => ({ name: fileName, review })));
    return { note: `Saved to ${partner.name}.` };
  }
  if (kind === "share_link") return copyReviewLink(await shareLink(id, location.origin));
  if (kind !== "review_file") throw new Error("the review has no such export");
  return deliverFileOrRecord(kind, fileName, file, () => { throw new Error("the review has no annotated record yet"); });
}
