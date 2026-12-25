// An address pasted in the address bar over a shared review's arrival step, "A shared review", on the three sites:
// Hedge School's src/lib/review/Arrival.svelte, and Cyanotype's and Mistak's SharedArrival.svelte. The step's link has
// left the address, so the pasted one changes the part after the `#` alone, and the browser loads no page. The step
// then loads the page again (openArrived in packages/site/src/tabPage.svelte.ts), once, and the address opens as on a
// fresh load (abscls-dxw6):
// - A kept game (`#game=`) opens its review.
// - Another shared review (`#packed=`) opens its own arrival step.
// - The same shared review again opens its arrival step.
// review-address.spec.ts and mistak-review-address.spec.ts paste over the Review tab and over a review. The engine is
// off. Cyanotype's cases run when CYANOTYPE_BASE_URL gives its preview, and Mistak's when MISTAK_BASE_URL gives its.
// Run, with BASE_URL (and CYANOTYPE_BASE_URL, MISTAK_BASE_URL):
//   npm run test:layout -- tests/arrival-address.spec.ts --project=chromium
import { readFileSync } from "node:fs";
import { expect, test, type Page } from "./page-log.ts";
import { encodeShare } from "../src/lib/game/share.ts";
import { parseRecord } from "../src/lib/game/record.ts";
import { CONSENT_KEY, ENGINE_KEY } from "../src/lib/keys.ts";
import { encodeShare as encodeCyanotype } from "../../cyanotype/src/lib/game/share.ts";
import { parseRecord as parseCyanotype } from "../../cyanotype/src/lib/game/record.ts";
import { encodeShare as encodeMistak } from "../../mistak/src/lib/game/share.ts";
import { parseRecord as parseMistak } from "../../mistak/src/lib/game/record.ts";
import { declineGames } from "./cyanotype-consent.ts";
import { noReview, testRecord } from "./cyanotype-review.ts";
import { keepBefore } from "./keep-before.ts";
import { declineMistakGames } from "./mistak-consent.ts";
import { MISTAK, NO_MISTAK, readMistakReview } from "./mistak-review.ts";

// The links hold no engine results. A network and an engine that the sites lack: a review uses the browser's.
const SENDER = { module: "00000000", model: "00000000", visits: 512, branches: [] };
const { record }: { record: string } = JSON.parse(readFileSync("tests/fixtures/hedgefund-review.json", "utf8"));
const enclosure = parseRecord(record), blueprints = parseCyanotype(testRecord(4));
const tak = parseMistak(readMistakReview().record);

/** A site: its address (none: this run's base URL), why its case cannot run here ("" when it can), and the link of its
 *  test game's first `moves` moves. */
type Site = { name: string; base?: string; missing: (page: Page) => Promise<string>;
              packed: (moves: number) => string };
const SITES: Site[] = [
  { name: "Hedge School", missing: async () => "",
    packed: n => encodeShare({ ...SENDER, tags: enclosure.tags, moves: enclosure.moves.slice(0, n) }) },
  { name: "Cyanotype", base: process.env.CYANOTYPE_BASE_URL, missing: noReview,
    packed: n => encodeCyanotype({ ...SENDER, tags: blueprints.tags, moves: blueprints.moves.slice(0, n) }) },
  { name: "Mistak", base: MISTAK, missing: async () => (MISTAK ? "" : NO_MISTAK),
    packed: n => encodeMistak({ ...SENDER, tags: tak.tags, moves: tak.moves.slice(0, n) }) },
];

/** Puts `hash` after the address's `#`, as a link pasted in the address bar over the page does: no page loads. */
const paste = (page: Page, hash: string) => page.evaluate(h => { location.hash = h; }, hash);

/** The arrival step of a link of `moves` moves shows, and the link has left the address: the step then listens to it.
 *  Each site has its own word for a move. */
async function stepShows(page: Page, moves: number) {
  // The address first: a page that loads again for a pasted link shows its old step until then, which can have the same
  // text. This waits for the page's load too, which can end long after the step shows.
  await expect(page).toHaveURL(url => url.pathname === "/review" && !url.hash, { timeout: 120_000 });
  const text = new RegExp(`A shared review.*, ${moves} \\p{L}+\\.`, "su");
  await expect(page.locator("main")).toContainText(text, { timeout: 20_000 });
}
/** The review is open in full. Before that, the page can still load for the review's address, or load again. */
const reviewShows = (page: Page) =>
  expect(page.locator("main.review:not([aria-busy])")).toBeVisible({ timeout: 120_000 });

for (const site of SITES) {
  test(`${site.name}: an address pasted over a shared review's arrival step opens as on a fresh load`,
    async ({ page, context, baseURL }) => {
      const missing = await site.missing(page);
      test.skip(!!missing, missing);
      // The visitor has answered the consent notice, which covers the page's foot until they choose.
      await declineGames(context);
      await declineMistakGames(context);
      await keepBefore(page, CONSENT_KEY, { games: "denied" });
      await keepBefore(page, ENGINE_KEY, { on: false, gpu: "off" });
      const first = `packed=${site.packed(6)}`, second = `packed=${site.packed(4)}`;

      // A game that this browser keeps, from the first link
      await page.goto(new URL(`/review#${first}`, site.base ?? baseURL).href);
      await stepShows(page, 6);
      await page.getByRole("button", { name: "Review it" }).click();
      await expect(page).toHaveURL(/\/review#game=[\w-]+$/, { timeout: 120_000 });
      const game = new URL(page.url()).hash.slice(1);
      await reviewShows(page);
      await paste(page, first); // over its review
      await stepShows(page, 6);

      // Each load counts as it starts: a page that loads again before its load ends counts too
      let loads = 0;
      page.on("request", request => { if (request.isNavigationRequest()) loads++; });
      /** Pastes `hash` over the step, and waits for the page's load that it brings: the `count`th. */
      const pasteOver = async (hash: string, count: number) => {
        await paste(page, hash);
        await expect.poll(() => loads, { message: "the page's loads", timeout: 60_000 }).toBe(count);
      };
      await pasteOver(second, 1);
      await stepShows(page, 4);
      await pasteOver(second, 2); // the same link again
      await stepShows(page, 4);
      await pasteOver(game, 3);
      await reviewShows(page); // a page that loads again for its own address does so before this
      await expect(page).toHaveURL(url => url.hash === `#${game}`);
      expect(loads, "the page's loads").toBe(3);
    });
}
