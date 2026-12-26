// Mistak's marks on the root element before a page's first paint.
// - The review page's (@abstractclass/review/pageMarks.ts): its last review's key (site.ts), and no older addresses.
// - The Analysis page's, `data-board-link`: the address brings a board after the `#`. The page prerenders with the new
//   board's cards, and a link's cards can take more or fewer lines, which moves the board. So app.css hides the
//   skeleton's cards and board, in a window of 400 pixels or more, until the page's code has read the link
//   (src/routes/analysis/+page.svelte, broughtOpens) and takes the mark off. The side panel, with its line, shows all
//   the time.
import { reviewPageMarks } from "@abstractclass/review/pageMarks.ts";
import { LAST_REVIEW_KEY } from "#lib/site.ts";

export const { script: REVIEW_PAGE_SCRIPT, mark: markReviewPage } = reviewPageMarks(LAST_REVIEW_KEY);

/** Marks the root element when the address brings a board: a record, a position or a link's lines. The head holds its
 *  text, so it uses nothing outside itself. */
function markBoardLink() {
  if (/[#&](record|position|packed)=/.test(location.hash)) document.documentElement.dataset.boardLink = "";
}
export const ANALYSIS_PAGE_SCRIPT = `(${markBoardLink})();`;
/** Takes the mark off: the skeleton holds the cards of the link's board. */
export const boardLinkRead = () => { delete document.documentElement.dataset.boardLink; };
