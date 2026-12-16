// A practice game that the browser did not keep in Your games (@abstractclass/practice, saveWith and NotKeptLine), on
// Hedge School and Cyanotype, for each reason (not-kept.ts): blocked site data, and a store that is full. Its end by
// Resign offers no "Review the game" and says why, with the line that helps. The settings card after "New game" says it
// still. A game that Abort ends says it on the card too, and the card does not say that the aborted game is in Your
// games. Mistak's Practice has the same cases (mistak-practice.spec.ts). The bot runs on the CPU at 1 visit, and plays
// first. The cases skip when a preview has no practice bot, and fail in CI. Run: npm run test:layout --
// tests/practice-not-kept.spec.ts --project=chromium, with BASE_URL and CYANOTYPE_BASE_URL.
import { expect, test, type Page } from "./page-log.ts";
import { declineGames } from "./cyanotype-consent.ts";
import { keepBefore } from "./keep-before.ts";
import { NOT_KEPT, STORE_FAILURES, expectNotKept, failAfterLoad, failBeforeLoad } from "./not-kept.ts";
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

/** The page's words before the reason (NotKeptLine). */
const WHY = "Your last game is not in Your games. ";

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
      test(`${NOT_KEPT[failure].title}: a game's end and Abort say why the game is not in Your games`, async ({ page }) => {
        test.setTimeout(240_000);
        const errors: string[] = [];
        page.on("pageerror", e => errors.push(String(e)));
        // The site's store of practice games answers, and the consent banner does not cover the page
        await page.context().route("**/api/practice-games", r => r.fulfill({ status: 201, contentType: "application/json",
                                                                             body: "{}" }));
        await declineGames(page.context());
        await keepBefore(page, CONSENT_KEY, { games: "denied" });
        const network = await practiceNetwork(page, base());
        await keepBefore(page, engineKey, { on: false, review: "lite", gpu: "off" });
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
        // Resign: the game's end offers no review, and says why
        await end(page, "Resign");
        await expectNotKept(page, failure, WHY);
        await expect(page.getByRole("status").filter({ hasText: /You resigned/ })).toBeVisible();
        await expect(page.getByRole("link", { name: /^(Review|Analyze) the game$/ })).toHaveCount(0);
        // The card for a new game says it still, until the next game
        await page.getByRole("button", { name: "New game" }).click();
        await expectNotKept(page, failure, WHY);
        await play();
        await expect(page.getByText(WHY)).toHaveCount(0);
        // Abort: the card says why, and not that the game is in Your games
        await end(page, "Abort");
        await expect(red).toBeVisible();
        await expectNotKept(page, failure, WHY);
        await expect(page.getByText(/^The game you aborted is in/)).toHaveCount(0);
        expect(errors).toEqual([]);
      });
    }
  });
}
