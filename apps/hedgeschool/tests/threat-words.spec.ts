// The threat's words on the three sites (packages/review/src/ReviewView.svelte): the title of the engine header's switch
// and the line of the key x in the list of keys name the other player by the game's own word (GameWords.opponent):
// "enemy" on Hedge School, "opponent" on Cyanotype and Mistak. The Analysis board shows them with the engine off.
// mistak-threat.spec.ts has the titles where there is no threat. Cyanotype's case skips when CYANOTYPE_BASE_URL gives no
// preview, and Mistak's when MISTAK_BASE_URL gives none. Run:
// npm run test:layout -- tests/threat-words.spec.ts --project=chromium, with BASE_URL, CYANOTYPE_BASE_URL and
// MISTAK_BASE_URL.
import { expect, test } from "./page-log.ts";
import { testRecord } from "./cyanotype-review.ts";
import type { SiteName } from "./engine-page.ts";
import { QUIET } from "./quiet-site.ts";
import { SITES } from "./three-sites.ts";

const OF: Record<SiteName, { record: () => string; threat: string }> = {
  "Hedge School": { record: () => "1. D10-G10 2. N11-Q10 L10-N11 *", threat: "the enemy's best turn if you pass" },
  Cyanotype: { record: testRecord, threat: "the opponent's best turn if you pass" },
  // After the first two plies, which have no threat
  Mistak: { record: () => '[Size "6"]\n\n1. a1 f6\n2. c3 d4 *\n', threat: "the opponent's best move if you skip your move" },
};

for (const site of SITES) {
  test.describe(site.name, () => {
    test.skip(!!site.skip, site.skip);

    test("the threat's switch and its key help name the other player by the game's word", async ({ page }) => {
      const { record, threat } = OF[site.name];
      await QUIET[site.name](page);
      await page.goto(site.at(`/analysis#${new URLSearchParams({ record: record(), at: "999" })}`));
      const button = page.getByRole("button", { name: "Show threat", exact: true });
      await expect(button).toHaveAttribute("title", /best/, { timeout: 120_000 }); // the engine has read the position
      await expect(button).toHaveAttribute("title", `Show threat: ${threat}`);
      await page.keyboard.press("?");
      await expect(page.getByRole("dialog", { name: "Keys and clicks" }).getByText("Show or hide the threat"))
        .toHaveText(`Show or hide the threat: ${threat}`);
    });
  });
}
