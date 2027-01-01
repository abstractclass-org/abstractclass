// The engine's failure on each page that runs it, on each site: Practice, the Board editor, the review and the Analysis
// board, and Hedge School's Openings. Cyanotype's cases run with CYANOTYPE_BASE_URL, and Mistak's with MISTAK_BASE_URL.
// Each page shows the site's line (engineLine in packages/site, UNMADE_LINES in packages/practice): what failed, then
// what the player can do. The error's message is the code's: it goes into the error report only, and the page never
// shows it. The engine's worker fails one request (engine-fault.ts), as practice-stop.spec.ts fails the bot's.
import { expect, test, type Page } from "./page-log.ts";
import { engineReports, lookLikeAVisitor, reportMessages, withBeacons, type Sent } from "./posthog.ts";
import { leavePage } from "./review-events.ts";
import { ENGINE_SITES, openEnginePage, UNSTARTED, type SiteName } from "./engine-page.ts";
import { openEditorPage } from "./editor-page.ts";
import { keepBefore } from "./keep-before.ts";
import { answerRequests, armFault, failOnce, FAULT_MESSAGE } from "./engine-fault.ts";
import { loadReviewFile } from "./review-file.ts";
import { chooseReviewFile, keepSettings, LITE } from "./cyanotype-review.ts";
import { PRACTICE_GAME_KEY } from "../src/lib/keys.ts";
import { PRACTICE_GAME_KEY as CYANOTYPE_GAME_KEY } from "../../cyanotype/src/lib/site.ts";
import { PRACTICE_GAME_KEY as MISTAK_GAME_KEY } from "../../mistak/src/lib/site.ts";

/** Each site's kept game: its key, the first player's name, and what it has more than the others' (Tak's start). */
const GAMES: Record<SiteName, { key: string; first: string; more: object }> = {
  "Hedge School": { key: PRACTICE_GAME_KEY, first: "Blue", more: {} },
  "Cyanotype": { key: CYANOTYPE_GAME_KEY, first: "Blue", more: {} },
  "Mistak": { key: MISTAK_GAME_KEY, first: "White", more: { start: "x5/x5/x5/x5/x5 1 1" } },
};

const ERROR = (engine: string) => `${engine} has an error. Load the page again.`;
const UNMADE = "The page has an error. Start a new game.";
const NOT_SET_ASIDE = "The page has an error. Your last game is not in Your games. To try to open that game again, " +
  "load the page again. If you start a new game, you can lose that game.";

/** The reports of the engine's errors of one kind: the event engine_error, and PostHog's exception. */
const reports = (sent: Sent[], kind: string) => engineReports(sent).filter(e => e.properties.error_kind === kind)
  .map(e => e.event).sort();

/** The site's red line `line`, alone: no line holds the error's message. */
async function shows(page: Page, line: string) {
  await expect(page.getByText(line, { exact: true })).toBeVisible({ timeout: 120_000 });
  await expect(page.getByText(FAULT_MESSAGE)).toHaveCount(0);
}

/** The change that each site's Board editor makes to its first position. */
const CHANGE: Record<SiteName, { role: "button" | "radio"; name: string }> = {
  "Hedge School": { role: "button", name: "Remove all edges" },
  "Cyanotype": { role: "button", name: "Remove all cells" },
  "Mistak": { role: "radio", name: "6 × 6" }, // its first board is empty
};
/** A page whose engine's worker fails at the first request after the page sets `engineEnds`, and at each one after it,
 *  until the page loads again (failLater). */
type FailsLater = { engineEnds?: boolean };
const failLater = (page: Page) => answerRequests(page, message => () =>
  (window as FailsLater).engineEnds ? new ErrorEvent("error", { message, cancelable: true }) : undefined, FAULT_MESSAGE);

lookLikeAVisitor();

for (const { name, at, skip, engine } of ENGINE_SITES) {
  const { key, first, more } = GAMES[name];
  const play = `Play as ${first}`;
  test.describe(name, () => {
    test.skip(!!skip, skip);
    let sent: Sent[];
    let page: Page;
    test.beforeEach(async ({ context }) => { ({ page, sent } = await openEnginePage(context, name)); });

    test("Practice's rules engine that does not start: the line, one report, and a new load plays", async () => {
      await failOnce(page, "init");
      await page.goto(at("/practice"));
      await shows(page, UNSTARTED(engine));
      await expect(page.getByRole("button", { name: play })).toHaveCount(0);
      await expect.poll(() => reports(sent, "practice"), { timeout: 15_000 }).toEqual(["$exception", "engine_error"]);
      expect(reportMessages(sent, "practice")).toEqual([FAULT_MESSAGE]); // the report has the code's message
      // The way out: the fault came once, so the page loaded again starts its engine
      await page.reload();
      await expect(page.getByRole("button", { name: play })).toBeEnabled({ timeout: 120_000 });
      await expect(page.getByText(UNSTARTED(engine))).toHaveCount(0);
      await leavePage(page, sent, at("/privacy"));
      expect(reports(await withBeacons(page, sent), "practice")).toEqual(["$exception", "engine_error"]);
    });

    /** Keeps a game with a field that the site's code cannot read: the page resumes it at each load. */
    const keepUnmade = async (moves: string[]) => {
      const manifest = await page.request.get(at("/engine/manifest.json")).then(r => r.json());
      const network = (manifest.artifacts as { kind: string; id: string }[]).find(a => a.kind === "model")!.id;
      await keepBefore(page, key, { version: 1, bot: { network, visits: 8, variety: "low" }, human: 0, name: "",
                                    seed: 1, moves, builds: null, started: new Date().toISOString(), ...more });
    };

    test("a kept game that the page cannot make: the settings card's line, one report, and a new game", async () => {
      await keepUnmade([]);
      await page.goto(at("/practice"));
      await shows(page, UNMADE);
      await expect(page.getByText(/is not iterable/)).toHaveCount(0); // the code's message
      await expect.poll(() => reports(sent, "practice"), { timeout: 15_000 }).toEqual(["$exception", "engine_error"]);
      // The report has the code's message, and the page does not show it
      const [message] = reportMessages(sent, "practice");
      expect(message).toBeTruthy();
      await expect(page.getByText(message)).toHaveCount(0);
      // The way out: a new game replaces the game kept
      await page.getByRole("button", { name: play }).click();
      await expect(page.getByText(UNMADE)).toHaveCount(0);
      await expect(page.getByRole("button", { name: play })).toHaveCount(0, { timeout: 60_000 });
    });

    // The scroll is the practice package's (PracticePage, showLines), so one site has the case. The side buttons are at
    // the card's foot, and the line is at its top. A phone's window is as tall as its browser's bars leave it (390 x 664
    // is Playwright's iPhone 13): the 844 pixels of the whole screen show the line and the side buttons together.
    if (name === "Hedge School") test("a side that starts no game, on a phone: its line comes into view", async () => {
      await page.setViewportSize({ width: 390, height: 664 });
      await keepUnmade(["D10-G10"]);
      await answerRequests(page, message => m => { // once armed, the rules engine fails as it reads a game
        if ((window as { failing?: boolean }).failing && m.request?.action?.startsWith("describe"))
          return { type: "error", id: m.id, message };
      }, FAULT_MESSAGE);
      await page.goto(at("/practice"));
      await shows(page, UNMADE);
      await expect(page.getByText(UNMADE)).toBeInViewport({ ratio: 1 });
      const side = page.getByRole("button", { name: play });
      await side.evaluate(e => e.scrollIntoView({ block: "start" })); // the page's end
      await expect(page.getByText(UNMADE)).not.toBeInViewport();
      await page.evaluate(() => { (window as { failing?: boolean }).failing = true; });
      await side.click();
      await expect(page.getByText(NOT_SET_ASIDE)).toBeInViewport({ ratio: 1 });
      await expect(side).toBeFocused();
    });

    test("the Board editor's engine that does not start: the line and one report", async () => {
      await failOnce(page, "init");
      await page.goto(at("/editor"));
      await shows(page, UNSTARTED(engine));
      await expect.poll(() => reports(sent, "load"), { timeout: 15_000 }).toEqual(["$exception", "engine_error"]);
      expect(reportMessages(sent, "load")).toEqual([FAULT_MESSAGE]); // the report has the code's message
    });

    // The worker ends once the board is drawn (failLater), as a tab short of memory ends it. The player keeps all that
    // does not need the engine: the changes, the field and Copy.
    test("the Board editor's engine that fails later: the line, one report, and the position still changes", async ({ context }) => {
      await context.grantPermissions(["clipboard-read", "clipboard-write"]);
      await failLater(page);
      const field = await openEditorPage(page, at("/editor"));
      const reached = page.getByText("A game can reach this position.");
      await expect(reached).toBeVisible({ timeout: 120_000 });
      const analyze = page.getByRole("button", { name: "Analyze", exact: true });
      await expect(analyze).toBeEnabled();
      const start = await field.inputValue();
      await page.evaluate(() => { (window as FailsLater).engineEnds = true; });
      await page.getByRole(CHANGE[name].role, { name: CHANGE[name].name, exact: true }).click();
      const line = page.getByText(ERROR(engine), { exact: true });
      await expect(line, "the line of the failure").toBeVisible();
      await expect(page.getByText(FAULT_MESSAGE)).toHaveCount(0);
      await expect(page.getByText("The engine cannot read this position")).toHaveCount(0); // it refused nothing
      await expect(reached).toHaveCount(0);
      await expect(field).not.toHaveValue(start);
      const changed = await field.inputValue();
      await page.getByRole("button", { name: /^Cop(y|ied)$/ }).click();
      await expect.poll(() => page.evaluate(() => navigator.clipboard.readText())).toBe(changed);
      await expect(analyze).toBeDisabled();
      await expect.poll(() => reports(sent, "load"), { message: "the report", timeout: 15_000 }).toEqual(["$exception", "engine_error"]);
      // The report has the code's message: the error's, and its cause's
      expect([...new Set(reportMessages(sent, "load"))]).toEqual([`the engine worker failed: ${FAULT_MESSAGE}`]);

      // The next change shows too, with the same line and no second report
      await field.fill(start);
      await field.press("Enter");
      await expect.poll(() => page.evaluate(() => Object.values(localStorage))).toContain(start);
      await expect(line, "the line after the next change").toBeVisible();
      // The line is on the engine, so it stays also beside the reason of a text that does not read
      await field.fill("not a position");
      await field.press("Enter");
      await expect(page.getByText("This is not a position that the editor can set up")).toBeVisible();
      await expect(line, "the line beside the reason").toBeVisible();
      await field.fill(start);
      await field.press("Enter");
      // The way out: the page loaded again has the position, and its engine reads it
      await page.reload();
      await expect(reached).toBeVisible({ timeout: 120_000 });
      await expect(field).toHaveValue(start);
      await expect(line).toHaveCount(0);
      expect(reports(await withBeacons(page, sent), "load"), "one report in all").toEqual(["$exception", "engine_error"]);
    });

    test("the Analysis board's engine that does not start: the line and its report", async () => {
      await failOnce(page, "init");
      await page.goto(at("/analysis"));
      await shows(page, UNSTARTED(engine));
      await expect.poll(() => reports(sent, "load"), { timeout: 15_000 }).toContain("engine_error");
    });

    // Openings is Hedge School's page only. It starts its engine as the Analysis board does.
    if (name === "Hedge School") test("Openings' engine that does not start: the line and its report", async () => {
      await failOnce(page, "init");
      await page.goto(at("/openings"));
      await shows(page, UNSTARTED(engine));
      await expect.poll(() => reports(sent, "load"), { timeout: 15_000 }).toContain("engine_error");
    });

    test("a search that fails: the engine panel's line, and a new load clears it", async () => {
      await failOnce(page, "search");
      await page.goto(at("/analysis"));
      await shows(page, ERROR(engine));
      // The way out: the fault came once, so the page loaded again searches with no failure. The position's candidates
      // show its search's result.
      await page.reload();
      const candidates = page.locator("table").filter({ hasText: "Visits" }).first().locator("[data-name]");
      await expect(candidates.first()).toBeAttached({ timeout: 120_000 });
      await expect(page.getByText(ERROR(engine))).toHaveCount(0);
    });

    test("the review's engine that does not start: the line and its report", async () => {
      test.setTimeout(240_000);
      await failOnce(page, "init", false);
      if (name === "Hedge School") {
        await page.goto(at("/review"));
        await loadReviewFile(page, "tests/fixtures/hedgefund-review.json");
      } else if (name === "Mistak") {
        await page.goto(at("/review"));
        await loadReviewFile(page, "tests/fixtures/mistak-review.json");
      } else {
        await keepSettings(page, { on: false, ...LITE }, {});
        await chooseReviewFile(page, "tests/fixtures/cyanotype-review.json");
      }
      await page.waitForURL(/#game=/, { timeout: 60_000 });
      // The tab then loads again by itself to review the game (the page's otherGame). Arm the fault once that review
      // shows (main.review, not its busy skeleton), so that it comes at the test's own load and not at the page's.
      await expect(page.locator("main.review:not([aria-busy])")).toBeVisible({ timeout: 120_000 });
      await armFault(page);
      await page.reload();
      await shows(page, UNSTARTED(engine));
      await expect.poll(() => reports(sent, "load"), { timeout: 15_000 }).toContain("engine_error");
    });
  });
}
