// Cyanotype's board editor and the Analysis board's New menu (its design 33, as Hedge School's design 21) on its preview
// (CYANOTYPE_BASE_URL). The editor sets up a position that the engine's rules read and that a game can reach (the
// engine's position check, protocol 0.8.0), and Analyze opens the board from it. A position that no game reaches gets
// the engine's reasons, with their hexes marked, and Analyze waits. A drag with Shift puts cells along it, or removes
// them. The Import takes a position and the moves from it. A link's record opens at its `at`, and at the start without
// one, as on Hedge School. One with a move that the rules refuse leaves the board kept here, with a notice that names
// the move. A link and an analysis file with a set-up start open from it, and a start that the rules refuse or that no
// game reaches leaves the board kept here, with a notice. A board kept here whose start no game
// reaches gives way to a new board, with a notice: after a link's refusal, and in its short form under a link's board
// or New's (Hedge School's design 24, item 15). Each way in refuses a komi, which the board does not take yet
// (design 33, "The komi"). The review's refusal of a game from a set-up start is in cyanotype-games.spec.ts. The
// board's engine is off, so nothing searches: the engine's rules check what comes in. The positions are StampDuty's
// own (the lab's games, apps/cyanotype/src/lib/board/fixtures.json), and each move is one of the engine's legal moves
// there. Each test opens a fresh browser context, so its store starts empty. The tests skip, with a message, when the
// preview has no engine files. Run: npx playwright test tests/cyanotype-editor.spec.ts, with CYANOTYPE_BASE_URL.
import { expect, test, type Page } from "./page-log.ts";
import { readFileSync } from "node:fs";
import { boardLink } from "../../cyanotype/src/lib/game/board.ts";
import { STANDARD_START, writePosition } from "../../cyanotype/src/lib/game/position.ts";
import { parseRecord } from "../../cyanotype/src/lib/game/record.ts";
import type { SitePosition } from "../../cyanotype/src/lib/board/position.ts";
import { hexKey, parseHex, shift, TOUCHING } from "../../cyanotype/src/lib/board/hex.ts";
import { EDITOR_KEY, ENGINE_KEY } from "../../cyanotype/src/lib/site.ts";
import { declineGames } from "./cyanotype-consent.ts";
import { CYANOTYPE, LITE, noReview, testRecord } from "./cyanotype-review.ts";
import { keepBefore } from "./keep-before.ts";
import { expectBoard, keepBoard, newMenu, storedBoard } from "./keep-board.ts";
import { PLAYS, playFromStart } from "./start-moves.ts";

const fixtures = JSON.parse(readFileSync("../cyanotype/src/lib/board/fixtures.json", "utf8")).fixtures as
  { name: string; moves: string[]; position: SitePosition; legal: string[] }[];
const middle = fixtures.find(f => f.name === "A middle game")!; // Red's first move of turn 6, after 9 moves
const MIDDLE = writePosition(middle.position);
const MOVE = middle.legal[0]; // a legal move there, from the engine
/** MIDDLE with a Red cell on an empty hex beside one Blue cell that is not a wall, and beside no other: a placement
 *  would have captured one of the two, so no game reaches it. The hexes are the Blue cell's and the Red cell's. (A Red
 *  cell beside two such Blue cells gets the engine's words for two pairs.) */
const [UNREACHED, BLUE_HEX, RED_HEX] = (() => {
  const cells = middle.position.cells;
  const beside = (hex: string) => TOUCHING.map(d => hexKey(shift([parseHex(hex)], d)[0]));
  const blue = (hex: string) => cells[hex]?.[0] === 0 && cells[hex][1] !== "wall";
  for (const hex of Object.keys(cells).filter(blue)) {
    const free = beside(hex).find(h => !cells[h] && beside(h).filter(blue).length === 1);
    if (free) return [writePosition({ ...middle.position, cells: { ...cells, [free]: [1, "plain"] } }), hex, free];
  }
  throw new Error("no empty hex beside one Blue cell");
})();
const NO_GAME = "No game reaches this position:";
/** The reason of UNREACHED, in the engine's words, as a pattern. */
const TOUCH = "Blue's cell on \\S+ touches Red's cell on \\S+, and neither is a wall: a placement captures each cell "
  + "of the opponent that touches it, except walls\\.";
/** The site's words before it, by what cannot open: a position alone, a link's or a file's start, or the moves' start. */
const WHY = { it: `no game can reach it\\. ${TOUCH}`, its: `no game can reach its start\\. ${TOUCH}`,
              their: `no game can reach their start\\. ${TOUCH}` };

const at = (path: string) => new URL(path, CYANOTYPE).href;
test.beforeEach(async ({ page }) => {
  const skip = await noReview(page);
  test.skip(!!skip, skip);
  // The engine off on the board: it searches nothing.
  await keepBefore(page, ENGINE_KEY, { ...LITE, on: false });
});

test("the editor: a position set up by hand, read by the engine's rules, and Analyze opens the board from it", async ({ page }) => {
  await page.goto(at("/editor"));
  const status = page.getByRole("status").filter({ hasText: "position" });
  await expect(status).toHaveText("A game can reach this position.", { timeout: 120_000 });
  // A position pasted in the field
  const field = page.getByLabel("Position, in the notation");
  await field.fill(MIDDLE);
  await field.press("Enter");
  await expect(page.getByLabel("Moves played")).toHaveValue("9");
  expect(await page.evaluate(k => localStorage.getItem(k), EDITOR_KEY)).toBe(MIDDLE);
  // A Blue wall put on a hex of the board, then a Red one with the right button there: Red's wall replaces Blue's
  await page.getByRole("radio", { name: "Wall" }).click();
  const board = page.locator(".field").first(), box = (await board.boundingBox())!;
  const point = { x: box.width * 0.04, y: box.height * 0.04 }; // in the fit's margin: no cell there
  await board.click({ position: point });
  await expect(field).not.toHaveValue(MIDDLE);
  const blue = await field.inputValue();
  expect(blue.split(" ")[0].split(";").filter(c => c.endsWith("w")).length)
    .toBe(MIDDLE.split(" ")[0].split(";").filter(c => c.endsWith("w")).length + 1);
  await board.click({ position: point, button: "right" });
  await expect(field).not.toHaveValue(blue);
  const red = await field.inputValue();
  expect(red.split(" ")[0]).toBe(MIDDLE.split(" ")[0]); // Blue's cells as before
  await expect(status).toHaveText("A game can reach this position.", { timeout: 60_000 });
  // Red to play from 9 moves: Red's first move of turn 6 stays; Blue to play goes on to move 11
  await page.getByRole("radio", { name: "Blue to play" }).click();
  await expect(page.getByLabel("Moves played")).toHaveValue("11");
  const made = await field.inputValue();
  await page.getByRole("button", { name: "Analyze" }).click();
  await page.waitForURL(url => url.pathname === "/analysis" && !url.hash, { timeout: 60_000 });
  await expectBoard(page, { start: made, main: [] });
  await expect(page.getByRole("alert")).toHaveCount(0);
  // The New menu's board editor starts from the position on screen
  await newMenu(page, /Board editor/);
  await page.waitForURL(url => url.pathname === "/editor", { timeout: 60_000 });
  await expect(page.getByLabel("Position, in the notation")).toHaveValue(made);
});

test("the editor: a drag with Shift puts a cell on each hex that it passes, and one from a filled hex removes them", async ({ page }) => {
  await page.goto(at("/editor"));
  const status = page.getByRole("status").filter({ hasText: "position" });
  await expect(status).toHaveText("A game can reach this position.", { timeout: 120_000 });
  const field = page.getByLabel("Position, in the notation"), start = await field.inputValue(); // the standard start
  const cells = (text: string, player: 0 | 1) => { const f = text.split(" ")[player]; return f === "-" ? [] : f.split(";"); };
  // A row in the fit's margin, with no cell: from 10% to 60% of the field's width
  const box = (await page.locator(".field").first().boundingBox())!;
  const from = { x: box.x + box.width * 0.1, y: box.y + box.height * 0.06 }, to = { x: box.x + box.width * 0.6, y: from.y };
  async function drag(shift: boolean, button: "left" | "right" = "left") {
    if (shift) await page.keyboard.down("Shift");
    await page.mouse.move(from.x, from.y);
    await page.mouse.down({ button });
    await page.mouse.move(to.x, to.y, { steps: 12 });
    await page.mouse.up({ button });
    if (shift) await page.keyboard.up("Shift");
  }
  // Blue's Normal cells along the drag
  await drag(true);
  await expect(field).not.toHaveValue(start);
  const put = await field.inputValue(), added = cells(put, 0).filter(c => !cells(start, 0).includes(c));
  expect(added.length).toBeGreaterThanOrEqual(4);
  expect(added.every(c => /^-?\d+,-?\d+$/.test(c)), added.join(";")).toBe(true); // Normal cells: no letter
  expect(cells(put, 1)).toEqual(cells(start, 1));
  // With no move played, only the standard start is a position of a game
  await expect(status).toContainText(NO_GAME, { timeout: 60_000 });
  // The same drag again: its first hex has Blue's Normal cell, so it removes each one
  await drag(true);
  await expect(field).toHaveValue(start);
  // With the right button, Red's cells. Then a drag without Shift moves the view, and puts no cell.
  await drag(true, "right");
  await expect(field).not.toHaveValue(start);
  const red = await field.inputValue();
  expect(cells(red, 1).length - cells(start, 1).length).toBe(added.length);
  expect(cells(red, 0)).toEqual(cells(start, 0));
  await drag(false);
  await expect(field).toHaveValue(red);
});

test("the editor: a right-button drag opens no menu, also when it ends off the board", async ({ page }) => {
  await page.goto(at("/editor"));
  await expect(page.getByRole("status").filter({ hasText: "position" }))
    .toHaveText("A game can reach this position.", { timeout: 120_000 });
  // Each contextmenu event, and whether the page cancelled it, read once the event has gone to every listener
  await page.evaluate(() => {
    const w = window as unknown as { menus: boolean[] };
    w.menus = [];
    window.addEventListener("contextmenu", e => setTimeout(() => w.menus.push(e.defaultPrevented)));
  });
  const box = (await page.locator(".field").first().boundingBox())!;
  const panel = (await page.getByRole("heading", { name: "Board editor" }).boundingBox())!;
  for (const shift of [true, false]) {
    if (shift) await page.keyboard.down("Shift");
    await page.mouse.move(box.x + box.width * 0.1, box.y + box.height * 0.06);
    await page.mouse.down({ button: "right" });
    await page.mouse.move(panel.x + panel.width / 2, panel.y + panel.height / 2, { steps: 8 });
    await page.mouse.up({ button: "right" });
    if (shift) await page.keyboard.up("Shift");
  }
  const menus = await page.evaluate(() => (window as unknown as { menus: boolean[] }).menus);
  expect(menus.length).toBeGreaterThan(0);
  expect(menus.every(cancelled => cancelled), JSON.stringify(menus)).toBe(true);
});

test("the editor says what the engine's rules refuse, and Analyze waits", async ({ page }) => {
  await page.goto(at("/editor"));
  const status = page.getByRole("status").filter({ hasText: "position" });
  await expect(status).toHaveText("A game can reach this position.", { timeout: 120_000 }); // ready
  const field = page.getByLabel("Position, in the notation");
  const fields = MIDDLE.split(" ");
  fields[2] = fields[2].replace(/;[^;|]+$/, ""); // Blue's blueprint 3 without its last cell: 20 cells
  await field.fill(fields.join(" "));
  await field.press("Enter");
  await expect(status)
    .toHaveText("The engine cannot read this position: Blue's blueprints hold 20 cells, not 21.", { timeout: 120_000 });
  await expect(page.getByRole("button", { name: "Analyze" })).toBeDisabled();
});

test("the editor says when no game reaches the position, with the engine's reasons and their hexes marked", async ({ page }) => {
  await page.goto(at("/editor"));
  const field = page.getByLabel("Position, in the notation");
  const status = page.getByRole("status").filter({ hasText: "position" });
  await expect(status).toHaveText("A game can reach this position.", { timeout: 120_000 });
  await expect(page.locator("path.target")).toHaveCount(0);
  await field.fill(UNREACHED);
  await field.press("Enter");
  await expect(status).toContainText(NO_GAME, { timeout: 60_000 });
  await expect(status.getByRole("listitem")).toHaveText([
    `Blue's cell on ${BLUE_HEX} touches Red's cell on ${RED_HEX}, and neither is a wall: a placement captures each cell `
    + "of the opponent that touches it, except walls."]);
  await expect(status).toContainText("The hexes each reason names glow on the board.");
  await expect(page.locator("path.target")).toHaveCount(2);
  await expect(page.getByRole("button", { name: "Analyze" })).toBeDisabled();
  // The middle game's position again: a game reaches it, and no hex glows
  await field.fill(MIDDLE);
  await field.press("Enter");
  await expect(status).toHaveText("A game can reach this position.", { timeout: 60_000 });
  await expect(page.locator("path.target")).toHaveCount(0);
  await expect(page.getByRole("button", { name: "Analyze" })).toBeEnabled();
});

test("the Analysis board does not open a position that no game reaches: from the editor, a link, a file or the Import", async ({ page }) => {
  // The editor's address, as its Analyze opens the board
  await page.goto(at(`/analysis#${new URLSearchParams({ position: UNREACHED, via: "editor" })}`));
  await expect(page.getByRole("alert"))
    .toHaveText(new RegExp(`^The Analysis board cannot open this position: ${WHY.it} Your own analysis is here instead\\.$`),
                { timeout: 120_000 });
  expect((await storedBoard(page))?.start).toBeUndefined();
  // A link with a move from that start
  await page.goto("about:blank"); // else the link changes only the address's hash, and the board does not read it
  await page.goto(boardLink(CYANOTYPE!, { version: 2, main: [MOVE], nodes: [[MOVE, -1]], start: UNREACHED }, 1));
  await expect(page.getByRole("alert"))
    .toHaveText(new RegExp(`^The Analysis board cannot load this link: ${WHY.its} Your own analysis is here instead\\.$`),
                { timeout: 120_000 });
  // An analysis file with that start
  const file = { format: "cyanotype-analysis", version: 1, exported: "2026-11-09T00:00:00.000Z", site: "test",
                 board: { version: 2, main: [], nodes: [], start: UNREACHED }, analyses: [] };
  await page.getByRole("button", { name: "New", exact: true }).click({ timeout: 120_000 });
  const chooser = page.waitForEvent("filechooser");
  await page.getByRole("menuitem", { name: /Load an analysis file/ }).click();
  await (await chooser).setFiles({ name: "analysis.json", mimeType: "application/json", buffer: Buffer.from(JSON.stringify(file)) });
  await expect(page.getByRole("alert"))
    .toHaveText(new RegExp(`^The Analysis board cannot load this file: ${WHY.its} Your own analysis is here instead\\.$`),
                { timeout: 120_000 });
  expect((await storedBoard(page))?.start).toBeUndefined();
  // The Import: the position alone, then with a move from it
  await newMenu(page, /Import a position or moves/);
  const dialog = page.getByRole("dialog", { name: "Import a position or moves" });
  await dialog.getByLabel("Position").fill(UNREACHED);
  await dialog.getByRole("button", { name: "Import" }).click();
  await expect(dialog.getByRole("alert")).toHaveText(new RegExp(`^Cyanotype cannot open this position: ${WHY.it}$`),
                                                     { timeout: 120_000 });
  await dialog.getByLabel("Moves").fill(MOVE);
  await dialog.getByRole("button", { name: "Import" }).click();
  await expect(dialog.getByRole("alert")).toHaveText(new RegExp(`^Cyanotype cannot open these moves: ${WHY.their}$`),
                                                     { timeout: 120_000 });
});

/** Keeps a board whose start no game reaches, with one move from it, as this browser's Analysis board: one kept before
 *  the position check. */
const keepUnreached = (page: Page) =>
  keepBoard(page, { version: 2, main: [MOVE], nodes: [[MOVE, 0]], start: UNREACHED }, CYANOTYPE);
/** That kept board's notice under a board brought in its place: the short notice, which names no new board. The names
 *  are komi-limit.spec.ts's. */
const KEPT_GONE = `The Analysis board cannot open your own analysis: ${WHY.its}`;
/** That kept board's notice when no board takes its place: a new board is on screen. */
const KEPT_REFUSED = `${KEPT_GONE} A new board is here instead\\.`;

test("the Analysis board does not open a kept board whose start no game reaches: a new board, with a notice", async ({ page }) => {
  // A defence, as for a kept board beyond the komi's limit
  await keepUnreached(page);
  await page.goto(at("/analysis"));
  await expect(page.getByRole("alert")).toHaveText(new RegExp(`^${KEPT_REFUSED}$`), { timeout: 120_000 });
  await expect(page.getByRole("button", { name: "New", exact: true })).toBeVisible({ timeout: 120_000 }); // ready
  await expect(page.locator(".movelist button[data-path]")).toHaveCount(0);
});

test("a kept board whose start no game reaches, and a link that does not read: both notices, the kept board's first", async ({ page }) => {
  // Hedge School's order (its tests/komi-limit.spec.ts)
  await keepUnreached(page);
  await page.goto(boardLink(CYANOTYPE!, { version: 2, main: [], nodes: [], komi: 90_981 }, 0)); // beyond the cap
  await expect(page.getByRole("alert")).toHaveText(new RegExp(`^${KEPT_REFUSED} The Analysis board cannot load this link: `
    + 'the Komi tag "90981" must be from -90,980 to 90,980 points\\.$'), { timeout: 120_000 });
  await expect(page.getByRole("button", { name: "New", exact: true })).toBeVisible({ timeout: 120_000 }); // ready
  await expect(page.locator(".movelist button[data-path]")).toHaveCount(0);
});

test("a kept board whose start no game reaches, under a link's board: the link's board, and the short notice", async ({ page }) => {
  await keepUnreached(page);
  await page.goto(boardLink(CYANOTYPE!, { version: 2, main: [MOVE], nodes: [[MOVE, -1]], start: MIDDLE }, 1));
  await expectBoard(page, { start: MIDDLE, main: [MOVE] }); // no question: the kept board's moves cannot open
  await expect(page.getByRole("alert")).toHaveText(new RegExp(`^${KEPT_GONE}$`), { timeout: 120_000 });
});

test("a kept board whose start no game reaches, then New's standard start: a new board, and the short notice", async ({ page }) => {
  await keepUnreached(page);
  await page.goto(at("/analysis"));
  await expect(page.getByRole("alert")).toHaveText(new RegExp(`^${KEPT_REFUSED}$`), { timeout: 120_000 });
  await newMenu(page, /Standard start/);
  await expectBoard(page, { main: [] }); // New's board replaces the kept one in the store at once
  await expect(page.getByRole("alert")).toHaveText(new RegExp(`^${KEPT_GONE}$`), { timeout: 120_000 });
  await expect(page.locator(".movelist button[data-path]")).toHaveCount(0);
});

test("the Import: a position and the moves from it, then a position alone", async ({ page }) => {
  await page.goto(at("/analysis"));
  await newMenu(page, /Import a position or moves/);
  const dialog = page.getByRole("dialog", { name: "Import a position or moves" });
  await dialog.getByLabel("Position").fill(MIDDLE);
  await dialog.getByLabel("Moves").fill("1. 2@99,99");
  await dialog.getByRole("button", { name: "Import" }).click();
  await expect(dialog.getByRole("alert")).toHaveText(/turn 1\. where the notation gives turn 6\./, { timeout: 120_000 });
  await dialog.getByLabel("Moves").fill(MOVE);
  await dialog.getByRole("button", { name: "Import" }).click();
  await expectBoard(page, { start: MIDDLE, main: [MOVE] });
  await expect(page.getByRole("alert")).toHaveCount(0);
  // A position alone replaces the board, after the board asks
  await newMenu(page, /Import a position or moves/);
  await dialog.getByLabel("Position").fill(writePosition(fixtures.find(f => f.name === "A capture")!.position));
  await dialog.getByRole("button", { name: "Import" }).click();
  await page.getByRole("button", { name: "Replace it" }).click({ timeout: 120_000 });
  await expectBoard(page, { start: writePosition(fixtures.find(f => f.name === "A capture")!.position), main: [] });
});

test("a link's record with no `at` opens at the start, and one with `at` at its place, as on Hedge School", async ({ page }) => {
  // A partner's or a hand-made link: Hedge School's design 21, item 5. The move on screen is the list's `.here`.
  const record = middle.moves.join(" "), moves = page.locator(".movelist .mv");
  await page.goto(at(`/analysis#${new URLSearchParams({ record })}`));
  await expectBoard(page, { main: middle.moves });
  await expect(moves).toHaveCount(middle.moves.length); // the list is drawn, with the board's place
  await expect(page.locator(".movelist .mv.here")).toHaveCount(0);
  await page.goto("about:blank"); // else the link changes only the address's hash, and the board does not read it
  await page.goto(at(`/analysis#${new URLSearchParams({ record, at: "4" })}`));
  await page.getByRole("button", { name: "Replace it" }).click({ timeout: 120_000 });
  await expect(moves.nth(3)).toHaveClass(/\bhere\b/, { timeout: 120_000 }); // after the 4th move
});

test("a link's record with a move that the rules refuse leaves the board kept here, with a notice that names the move", async ({ page, context }) => {
  await declineGames(context); // the consent banner would cover the board, which takes clicks below
  // The test game's first five turns, with turn 3's first move again as its second: the cell that it moves has left its
  // place by then. The moves after it are the game's own, so the notice names the first refused move, not the last.
  const refused = "1:0,2>2:2,2", record = testRecord(5).replace(`${refused} 2@1,-5 `, `${refused} ${refused} `);
  expect(parseRecord(record).moves.indexOf(refused, 4), "move 5 is the refused one").toBe(4);
  // The player's own analysis, another game, at its 4th move
  const own = middle.moves.join(" "), moves = page.locator(".movelist .mv"), alert = page.getByRole("alert");
  await page.goto(at(`/analysis#${new URLSearchParams({ record: own, at: "4" })}`));
  await expect(moves.nth(3)).toHaveClass(/\bhere\b/, { timeout: 120_000 });
  await expectBoard(page, { main: middle.moves });
  await expect(alert).toHaveCount(0);
  const errors: string[] = [];
  page.on("pageerror", e => errors.push(String(e)));
  await page.goto("about:blank"); // else the link changes only the address's hash, and the board does not read it
  await page.goto(at(`/analysis#${new URLSearchParams({ record, at: "7" })}`));
  await expect(alert).toHaveText("The Analysis board cannot open this record: Move 5 (1:0,2>2:2,2), in turn 3, is not "
    + "legal in its position. Check the record from there. Your own analysis is here instead.", { timeout: 120_000 });
  // The kept board is on screen at its kept place, with no question, and the record has left the address
  await expect(moves).toHaveCount(middle.moves.length, { timeout: 120_000 });
  await expect(moves.nth(3)).toHaveClass(/\bhere\b/);
  await expect(page.getByRole("dialog", { name: "Replace your analysis?" })).toHaveCount(0);
  expect(new URL(page.url()).hash).toBe("");
  await expectBoard(page, { main: middle.moves });
  // The player goes on from there: a step, then a move of their own, which this browser keeps
  await page.keyboard.press("ArrowRight");
  await expect(moves.nth(4)).toHaveClass(/\bhere\b/);
  const played = await playFromStart(page, PLAYS.cyanotype[0]);
  await expect.poll(async () => (await storedBoard(page))!.nodes.map(n => n[0])).toContain(played);
  expect((await storedBoard(page))!.main).toEqual(middle.moves);
  expect(errors).toEqual([]);
});

test("a link with a set-up start opens from it", async ({ page }) => {
  await page.goto(boardLink(CYANOTYPE!, { version: 2, main: [MOVE], nodes: [[MOVE, -1]], start: MIDDLE }, 1));
  await expectBoard(page, { start: MIDDLE, main: [MOVE] });
  await expect(page.getByRole("alert")).toHaveCount(0);
});

test("a set-up start with one star and one point: the player's card says \"1 point\" and \"1 star\"", async ({ page }) => {
  // The standard start, where Blue has 1 of its 6 stars and a score of 1, in turn 7
  const [blue, red, blueHand, redHand] = STANDARD_START.split(" ");
  const cells = blue.split(";"), star = cells.find(c => c.endsWith("s"));
  const start = [cells.filter(c => !c.endsWith("s") || c === star).join(";"), red, blueHand, redHand, "b2", "1/0", 11].join(" ");
  await page.goto(boardLink(CYANOTYPE!, { version: 2, main: [], nodes: [], start }, 0));
  const cards = page.locator("[data-player-card]").filter({ visible: true });
  await expect(cards.first()).toContainText(/\D1\s*point\s*·\s*1\s*star\s*$/, { timeout: 120_000 });
  await expect(cards.last()).toContainText(/\D0\s*points\s*·\s*6\s*stars\s*$/);
});

test("a link whose start the engine's rules refuse leaves the board kept here, with a notice", async ({ page }) => {
  const fields = MIDDLE.split(" ");
  fields[2] = fields[2].replace(/;[^;|]+$/, "");
  await page.goto(boardLink(CYANOTYPE!, { version: 2, main: [], nodes: [], start: fields.join(" ") }, 0));
  await expect(page.getByRole("alert")).toHaveText(/^The Analysis board cannot load this link: .*20 cells, not 21\. Your own analysis is here instead\.$/,
                                                   { timeout: 120_000 });
  expect((await storedBoard(page))?.start).toBeUndefined();
});

test("an analysis file with a set-up start loads from it", async ({ page }) => {
  await page.goto(at("/analysis"));
  const file = { format: "cyanotype-analysis", version: 1, exported: "2026-11-07T00:00:00.000Z", site: "test",
                 board: { version: 2, main: [MOVE], nodes: [[MOVE, -1]], start: MIDDLE }, analyses: [] };
  await page.getByRole("button", { name: "New", exact: true }).click({ timeout: 120_000 });
  const chooser = page.waitForEvent("filechooser");
  await page.getByRole("menuitem", { name: /Load an analysis file/ }).click();
  await (await chooser).setFiles({ name: "analysis.json", mimeType: "application/json", buffer: Buffer.from(JSON.stringify(file)) });
  await expectBoard(page, { start: MIDDLE, main: [MOVE] });
  await expect(page.getByRole("alert")).toHaveCount(0);
});

test("the Import, a link and an analysis file with a komi: the board opens at it and keeps it (Hedge School's design 24)", async ({ page }) => {
  // The Import: a record from a set-up start, with a Komi tag. The board opens it at its komi.
  await page.goto(at("/analysis"));
  await newMenu(page, /Import a position or moves/);
  const dialog = page.getByRole("dialog", { name: "Import a position or moves" });
  await dialog.getByLabel("Position").fill(MIDDLE);
  await dialog.getByLabel("Moves").fill(`[Komi "300"]\n\n${MOVE} *`);
  await dialog.getByRole("button", { name: "Import" }).click();
  await expectBoard(page, { start: MIDDLE, main: [MOVE], komi: 300 });
  await expect(page.getByRole("alert")).toHaveCount(0);
  // A link and an analysis file from a set-up start, at another komi
  const board = { version: 2 as const, main: [MOVE], nodes: [[MOVE, -1]] as [string, number][], start: MIDDLE, komi: -200 };
  await page.goto("about:blank"); // else the link changes only the address's hash, and the board does not read it
  await page.goto(boardLink(CYANOTYPE!, board, 1));
  await page.getByRole("button", { name: "Replace it" }).click({ timeout: 120_000 }); // the Import's board has a move
  await expectBoard(page, { start: MIDDLE, main: [MOVE], komi: -200 });
  await expect(page.getByRole("alert")).toHaveCount(0);
  const file = { format: "cyanotype-analysis", version: 1, exported: "2026-11-07T00:00:00.000Z", site: "test",
                 board: { ...board, komi: 500 }, analyses: [] };
  await page.getByRole("button", { name: "New", exact: true }).click({ timeout: 120_000 });
  const chooser = page.waitForEvent("filechooser");
  await page.getByRole("menuitem", { name: /Load an analysis file/ }).click();
  await (await chooser).setFiles({ name: "analysis.json", mimeType: "application/json", buffer: Buffer.from(JSON.stringify(file)) });
  await page.getByRole("button", { name: "Replace it" }).click({ timeout: 120_000 });
  await expectBoard(page, { start: MIDDLE, main: [MOVE], komi: 500 });
  await expect(page.getByRole("alert")).toHaveCount(0);
  // A file beyond the komi that a record can give does not load
  const beyond = { ...file, board: { ...board, komi: 90_981 } };
  await page.getByRole("button", { name: "New", exact: true }).click({ timeout: 120_000 });
  const again = page.waitForEvent("filechooser");
  await page.getByRole("menuitem", { name: /Load an analysis file/ }).click();
  await (await again).setFiles({ name: "analysis.json", mimeType: "application/json", buffer: Buffer.from(JSON.stringify(beyond)) });
  await expect(page.getByRole("alert")).toHaveText(
    'The Analysis board cannot load this file: the analysis file\'s komi "90981" must be from -90,980 to 90,980 points.');
  expect((await storedBoard(page))?.komi).toBe(500);
  // The editor's field takes a position, which has no komi: a record there is no position
  await page.goto(at("/editor"));
  await expect(page.getByRole("status").filter({ hasText: "position" }))
    .toHaveText("A game can reach this position.", { timeout: 120_000 }); // ready
  const field = page.getByLabel("Position, in the notation");
  await field.fill(`[Komi "300"] ${MIDDLE}`);
  await field.press("Enter");
  await expect(page.getByRole("alert")).toHaveText(/^a position has seven fields/);
});
