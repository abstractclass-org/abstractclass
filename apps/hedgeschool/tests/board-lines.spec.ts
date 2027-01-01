// The place of the lines over a board (design 21, item 5, abscls-8tl1.151), on the three sites: a notice over the
// Analysis board (BoardLines.svelte in packages/site), the line of a game that this tab alone holds over a review
// (LinesOver.svelte in packages/review), and the komi's line over Hedge School's Openings. The lines start at the
// view's left edge: the board's, or the summary's where it has a column of its own. The view leaves their height out
// of its own, so the step buttons stay in the window with no scrolling. The widths: 1,100 pixels, where the width
// limits Hedge School's square board, 1,440, where the height limits it, and one column (390), where the page scrolls
// and the step bar is fixed to the window. The notice's words are in refused-move.spec.ts. The engine is off. Run: npm
// run test:layout -- --project=chromium tests/board-lines.spec.ts, with CYANOTYPE_BASE_URL and MISTAK_BASE_URL.
import { expect, test, type BrowserContext, type Page } from "./page-log.ts";
import { answeredAndOff, keepAll } from "./keep-before.ts";
import { boardMoves, keepBoard } from "./keep-board.ts";
import { declineGames } from "./cyanotype-consent.ts";
import { CYANOTYPE, noReview } from "./cyanotype-review.ts";
import { declineMistakGames } from "./mistak-consent.ts";
import { MISTAK, NO_MISTAK } from "./mistak-review.ts";
import { NOT_KEPT, blockStorage } from "./not-kept.ts";
import { chooseFile, fileInput, openWithVariation } from "./review-file.ts";
import { ANALYSIS_FILE_VERSION } from "../../../packages/analysis/src/files.ts";
import { boardOfLine, type KeptBoard } from "../../../packages/analysis/src/kept.ts";
import { boardLink } from "../src/lib/game/board.ts";
import { boardLink as cyanotypeLink } from "../../cyanotype/src/lib/game/board.ts";
import { ENGINE_KEY as CYANOTYPE_ENGINE } from "../../cyanotype/src/lib/site.ts";
import { boardLink as mistakLink } from "../../mistak/src/lib/game/board.ts";
import { ENGINE_KEY as MISTAK_ENGINE } from "../../mistak/src/lib/site.ts";

interface Site {
  name: string;
  /** The site's key in openWithVariation. */
  key: keyof typeof openWithVariation;
  /** The site's preview: Hedge School's is the tests' base URL. */
  base?: string;
  /** Why the site's cases cannot run, or "". */
  skip: (page: Page) => Promise<string>;
  link: (origin: string, board: KeptBoard, at: number) => string;
  /** The analysis file's format (the site's analysisFile.ts). */
  format: string;
  start?: string;
  /** Two moves, then one that the rules refuse after them. */
  line: string[];
  /** Before each page of `context` loads: the visitor has answered the consent notice, and the engine is off. */
  before: (context: BrowserContext) => Promise<unknown>;
}

const OFF = { on: false, gpu: "off" };
const SITES: Site[] = [{
  name: "Hedge School", key: "hedgeschool", skip: async () => "", link: boardLink,
  format: "hedge-school-analysis",
  line: ["A10-D9", "N11-Q10", "A10-D9"],
  before: answeredAndOff,
}, {
  name: "Cyanotype", key: "cyanotype", base: CYANOTYPE, skip: noReview, link: cyanotypeLink,
  format: "cyanotype-analysis",
  line: ["1:-1,1>2:0,-1", "1:-1,1>2:-2,1", "1:-1,1>2:0,-1"],
  before: async context => {
    await declineGames(context);
    await keepAll(context, { [CYANOTYPE_ENGINE]: OFF });
  },
}, {
  name: "Mistak", key: "mistak", base: MISTAK, skip: async () => (MISTAK ? "" : NO_MISTAK), link: mistakLink,
  format: "mistak-analysis",
  start: "x5/x5/x5/x5/x5 1 1", line: ["a1", "e5", "a1"],
  before: async context => {
    await declineMistakGames(context);
    await keepAll(context, { [MISTAK_ENGINE]: OFF });
  },
}];

/** The windows with columns: the width limits Hedge School's board in the first, and the height in the second. */
const COLUMNS = [{ width: 1100, height: 900 }, { width: 1440, height: 900 }];
const PHONE = { width: 390, height: 844 };

/** What is wrong with the places on the page in a window of `size`, in words, or nothing: the line that holds `line`
 *  stands at the view's left edge, over the view, and the step buttons are in the window. For expect.poll. */
const faults = (page: Page, line: string, size: { width: number; height: number }) => async () => {
  await page.setViewportSize(size);
  return page.evaluate(line => {
    const text = document.createRange();
    text.selectNodeContents([...document.querySelectorAll("p")].find(p => p.checkVisibility() && p.textContent!.includes(line))!);
    const at = text.getBoundingClientRect(), view = document.querySelector("main.review :is(.summary-col, .board-col)")!.getBoundingClientRect();
    const steps = [...document.querySelectorAll(".step-dock button")].map(b => b.getBoundingClientRect());
    const indent = Math.round(at.left - view.left), under = Math.round(at.bottom - view.top);
    const below = Math.round(Math.max(...steps.map(b => b.bottom)) - innerHeight);
    return [
      Math.abs(indent) > 1 && `the line starts ${indent} pixels from the view's left edge`,
      under > 0 && `the view hides ${under} pixels of the line`,
      !steps.length && "the page has no step buttons",
      below > 0 && `the step buttons end ${below} pixels under the window`,
      document.documentElement.scrollWidth > innerWidth && "the page is wider than the window",
    ].filter(fault => fault !== false);
  }, line);
};

const NOTICE = "The Analysis board cannot load this link", FILE_NOTICE = "The Analysis board cannot load this file";

/** The places of the board's column and of the side column, in whole pixels. */
const places = (page: Page) => page.evaluate(() => [".board-col", ".side"].map(selector => {
  const box = document.querySelector(selector)!.getBoundingClientRect();
  return [box.left, box.top, box.right, box.bottom].map(Math.round);
}));
/** Loads a file that holds `content` on the board's page. */
const loadFile = (page: Page, content: object) =>
  chooseFile(fileInput(page), { name: "analysis.json", mimeType: "application/json", buffer: Buffer.from(JSON.stringify(content)) });
/** The engine of an analysis file whose network no site ships: the board asks before it opens the file. */
const GONE = { network: "gone", networkName: "Gone", model: "ab".repeat(32) };

for (const site of SITES) {
  test.describe(site.name, () => {
    const start = site.start ? { start: site.start } : {};
    const own: KeptBoard = { ...boardOfLine(site.line.slice(0, 2)), ...start };
    /** The refused link, on a page of the browser that keeps the player's own board. */
    async function refusedLink(page: Page, baseURL: string) {
      const origin = site.base ?? baseURL;
      await keepBoard(page, own, origin);
      return site.link(origin, { ...boardOfLine(site.line), ...start }, site.line.length);
    }
    const noticeShown = async (page: Page) => {
      await expect(page.getByRole("alert")).toContainText(NOTICE, { timeout: 60_000 });
      await expect(boardMoves(page)).toHaveCount(own.main.length, { timeout: 60_000 });
    };

    test.beforeEach(async ({ page, context }) => {
      const skip = await site.skip(page);
      test.skip(!!skip, skip);
      await site.before(context);
      await page.setViewportSize(COLUMNS[0]);
    });

    test(`${site.name}: the Analysis board's notice starts at the board's left edge, with the step buttons in view`,
         async ({ page, baseURL }) => {
      await page.goto(await refusedLink(page, baseURL!));
      await noticeShown(page);
      for (const size of COLUMNS) await expect.poll(faults(page, NOTICE, size)).toEqual([]);
    });

    // No new load of the page: the view on screen makes the room, and takes it back. In a window of 1,100 pixels Hedge
    // School's board keeps its size and only moves, so the side column must be measured again for the move alone. A file
    // that the page cannot read brings the notice. The next file takes it away, and Cancel in its question keeps the
    // board. (A file whose moves the rules refuse loads the page again.)
    test(`${site.name}: a notice that comes over an open board, then goes, leaves the step buttons in view`,
         async ({ page, baseURL }) => {
      const origin = site.base ?? baseURL!;
      await keepBoard(page, own, origin);
      await page.goto(new URL("/analysis", origin).href);
      await expect(boardMoves(page)).toHaveCount(own.main.length, { timeout: 60_000 });
      const alone = await places(page), view = await page.locator("main.review").elementHandle();
      await loadFile(page, {});
      await expect(page.getByRole("alert")).toContainText(FILE_NOTICE, { timeout: 60_000 });
      await expect.poll(faults(page, FILE_NOTICE, COLUMNS[0])).toEqual([]);
      await loadFile(page, { format: site.format, version: ANALYSIS_FILE_VERSION, exported: "", site: "x", engine: GONE, board: own, analyses: [] });
      await page.getByRole("dialog", { name: "The file's network is not available" }).getByRole("button", { name: "Cancel" })
        .click({ timeout: 60_000 });
      await expect(page.getByRole("alert")).toHaveCount(0);
      await expect.poll(() => places(page), { message: "the view's places with no notice" }).toEqual(alone);
      expect(await view!.evaluate(main => main.isConnected), "the same view all along").toBe(true);
    });

    test(`${site.name}: in one column a long notice stands over the board, and hides none of it`,
         async ({ page, baseURL }) => {
      await page.setViewportSize(PHONE);
      await page.goto(await refusedLink(page, baseURL!));
      await noticeShown(page);
      await expect.poll(faults(page, NOTICE, PHONE)).toEqual([]);
    });

    test(`${site.name}: the line over a review starts at the view's left edge, with the step buttons in view`,
         async ({ page, context }) => {
      await blockStorage(page);
      expect(await openWithVariation[site.key](page, context)).toBe("");
      await expect(page.locator("main.review:not([aria-busy])")).toBeVisible({ timeout: 60_000 });
      for (const size of COLUMNS) await expect.poll(faults(page, NOT_KEPT.blocked.why, size)).toEqual([]);
    });
  });
}

test("Hedge School: the line over Openings starts at the board's left edge, with the step buttons in view", async ({ page, context }) => {
  await answeredAndOff(context);
  await page.goto("/openings#" + new URLSearchParams({ record: '[Komi "-300"]\n\n1. A10-D9 2. N11-Q10 *' }));
  const line = "The opening book is at komi 0";
  await expect(page.getByRole("status").filter({ hasText: line })).toBeVisible({ timeout: 60_000 });
  for (const size of COLUMNS) await expect.poll(faults(page, line, size)).toEqual([]);
});
