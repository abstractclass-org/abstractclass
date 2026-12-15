// The Analysis board's address on the three sites (Hedge School's design 21): each board reads whether the part after
// `#` holds a game as Hedge School's does (packages/site's addressHash.ts, holdsGame). An address with a key that is not
// a kept game's id or a place, such as `#via=x`, holds a game: the board takes it out of the address and tries to read
// it. It holds no link that reads, so the board refuses it and opens the player's own analysis. Cyanotype's cases skip
// when CYANOTYPE_BASE_URL gives no preview, and Mistak's when MISTAK_BASE_URL gives none. Run:
// npx playwright test tests/analysis-address.spec.ts --project=chromium, with BASE_URL, CYANOTYPE_BASE_URL and
// MISTAK_BASE_URL.
import { expect, test } from "./page-log.ts";
import { CYANOTYPE } from "./cyanotype-review.ts";
import { MISTAK, NO_MISTAK } from "./mistak-review.ts";

const SITES = [
  { name: "Hedge School", origin: () => undefined, skip: "" },
  { name: "Cyanotype", origin: () => CYANOTYPE, skip: CYANOTYPE ? "" : "CYANOTYPE_BASE_URL gives no Cyanotype preview" },
  { name: "Mistak", origin: () => MISTAK, skip: MISTAK ? "" : NO_MISTAK },
];

for (const site of SITES) {
  test.describe(site.name, () => {
    test.skip(!!site.skip, site.skip);
    const at = (path: string) => (site.origin() ? new URL(path, site.origin()).href : path);

    test("an address of #via=x is refused as a link that does not load, and leaves the address", async ({ page }) => {
      await page.goto(at("/analysis#via=x"));
      await expect(page.getByRole("alert")).toHaveText("The Analysis board cannot load this link: the link is from another " +
        "version of this site. Your own analysis is here instead.", { timeout: 120_000 });
      await expect(page).toHaveURL(url => url.pathname === "/analysis" && !url.hash);
    });
  });
}
