// A practice game that the browser refuses to keep in Your games (@abstractclass/storage/db.ts): the tab's memory holds
// it, on Hedge School and Cyanotype, for each reason (not-kept.ts): blocked site data, and a store that is full. Its end
// by Resign offers "Review the game", with the line that says that this tab alone holds the game. The settings card
// after "New game" says it of the last game, until the next game. A game that Abort ends is in Your games, and the
// card says it with the line. "Review the game" opens the review with no load of the page: Practice's engine workers
// end, and the review shows the game with its labels. Mistak's Practice has the same cases (mistak-practice.spec.ts).
// The bot runs on the CPU at 1 visit, and plays first. The review runs on the CPU at Lite, with one worker. The cases
// skip when a preview has no practice bot, and fail in CI. Run: npm run test:layout --
// tests/practice-not-kept.spec.ts --project=chromium, with BASE_URL and CYANOTYPE_BASE_URL.
import { expect, test, type Page } from "./page-log.ts";
import { declineGames } from "./cyanotype-consent.ts";
import { keepBefore } from "./keep-before.ts";
import { NOT_KEPT, STORE_FAILURES, expectTabOnly, expectTabReview, expectWorkersEnd, failAfterLoad, failBeforeLoad }
  from "./not-kept.ts";
import { CONSENT_KEY, ENGINE_KEY, PRACTICE_CHOICES_KEY } from "../src/lib/keys.ts";
import { ENGINE_KEY as CYANOTYPE_ENGINE_KEY, PRACTICE_CHOICES_KEY as CYANOTYPE_CHOICES_KEY }
  from "../../cyanotype/src/lib/site.ts";

const CYANOTYPE = process.env.CYANOTYPE_BASE_URL;

/** Each site: its keys, and the side that the bot plays first against. */
const SITES = [
  { site: "Hedge School", base: () => test.info().project.use.baseURL!, choicesKey: PRACTICE_CHOICES_KEY,
    engineKey: ENGINE_KEY },
  { site: "Cyanotype", base: () => CYANOTYPE!, choicesKey: CYANOTYPE_CHOICES_KEY, engineKey: CYANOTYPE_ENGINE_KEY },
];


/** The first network in the site's manifest. The case skips when the site has no practice bot. */
async function practiceNetwork(page: Page, base: string): Promise<string> {
  const manifest = await page.request.get(new URL("/engine/manifest.json", base).href).then(r => r.json()).catch(() => null);
  const artifacts = (manifest?.artifacts ?? []) as { kind: string; id: string }[];
  const bot = artifacts.some(a => a.kind === "practice-library"), model = artifacts.find(a => a.kind === "model");
  const why = "the preview has no practice bot: run `npm run engine` in the site's folder before its build";
  if ((!bot || !model) && process.env.CI) throw new Error(why);
  test.skip(!bot || !model, why);
  return model!.id;
}

/** Resign or Abort, confirmed. */
async function end(page: Page, what: "Resign" | "Abort") {
  await page.getByRole("button", { name: what, exact: true }).click();
  await page.getByRole("alertdialog", { name: what }).getByRole("button", { name: what, exact: true }).click();
}

for (const { site, base, choicesKey, engineKey } of SITES) {
  test.describe(site, () => {
    test.skip(site === "Cyanotype" && CYANOTYPE === undefined, "CYANOTYPE_BASE_URL gives no Cyanotype preview");

    for (const failure of STORE_FAILURES) {
      test(`${NOT_KEPT[failure].title}: a game's end offers its review, which this tab alone holds`, async ({ page }) => {
        test.setTimeout(300_000);
        const errors: string[] = [];
        page.on("pageerror", e => errors.push(String(e)));
        // The site's store of practice games answers, and the consent banner does not cover the page
        await page.context().route("**/api/practice-games", r => r.fulfill({ status: 201, contentType: "application/json",
                                                                             body: "{}" }));
        await declineGames(page.context());
        await keepBefore(page, CONSENT_KEY, { games: "denied" });
        const network = await practiceNetwork(page, base());
        await keepBefore(page, engineKey, { on: true, review: "lite", gpu: "off", workers: 1 });
        await keepBefore(page, choicesKey, { bot: { network, visits: 1, variety: "low" }, side: "red", name: "" });
        await failBeforeLoad(failure, page);
        await page.goto(new URL("/practice", base()).href);
        const red = page.getByRole("button", { name: "Play as Red" });
        const turn = page.getByRole("status").filter({ hasText: /Your turn:/ });
        const play = async () => {
          await expect(red).toBeEnabled({ timeout: 120_000 });
          await red.click();
          await expect(turn).toBeVisible({ timeout: 120_000 }); // after the bot's first move
        };
        await play();
        await failAfterLoad(failure, page);
        const line = page.locator("[data-tab-only]");
        // Abort: the game is in Your games, and the card says that this tab alone holds it
        await end(page, "Abort");
        await expect(red).toBeVisible();
        await expectTabOnly(page, failure, true);
        await expect(page.getByText(/^The game you aborted is in/)).toBeVisible();
        await play();
        await expect(line).toHaveCount(0); // until the next game
        // Resign: the game's end offers its review, and says that this tab alone holds the game
        await end(page, "Resign");
        await expect(page.getByRole("status").filter({ hasText: /You resigned/ })).toBeVisible();
        await expectTabOnly(page, failure);
        const review = page.getByRole("link", { name: "Review the game" });
        await expect(review).toBeVisible();
        // The card for a new game says it of the last game
        await page.getByRole("button", { name: "New game" }).click();
        await expectTabOnly(page, failure, true);
        await play();
        await end(page, "Resign");
        // The review opens with no load of the page: Practice's engine workers end, and the review shows its labels
        await expectWorkersEnd(page, async () => {
          await review.click();
          await expectTabReview(page, failure);
        });
        await expect(page.getByText(/^Review done/)).toBeVisible({ timeout: 120_000 });
        expect(errors).toEqual([]);
      });
    }
  });
}
