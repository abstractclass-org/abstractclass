// A network chosen that does not load (abscls-61561): the analysis goes back to the network that it used before
// (@abstractclass/analysis/session.svelte.ts, EngineSession's #goBack), on the review, on the Analysis board and on
// Openings. The case aborts the chosen network's download once the page has results from the first. On Openings the
// engine waits at a book position, so that case has no results: it aborts the download once the first network has
// loaded. The line above the analysis says that the network did not load (packages/site/src/engineLines.ts,
// networkBackLine), the engine settings name the first network again, and so do the settings kept in the browser. The
// positions get results again: the review is done again, and the board's position on screen has its search again. The
// engine's error report of kind "load" goes once, on check:all's build with its made-up PostHog key (tests/posthog.ts).
// Cyanotype and Mistak ship one network each (their engine.lock.json): their pages cannot choose another, and
// packages/analysis/src/session.test.ts holds their case (network-race.spec.ts says why, path by path). The games are
// the first turns of the layout test's game, and the engine runs on the CPU. Run:
// npm run test:layout -- --project=chromium tests/network-failure.spec.ts, with BASE_URL.
import { test, expect, type Page } from "./page-log.ts";
import { answerPostHog, keepBeacons, lookLikeAVisitor, named, untilLeave, withBeacons, type Sent } from "./posthog.ts";
import { leavePage } from "./review-events.ts";
import { openReviewFile } from "./review-file.ts";
import { keepBefore } from "./keep-before.ts";
import { NETWORK_WORDS } from "./network-hold.ts";
import { CHOSEN, CHOSEN_RADIO, ENGINE, FIRST, FIRST_RADIO, holdNetwork, networkSetting, NEW_GAME, RECORD }
  from "./network-choice.ts";
import { ENGINE_KEY } from "../src/lib/keys.ts";

/** The line above the analysis once it went back to the first network. */
const BACK_LINE = "The engine did not load the network that you selected. " +
  "It continues with the network that it used before.";

lookLikeAVisitor();

let sent: Sent[];
test.beforeEach(async ({ page, context }) => {
  sent = await answerPostHog(context);
  await keepBeacons(context);
  // No opening book: it holds the game's first positions, and the review would take their values from it, with no
  // search (book-review.spec.ts, "the book not loaded")
  await page.route("**/test-book/**", route => route.abort());
});

/** Chooses the network that does not load. Its download fails once `fail` runs: until then the analysis has dropped
 *  the first network's results and waits. */
async function chooseFailing(page: Page): Promise<{ fail: () => void }> {
  const { release: fail } = await holdNetwork(page, CHOSEN, "abort");
  await (await networkSetting(page)).getByRole("radio", { name: CHOSEN_RADIO }).click();
  return { fail };
}

/** The line shows, the settings name the first network again, on the page and in the browser, and the error goes in
 *  the report once. */
async function wentBack(page: Page) {
  await expect(page.getByRole("alert").filter({ hasText: BACK_LINE })).toBeVisible({ timeout: 60_000 });
  const menu = await networkSetting(page);
  await expect(menu.getByRole("radio", { name: FIRST_RADIO })).toBeChecked();
  await expect(menu.getByRole("radio", { name: CHOSEN_RADIO })).not.toBeChecked();
  await expect.poll(() => page.evaluate(key => JSON.parse(localStorage.getItem(key) ?? "{}").network, ENGINE_KEY))
    .toBe(FIRST);
}

/** The engine's error reports of kind "load" that the pages in the tab of `page` sent, once it left for the About
 *  page. On the Analysis board the report has gone before the leave, so the leave has its own check: with it, a second
 *  report would have come too. */
async function loadErrors(page: Page) {
  await leavePage(page, sent, "/about");
  expect((await untilLeave(page, sent, "engine_error")).at(-1), "the leave follows the error").toBe("$pageleave");
  return named(await withBeacons(page, sent), "engine_error").filter(e => e.error_kind === "load");
}

test("the review: a network chosen that does not load gives the analysis back to the first network, " +
     "which reviews again", async ({ page }) => {
  test.setTimeout(360_000);
  await openReviewFile(page, NEW_GAME, { engine: ENGINE });
  const done = page.getByText(/^Review done:/);
  await expect(done).toBeVisible({ timeout: 240_000 });
  const chosen = await chooseFailing(page);
  await expect(done).toHaveCount(0); // the review starts again for the network chosen
  chosen.fail();
  await wentBack(page);
  // The review is done again: the first network's results come from the store
  await expect(done).toBeVisible({ timeout: 120_000 });
  expect(await loadErrors(page)).toHaveLength(1);
});

test("the Analysis board: a network chosen that does not load gives the analysis back to the first network",
     async ({ page }) => {
  test.setTimeout(240_000);
  await keepBefore(page, ENGINE_KEY, ENGINE);
  await page.goto("/analysis#" + new URLSearchParams({ record: RECORD, via: "pasted_record" }));
  await expect(page.locator("main.review:not([aria-busy])")).toBeVisible({ timeout: 120_000 });
  // The line beside the position's search: its visits once the search is done (at its time limit on a slow machine),
  // the network's load while it loads
  const searched = page.getByText(/^[\d,]+ visits( · time limit)?$/), loads = page.getByText(NETWORK_WORDS);
  await expect(searched).toBeVisible({ timeout: 120_000 });
  const chosen = await chooseFailing(page);
  await expect(loads).toBeVisible(); // the analysis starts again for the network chosen
  await expect(searched).toHaveCount(0);
  chosen.fail();
  await wentBack(page);
  await expect(searched).toBeVisible({ timeout: 120_000 });
  await expect(loads).toHaveCount(0);
  expect(await loadErrors(page)).toHaveLength(1);
});

test("Openings: a network chosen that does not load has its line above the notice of a record that cannot open",
     async ({ page }) => {
  test.setTimeout(180_000);
  await page.unroute("**/test-book/**"); // Openings needs the book
  const served = await page.request.get("/test-book/prototype/index.json");
  test.skip(!served.ok() || !(served.headers()["content-type"] ?? "").includes("json"), "the site serves no test book");
  await keepBefore(page, ENGINE_KEY, ENGINE);
  await page.goto("/openings#record=no-record");
  const notice = /^Openings cannot open this record: .+ Openings shows your last position instead\.$/;
  const alerts = page.getByRole("alert");
  await expect(alerts).toHaveText([notice], { timeout: 120_000 });
  const loads = page.getByText(NETWORK_WORDS), shown = await alerts.elementHandle();
  await expect(loads).toHaveCount(0, { timeout: 120_000 });
  const chosen = await chooseFailing(page);
  await expect(loads).toBeVisible();
  chosen.fail();
  await wentBack(page);
  await expect(loads).toHaveCount(0, { timeout: 60_000 });
  await expect(alerts).toHaveText([BACK_LINE, notice]);
  // The notice is the same element: a screen reader does not read it again as the other line comes
  expect(await alerts.last().evaluate((e, before) => e === before, shown)).toBe(true);
  expect(await loadErrors(page)).toHaveLength(1);
});
