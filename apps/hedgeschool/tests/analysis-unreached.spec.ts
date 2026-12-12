// A set-up start that no game reaches does not open on Hedge School's Analysis board (design 21): the board's notice
// says, after its colon, the words that the three sites share (@abstractclass/engine/protocol.ts, unreached), then each
// of the engine's reasons as a sentence. The Import's dialog shows the problem alone, so its words are a sentence of
// their own. A shared analysis's link, an analysis file and the board kept in this browser (one kept before the check)
// ask the same. An engine that fails in the check gives no answer: the kept board opens, and a link does not. The
// engine of the board is off: the check runs in a rules worker, the board's or one of its own. Run:
// npm run test:layout -- tests/analysis-unreached.spec.ts --project=chromium, with BASE_URL.
import { expect, test, type Page } from "./page-log.ts";
import { CONSENT_KEY, ENGINE_KEY } from "../src/lib/keys.ts";
import { boardOfLine } from "../../../packages/analysis/src/kept.ts";
import { boardLink } from "../src/lib/game/board.ts";
import { keepBefore } from "./keep-before.ts";
import { boardMoves, keepBoard, loadAnalysisFile, savedBoard } from "./keep-board.ts";

/** Blue has two edges, and no edge has been played. */
const UNREACHED = "A1-B2,A10-D10 Q10-T10 b1 0/0 0";
const WHY = "Before the first edge, Blue has only its start edge, A10-D10. Blue has 2 edges, but in 0 edges Blue can " +
  "have placed at most 0, and starts with 1.";
const HERE = "Your own analysis is here instead.";
/** A board of one move from that start, and the player's own board, of one move from the standard start. */
const UNREACHED_BOARD = boardOfLine(["D10-G10"], UNREACHED), OWN = boardOfLine(["D10-F12"]);
/** The notice of a kept board from that start. A new board's words follow where no board brought takes its place. */
const KEPT_GONE = `The Analysis board cannot open your own analysis: no game can reach its start. ${WHY}`;
/** A set-up start that a game reaches: one edge played. */
const REACHED = "A10-D10,D10-E13* Q10-T10 r2 0/0 1";
const address = (parts: Record<string, string>) => `/analysis#${new URLSearchParams(parts)}`;

/** Fails the page's first request to describe `start` with no moves, as a trap of the engine's module fails a request
 *  (@abstractclass/engine/channel.ts, its "error" reply): the engine says nothing about the start, and its worker goes
 *  on. */
async function failFirstDescribe(page: Page, start: string) {
  await page.addInitScript(start => {
    const post = Worker.prototype.postMessage;
    let failed = false;
    Worker.prototype.postMessage = function (this: Worker, ...args: unknown[]) {
      const m = args[0] as { id?: number; request?: { action?: string; position?: string; moves?: unknown[] } };
      if (failed || m?.request?.action !== "describe" || m.request.position !== start || m.request.moves?.length)
        return Reflect.apply(post, this, args);
      failed = true;
      const data = { type: "error", id: m.id, message: "RuntimeError: unreachable" };
      setTimeout(() => this.dispatchEvent(new MessageEvent("message", { data })));
    };
  }, start);
}

test.beforeEach(async ({ page }) => {
  await keepBefore(page, CONSENT_KEY, { games: "denied" });
  await keepBefore(page, ENGINE_KEY, { on: false, gpu: "off" });
});

test("a link's position that no game reaches: the notice goes on after its colon with the shared words", async ({ page }) => {
  await page.goto(address({ position: UNREACHED }));
  await expect(page.getByRole("alert")).toHaveText(
    `The Analysis board cannot import this position: no game can reach it. ${WHY} ${HERE}`, { timeout: 60_000 });
});

test("the editor's position that no game reaches: the same words after the site's own verb", async ({ page }) => {
  await page.goto(address({ position: UNREACHED, via: "editor" }));
  await expect(page.getByRole("alert")).toHaveText(
    `The Analysis board cannot analyze this position: no game can reach it. ${WHY} ${HERE}`, { timeout: 60_000 });
});

test("a link's record from a start that no game reaches: the notice names the record's start", async ({ page }) => {
  await page.goto(address({ record: `[Position "${UNREACHED}"]\n\n1. D10-G10` }));
  await expect(page.getByRole("alert")).toHaveText(
    `The Analysis board cannot import this record: no game can reach its start. ${WHY} ${HERE}`, { timeout: 60_000 });
});

test("the Import shows the problem alone, as a sentence, for a position and for moves from one", async ({ page }) => {
  await page.goto("/analysis");
  await page.getByRole("button", { name: "New", exact: true }).click({ timeout: 60_000 });
  await page.getByRole("menuitem", { name: /^Import/ }).click();
  const dialog = page.getByRole("dialog"), problem = dialog.getByRole("alert");
  await dialog.getByLabel("Position").fill(UNREACHED);
  await dialog.getByRole("button", { name: "Import" }).click();
  await expect(problem).toHaveText(`No game can reach this position. ${WHY}`, { timeout: 60_000 });
  await dialog.getByLabel("Moves").fill("1. D10-G10");
  await dialog.getByRole("button", { name: "Import" }).click();
  await expect(dialog.getByRole("button", { name: "Import" })).toBeEnabled({ timeout: 60_000 }); // checked again
  await expect(problem).toHaveText(`No game can reach this position. ${WHY}`);
});

test("a shared analysis whose start no game reaches does not open: the notice, and the player's own board", async ({ page }) => {
  // Before, the board asked to replace the player's own, then opened it with no notice
  await keepBoard(page, OWN);
  await page.goto(boardLink("", UNREACHED_BOARD, 1));
  await expect(page.getByRole("alert")).toHaveText(
    `The Analysis board cannot load this link: no game can reach its start. ${WHY} ${HERE}`, { timeout: 60_000 });
  await expect(boardMoves(page)).toHaveText([/D10-F12/]);
});

test("an analysis file whose start no game reaches does not open: the notice, and the player's own board", async ({ page }) => {
  await keepBoard(page, OWN);
  await page.goto("/analysis");
  await expect(page.getByRole("button", { name: "Export" })).toBeVisible({ timeout: 60_000 });
  await loadAnalysisFile(page, UNREACHED_BOARD);
  await expect(page.getByRole("alert")).toHaveText(
    `The Analysis board cannot load this file: no game can reach its start. ${WHY} ${HERE}`, { timeout: 60_000 });
  await expect(boardMoves(page)).toHaveText([/D10-F12/]);
});

test("a kept board whose start no game reaches does not open: a new board, and the kept one stays in the store", async ({ page }) => {
  await keepBoard(page, UNREACHED_BOARD);
  await page.goto("/analysis");
  const notice = page.getByRole("alert"), refused = `${KEPT_GONE} A new board is here instead.`;
  await expect(notice).toHaveText(refused, { timeout: 60_000 });
  await expect(page.getByRole("button", { name: "Export" })).toBeVisible();
  await expect(boardMoves(page)).toHaveCount(0);
  // A look changes nothing: the kept board stays in the store until the new board's first change
  await page.reload();
  await expect(notice).toHaveText(refused, { timeout: 60_000 });
});

test("a kept board whose start no game reaches, under a link's board: the link's board, and no question", async ({ page }) => {
  await keepBoard(page, UNREACHED_BOARD);
  await page.goto(boardLink("", OWN, 0));
  await expect(page.getByRole("alert")).toHaveText(KEPT_GONE, { timeout: 60_000 });
  await expect(boardMoves(page)).toHaveText([/D10-F12/]);
});

test("a shared analysis from a set-up start that a game reaches opens, and opens again as the kept board", async ({ page }) => {
  await page.goto(boardLink("", boardOfLine([], REACHED), 0));
  for (const visit of ["link", "kept"]) {
    if (visit === "kept") await page.reload();
    await expect(page.getByRole("button", { name: "Export" })).toBeVisible({ timeout: 60_000 });
    await expect(page.getByRole("alert")).toHaveCount(0);
    expect((await savedBoard(page)).start).toBe(REACHED);
  }
});

test("an engine that fails in the kept board's check says nothing of its start: the kept board opens", async ({ page }) => {
  // Before, the failure read as the engine's answer: a new board opened, and replaced the kept one at its first change
  await failFirstDescribe(page, REACHED);
  await keepBoard(page, boardOfLine([], REACHED));
  await page.goto("/analysis");
  await expect(page.getByRole("button", { name: "Export" })).toBeVisible({ timeout: 60_000 });
  await expect(page.getByRole("alert")).toHaveCount(0);
  expect((await savedBoard(page)).start).toBe(REACHED);
});

test("an engine that fails in a link's check: the link does not open, and the notice gives the failure", async ({ page }) => {
  await failFirstDescribe(page, REACHED);
  await keepBoard(page, OWN);
  await page.goto(boardLink("", boardOfLine([], REACHED), 0));
  await expect(page.getByRole("alert")).toHaveText(
    `The Analysis board cannot load this link: RuntimeError: unreachable. ${HERE}`, { timeout: 60_000 });
  await expect(boardMoves(page)).toHaveText([/D10-F12/]);
});
