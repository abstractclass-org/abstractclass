// The length of a kept game in the Review tab, on the three sites: "1 edge" or "1 move" for a game of one move, else
// the plural, in the game's row and in "Continue your last review" (packages/review's ReviewTab.svelte, with each
// site's words in its src/lib/review/gameFacts.ts). The games go straight into the site's store, so no engine runs.
// Also the tab's box for a game: its description for a screen reader is the hint beside its button.
// Cyanotype's cases skip when CYANOTYPE_BASE_URL gives no preview, and Mistak's when MISTAK_BASE_URL gives none.
import { expect, test } from "./page-log.ts";
import { KEPT_ID, keptRows, openKeptGames } from "./kept-game.ts";
import { CYANOTYPE, testRecord } from "./cyanotype-review.ts";
import { MISTAK, THREE_MOVES, atMistak } from "./mistak-review.ts";
import { LAST_REVIEW } from "../src/lib/game/store.ts";
import { LAST_REVIEW_KEY as CYANOTYPE_LAST } from "../../cyanotype/src/lib/site.ts";
import { LAST_REVIEW_KEY as MISTAK_LAST } from "../../mistak/src/lib/site.ts";

/** Each site: its Review tab, the key of its last review, and a game's record by the length that the tab gives it. */
const SITES: { name: string; url: () => string; last: string; missing?: boolean; lengths: Record<string, string> }[] = [
  { name: "Hedge School", url: () => "/review", last: LAST_REVIEW,
    lengths: { "1 edge": "1. D10-G10 *", "3 edges": "1. D10-G10 2. N11-Q10 L10-N11 *" } },
  { name: "Cyanotype", url: () => new URL("/review", CYANOTYPE).href, last: CYANOTYPE_LAST, missing: !CYANOTYPE,
    lengths: { "1 move": testRecord(1), "3 moves": testRecord(2) } },
  { name: "Mistak", url: () => atMistak("/review"), last: MISTAK_LAST, missing: !MISTAK,
    lengths: { "1 move": '[Size "6"]\n[Komi "2"]\n\n1. a1', "3 moves": THREE_MOVES } },
];

for (const { name, url, last, missing = false, lengths } of SITES) {
  test(`${name}: the box for a game has the hint beside its button as its description`, async ({ page }) => {
    test.skip(missing, `${name.toUpperCase()}_BASE_URL gives no ${name} preview`);
    await page.goto(url());
    const hint = page.locator("#game-hint");
    await expect(hint).toContainText(/\w/);
    const text = (await hint.textContent())!.replace(/\s+/g, " ").trim();
    await expect(page.getByRole("textbox", { name: /game record$/ })).toHaveAccessibleDescription(text);
  });

  for (const [length, record] of Object.entries(lengths)) {
    test(`${name}: a game of ${length} says so in its row and in "Continue your last review"`, async ({ page }) => {
      test.skip(missing, `${name.toUpperCase()}_BASE_URL gives no ${name} preview`);
      await page.addInitScript(([key, id]) => localStorage.setItem(key, id), [last, KEPT_ID]);
      await openKeptGames(page, url(), record);
      await expect(keptRows(page)).toHaveText(new RegExp(`(^|\\D)${length} · added `));
      await expect(page.getByRole("link", { name: /^Continue your last review/ })).toHaveText(new RegExp(`, ${length}$`));
    });
  }
}
