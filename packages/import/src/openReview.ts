// The last step of a way in that keeps a game in this browser (design 22): the import page's game, a shared review's,
// a partner's. The site's own import keeps the game first. Then the review opens it by its id, as a link in the
// player's games does: no later address holds the record.
import { heldGame } from "@abstractclass/analysis/games.ts";
import { openPage } from "@abstractclass/site/tabPage.svelte.ts";

/** Opens the review of a game now kept in this browser, `id`: the review's address (`/review#game=`) in place of this
 *  page's, then loaded. A load, not a change of the `#` alone: on the review page itself, that would load nothing.
 *  Back then leads to the page before this one. A game that the tab's memory holds (the browser refused its store)
 *  opens with no load of the page, which would lose it (@abstractclass/site/tabPage.svelte.ts, openPage). */
export function openReview(id: string): void {
  void openPage(`/review#game=${id}`);
}

/** After the failure `e` of a way in, which the page has said and counted: opens the review of the game that the tab's
 *  memory holds after a fault (@abstractclass/analysis/games.ts, NotKept's `held`), by `open` (openReview, or the
 *  Review tab's own change of the address). Another failure holds no game, and the page stays. */
export function openHeld(e: unknown, open: (id: string) => void = openReview): void {
  const held = heldGame(e);
  if (held) open(held);
}
