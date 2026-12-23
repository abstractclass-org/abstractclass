// The Analysis board kept in this browser when the engine fails while one of its lines loads (design 21, item 6), on the
// three sites, and Hedge School's openings page, whose board is kept the same way. A failure is no refusal of the line:
// the panel shows the engine's line, the player's next move is added to the kept tree in the store and takes nothing
// from it, and a new load of the page brings the kept analysis back whole, with that move. Before, the line dropped with
// no word, and the next move wrote the shorter tree over the kept one. A new board still replaces the kept one whole.
// The annotated record is written from the lines on the screen (designs 13 and 21): on the board and in a review whose
// variation the engine failed to read, the Export menu gives the engine's line and no record, the file has every line,
// and the record comes whole after a new load. Mistak's review then has no link to PTN Ninja, which holds the record.
// The failure is the engine module's "error" reply to the line's describe_game, as a trap of the module gives it
// (keep-board.ts, failLineOnce). @abstractclass/analysis's keptLoad.test.ts checks the other places of a failure, the
// other changes of the tree, and a review's variations.
// The board's engine is off: the rules worker loads the lines. Cyanotype's cases run when CYANOTYPE_BASE_URL gives its
// preview with the engine's files, and Mistak's when MISTAK_BASE_URL gives its preview. Run, with BASE_URL:
// npm run test:layout -- --project=chromium tests/kept-lines-failure.spec.ts
import { expect, test, type BrowserContext, type Page } from "./page-log.ts";
import { readFileSync } from "node:fs";
import type { KeptBoard } from "../../../packages/analysis/src/kept.ts";
import { CONSENT_KEY, ENGINE_KEY } from "../src/lib/keys.ts";
import { OPENINGS_ID } from "../src/lib/game/store.ts";
import { writePosition } from "../../cyanotype/src/lib/game/position.ts";
import type { SitePosition } from "../../cyanotype/src/lib/board/position.ts";
import { ENGINE_KEY as CYANOTYPE_ENGINE_KEY } from "../../cyanotype/src/lib/site.ts";
import { declineGames } from "./cyanotype-consent.ts";
import { hexSpot } from "./cyanotype-notes.ts";
import { CYANOTYPE, LITE, STORED, noReview, reviewStoredFile } from "./cyanotype-review.ts";
import { keepBefore } from "./keep-before.ts";
import { boardMoves, failLineOnce, keepBoard, storedBoard, trapped } from "./keep-board.ts";
import { declineMistakGames } from "./mistak-consent.ts";
import { square } from "./mistak-practice.ts";
import { MISTAK, MISTAK_REVIEW, NO_MISTAK, choose, keepEngineOff, openMistakReview, savedExport } from "./mistak-review.ts";
import { openReviewFile, type ReviewFileInput } from "./review-file.ts";

const fixtures = JSON.parse(readFileSync("../cyanotype/src/lib/board/fixtures.json", "utf8")).fixtures as
  { name: string; position: SitePosition }[];
/** A set-up start of Cyanotype that a game reaches, Red to move. */
const MIDDLE = writePosition(fixtures.find(f => f.name === "A middle game")!.position);

interface Site {
  site: string;
  origin?: string; // none: the tests' base URL
  engine: string; // its name in the engine's line
  prepare(page: Page, context: BrowserContext): Promise<string>; // why the case cannot run, or ""
  board: KeptBoard; // the kept board: a main line, whose line the engine fails at, and a variation from the start
  play(page: Page): Promise<void>; // plays `move` from the start
  move: string;
}
const SITES: Site[] = [
  {
    site: "Hedge School", engine: "The engine",
    async prepare(page) {
      await keepBefore(page, CONSENT_KEY, { games: "denied" });
      await keepBefore(page, ENGINE_KEY, { on: false, gpu: "off" });
      return "";
    },
    board: { version: 2, main: ["D10-G10", "N11-Q10"], nodes: [["D10-G10", -1], ["D10-G10 N11-Q10", -1], ["D10-F12", 0]] },
    async play(page) {
      for (const name of ["D10", "G9"]) await page.getByRole("button", { name, exact: true }).click();
    },
    move: "D10-G9",
  },
  {
    site: "Cyanotype", origin: CYANOTYPE, engine: "StampDuty",
    async prepare(page, context) {
      const skip = await noReview(page);
      if (skip) return skip;
      await declineGames(context);
      await keepBefore(page, CYANOTYPE_ENGINE_KEY, { ...LITE, on: false });
      return "";
    },
    board: { version: 2, main: ["1@0,5"], nodes: [["1@0,5", -1], ["1@2,4", 0]], start: MIDDLE },
    // A placement: a click on the mover's first blueprint, whose drawing takes the pointer, then on the anchor's hex
    async play(page) {
      const box = (await page.locator("svg.hand.takes > svg:nth-of-type(1) g.cell").first().boundingBox())!;
      await page.mouse.click(box.x + box.width / 2, box.y + box.height / 2);
      await expect(page.locator("g.input circle.dot").first()).toBeVisible(); // the anchors
      const at = await hexSpot(page, [1, 5]);
      await page.mouse.click(at.x, at.y);
    },
    move: "1@1,5",
  },
  {
    site: "Mistak", origin: MISTAK, engine: "Takumi",
    async prepare(page, context) {
      if (!MISTAK) return NO_MISTAK;
      await declineMistakGames(context);
      await keepEngineOff(page);
      return "";
    },
    // Each player's flat from the opening on 6x6, White to move at move 2
    board: { version: 2, main: ["c3", "d4"], nodes: [["c3", -1], ["c3 d4", -1], ["b2", 0]], start: "x6/x6/x6/x6/x6/2,1,x4 1 2" },
    play: page => square(page, "e5").click(),
    move: "e5",
  },
];

/** The paths of the moves in the board's move list. */
const paths = (page: Page) => boardMoves(page).evaluateAll(moves => moves.map(m => (m as HTMLElement).dataset.path!).sort());
const keysOf = (board: KeptBoard) => board.nodes.map(n => n[0]);
const alert = (page: Page) => page.getByRole("alert");
/** Asks for the annotated record as a file, and checks that the menu's note is the engine's line, with no file. */
async function expectNoRecord(page: Page, engine: string) {
  let files = 0;
  const count = () => { files++; };
  page.on("download", count);
  await choose(page, /^Annotated record as a file/);
  await expect(page.getByRole("status").filter({ hasText: `${engine} has an error. Load the page again.` })).toBeVisible();
  page.off("download", count);
  expect(files, "the files saved").toBe(0);
}
const record = async (page: Page) => (await savedExport(page, /^Annotated record as a file/)).text;

for (const { site, origin, engine, prepare, board, play, move } of SITES) {
  test.describe(site, () => {
    /** Opens the kept board, whose main line the engine fails to read: the variation alone, and the engine's line. */
    async function openFailed(page: Page, context: BrowserContext) {
      test.setTimeout(180_000);
      const skip = await prepare(page, context);
      test.skip(!!skip, skip);
      await failLineOnce(page, board.main.join(" "));
      await keepBoard(page, board, origin);
      await page.goto(origin ? new URL("/analysis", origin).href : "/analysis");
      await expect(page).toHaveTitle(`Analysis board · ${site}`);
      await expect(alert(page)).toHaveText(`${engine} has an error. Load the page again.`, { timeout: 120_000 });
      expect(await trapped(page)).toBe(true);
      expect(await paths(page)).toEqual([board.nodes.at(-1)![0]]);
    }

    test(`${site}: an engine that fails as the kept board loads: a move adds to the kept analysis, and a new load brings it whole`, async ({ page, context }) => {
      await openFailed(page, context);
      await play(page);
      await expect.poll(() => paths(page)).toContain(move);
      await expect.poll(() => storedBoard(page)).toEqual({ ...board, nodes: [...board.nodes, [move, expect.any(Number)]] });
      await page.reload();
      await expect.poll(() => paths(page), { timeout: 120_000 }).toEqual([...keysOf(board), move].sort());
      await expect(alert(page)).toHaveCount(0);
      expect(await trapped(page)).toBe(false);
    });

    test(`${site}: after that failure the board gives no annotated record, its file is whole, and a new load gives the record`, async ({ page, context }) => {
      await openFailed(page, context);
      await expectNoRecord(page, engine);
      const file = JSON.parse((await savedExport(page, /^Analysis file/)).text) as { board: KeptBoard };
      expect(keysOf(file.board).sort()).toEqual(keysOf(board).sort());
      await page.reload();
      await expect.poll(() => paths(page), { timeout: 120_000 }).toEqual(keysOf(board).sort());
      const text = await record(page);
      for (const m of [...board.main, board.nodes.at(-1)![0]]) expect(text).toContain(m);
    });

    test(`${site}: a new board after that failure replaces the kept analysis whole`, async ({ page, context }) => {
      await openFailed(page, context);
      await page.getByRole("button", { name: "New", exact: true }).click();
      await page.getByRole("menuitem", { name: /^Standard start/ }).first().click();
      await page.getByRole("button", { name: "Replace it" }).click({ timeout: 120_000 });
      await expect.poll(async () => (await storedBoard(page))?.nodes, { timeout: 120_000 }).toEqual([]);
      await page.reload();
      await expect(page.getByRole("button", { name: "New", exact: true })).toBeVisible({ timeout: 120_000 });
      expect(await paths(page)).toEqual([]);
    });
  });
}

/** The review file at `path` with one variation, the single move `move` from the start. */
function withVariation(path: string, move: string): ReviewFileInput {
  const file = JSON.parse(readFileSync(path, "utf8"));
  file.branches = { version: 2, nodes: [[move, 0]] };
  return { name: "review.json", mimeType: "application/json", buffer: Buffer.from(JSON.stringify(file)) };
}
/** Mistak's stored review has a variation of its own, of two moves: Cb1 at move 7, then c4. */
const MISTAK_LINE = (JSON.parse(readFileSync(MISTAK_REVIEW, "utf8")).branches.nodes as [string, number][]).at(-1)![0];

/** A finished review on each site, whose results are in the store. `open` opens it, and answers why the case cannot
 *  run, or "". `line`: the variation's moves from the start, which the engine fails at. */
const REVIEWS: { site: string; engine: string; line: string; ninja?: boolean; open(page: Page, context: BrowserContext): Promise<string> }[] = [
  {
    site: "Hedge School", engine: "The engine", line: "D10-F12",
    async open(page) {
      await openReviewFile(page, withVariation("tests/fixtures/hedgefund-review.json", "D10-F12"),
                           { engine: { on: false, gpu: "off" }, consent: { games: "denied" } });
      return "";
    },
  },
  {
    site: "Cyanotype", engine: "StampDuty", line: "1@-13,-1",
    async open(page, context) {
      const skip = await noReview(page);
      if (skip) return skip;
      await declineGames(context);
      await reviewStoredFile(page, withVariation(STORED, "1@-13,-1"));
      return "";
    },
  },
  {
    site: "Mistak", engine: "Takumi", line: MISTAK_LINE, ninja: true,
    async open(page, context) {
      if (!MISTAK) return NO_MISTAK;
      await declineMistakGames(context);
      await openMistakReview(page);
      return "";
    },
  },
];

for (const { site, engine, line, ninja, open } of REVIEWS) {
  test(`${site}: a review whose variation the engine failed to read gives no annotated record until a new load`, async ({ page, context }) => {
    test.setTimeout(240_000);
    const skip = await open(page, context);
    test.skip(!!skip, skip);
    const move = line.split(" ").at(-1)!, variation = page.locator(`[data-path="${line}"]`);
    const link = page.getByRole("link", { name: "Open in PTN Ninja" });
    await expect(variation.first()).toBeAttached();
    if (ninja) await expect(link).toHaveCount(1);

    await failLineOnce(page, line);
    await page.reload();
    await expect(alert(page)).toHaveText(`${engine} has an error. Load the page again.`, { timeout: 120_000 });
    expect(await trapped(page)).toBe(true);
    await expect(variation).toHaveCount(0);
    await expectNoRecord(page, engine);
    await expect(link).toHaveCount(0);
    const file = JSON.parse((await savedExport(page, /^Review file/)).text) as { branches: { nodes: [string, number][] } };
    expect(file.branches.nodes.map(n => n[0])).toContain(line);

    await page.reload();
    await expect(variation.first()).toBeAttached({ timeout: 120_000 });
    await expect(alert(page)).toHaveCount(0);
    expect(await record(page)).toContain(move);
    if (ninja) await expect(link).toHaveCount(1);
  });
}

test("Hedge School's openings page writes its board as it opens: an engine that fails as the kept lines load takes none away", async ({ page, context }) => {
  await SITES[0].prepare(page, context);
  await page.goto("/about");
  test.skip(!(await page.locator('header a[href="/openings"]').count()), "a build without Openings");
  const kept: KeptBoard = { version: 2, main: [], nodes: [["D10-F12", 0], ["D10-F12 N11-Q10", 0]] };
  await failLineOnce(page, "D10-F12 N11-Q10");
  await keepBoard(page, kept, undefined, OPENINGS_ID);
  await page.goto("/openings");
  await expect(alert(page)).toHaveText("The engine has an error. Load the page again.", { timeout: 60_000 });
  expect(await trapped(page)).toBe(true);
  expect(keysOf((await storedBoard(page, OPENINGS_ID))!)).toEqual(expect.arrayContaining(keysOf(kept)));
  await page.reload();
  await expect.poll(() => paths(page), { timeout: 60_000 }).toEqual(expect.arrayContaining(keysOf(kept)));
  await expect(alert(page)).toHaveCount(0);
});
