// Mistak's Analysis board's starts and its board editor (docs/design/34-tak-site.md, "The board editor"), on its preview
// (MISTAK_BASE_URL):
// - the New menu's standard start of each trained size opens on the board, and the engine searches it on the CPU with
//   the release's network (2 workers);
// - the editor chooses the size, builds each stack piece by piece (flats, walls and capstones of both players), refuses
//   a piece on a wall or a capstone, sets the player to move and writes the TPS. It shows the engine's reasons for a
//   position that no game reaches, with their squares glowing, and Analyze waits. A position that a game reaches opens
//   on the board;
// - the Import takes a TPS alone, moves from a TPS, and a record with its komi, which the board keeps. It refuses a
//   position that no game reaches, with the engine's reasons, a komi beyond the size's trained range, and a position
//   that is not TPS. Of moves that the rules refuse, it names the move and its turn, with the engine's reason, and the
//   board stays.
// Beyond the standard starts, the board's engine is off, so nothing searches: the engine's rules check what comes in.
// The positions and records are made by hand. Each test opens a fresh browser context, so its store starts empty. The
// editor's layout from 360 pixels is in layout.spec.ts, and here at 320 pixels: nothing is cut. Run: npx playwright
// test tests/mistak-editor.spec.ts, with MISTAK_BASE_URL, through scripts/machine run with 2 threads.
import { expect, test, type Page } from "./page-log.ts";
import { MISTAK, NO_MISTAK, atMistak, engineAtReview, keepEngineAt, keepEngineOff } from "./mistak-review.ts";
import { expectBoard, newMenu } from "./keep-board.ts";
import { declineMistakGames } from "./mistak-consent.ts";

// The consent card of a build that stores practice games would cover the board (mistak-consent.ts).
test.beforeEach(({ context }) => declineMistakGames(context));

/** White's two flats on a1 and b1 at move 2: Black has no piece and White one too many, so no game reaches it. The
 *  engine names a1 and b1. */
const UNREACHED = "x5/x5/x5/x5/1,1,x3 1 2";
/** The engine's two reasons for UNREACHED. */
const NO_BLACK = "Black has no piece on the board, but the opening places a flat of each colour and no piece leaves the board";
const WHITE_TOO_MANY = "White has 2 pieces on the board, but at most 1 can be there";
/** A start that a game reaches, on 6x6: each player's flat from the opening, White to move at move 2. */
const REACHED_6 = "x6/x6/x6/x6/x6/2,1,x4 1 2";
/** The empty board of each trained size: the start that the board keeps for it. */
const EMPTY: Record<number, string> = { 5: "x5/x5/x5/x5/x5 1 1", 6: "x6/x6/x6/x6/x6/x6 1 1" };

const squares = (page: Page) => page.locator("main [data-square]");

test.beforeEach(() => test.skip(!MISTAK, NO_MISTAK));

test("the New menu's standard start of each trained size opens on the board, and the engine searches it on the CPU", async ({ page }) => {
  test.setTimeout(360_000);
  await keepEngineAt(page, engineAtReview(true, { workers: 2 }));
  await page.goto(atMistak("/analysis"));
  for (const n of [5, 6]) {
    await newMenu(page, `Standard start, ${n} × ${n} A new analysis from the empty board of ${n} × ${n}.`);
    await expectBoard(page, { start: EMPTY[n], main: [] });
    await expect(squares(page)).toHaveCount(n * n, { timeout: 60_000 });
    // The search of the start: its count of visits grows from none
    const line = page.getByRole("progressbar", { name: "This position's search" }).locator("..");
    await expect(line).toContainText(/[1-9][\d,]* visits/, { timeout: 180_000 });
  }
});

test("the editor builds stacks of each kind on each trained size, shows the reasons of a position that no game reaches, and Analyze opens the board", async ({ page }) => {
  test.setTimeout(240_000);
  await keepEngineOff(page);
  await page.goto(atMistak("/editor"));
  const field = page.getByLabel("Position, in TPS"), status = page.getByRole("status").filter({ hasText: "position" });
  const analyze = page.getByRole("button", { name: "Analyze" });
  const square = (name: string) => page.getByRole("gridcell", { name: new RegExp(`^${name}\\b`) });
  const choose = (group: string, name: string) => page.getByRole("radiogroup", { name: group }).getByRole("radio", { name, exact: true }).click();
  await expect(status).toHaveText("A game can reach this position.", { timeout: 120_000 });
  await expect(field).toHaveValue("x5/x5/x5/x5/x5 1 1");

  // White's flats on a1 and b1 at move 2: the engine's two reasons, the two squares marked, and no Analyze
  await square("a1").click();
  await square("b1").click();
  const moveNumber = page.getByLabel("Move number");
  await moveNumber.fill("2");
  await moveNumber.press("Enter");
  // A number that JavaScript cannot hold exactly goes back to the one before it
  await moveNumber.fill("9007199254740993");
  await moveNumber.press("Enter");
  await expect(moveNumber).toHaveValue("2");
  await moveNumber.blur(); // the page's keys work once no field has the keyboard
  await expect(field).toHaveValue(UNREACHED);
  await expect(status).toContainText("No game reaches this position:", { timeout: 60_000 });
  await expect(status.getByRole("listitem")).toHaveText([NO_BLACK, new RegExp(`^${WHITE_TOO_MANY}`)]);
  // The two squares glow (the reasons' mark: a fill over the square, drawn whole), and no square has the move input's
  // mark of the next squares (an outline and a dot)
  const named = page.getByRole("gridcell", { name: /named by a reason/ });
  await expect(named).toHaveCount(2);
  for (const name of ["a1", "b1"]) await expect(square(name).locator("rect.named")).toBeVisible();
  await expect(page.locator("rect.named")).toHaveCount(2);
  await expect(page.getByRole("gridcell", { name: /marked/ })).toHaveCount(0);
  await expect(page.locator(".target-dot")).toHaveCount(0);
  await expect(analyze).toBeDisabled();

  // The right button takes b1's flat off, and Black's flat goes there: a game reaches it
  await square("b1").click({ button: "right" });
  await page.keyboard.press("x");
  await square("b1").click();
  await expect(field).toHaveValue("x5/x5/x5/x5/1,2,x3 1 2");
  await expect(status).toHaveText("A game can reach this position.", { timeout: 60_000 });

  // A stack built piece by piece, with a wall and a capstone on top: a piece on them is refused, with why
  await choose("Piece", "Wall");
  await square("a1").click();
  await choose("Piece", "Flat");
  await square("a1").click();
  await expect(page.getByText("Only the top piece of a stack can be a wall or a capstone. Remove the wall first.")).toBeVisible();
  await page.keyboard.press("c");
  await choose("Player", "White pieces");
  await square("c1").click();
  await choose("To play", "Black to play");
  await expect(field).toHaveValue("x5/x5/x5/x5/12S,2,1C,x2 2 2");

  // Each trained size: 6x6 clears the board, and a pasted TPS with stacks, walls and capstones sets it up
  await choose("Size", "6 × 6");
  await expect(squares(page)).toHaveCount(36);
  await expect(field).toHaveValue("x6/x6/x6/x6/x6/x6 1 1");
  const built = "x6/x6/x6/x2,1C,x3/x,2S,x4/2,1,12,x3 1 4";
  await field.fill(built);
  await field.press("Enter");
  await expect(square("c1")).toHaveAccessibleName(/c1.*White.*Black|c1.*Black.*White/);
  await field.fill("x4/x4/x4/x4 1 1");
  await field.press("Enter");
  await expect(page.getByRole("alert")).toHaveText(
    "This is not a position that the editor can set up: the engine learned the sizes 5 × 5 and 6 × 6 only, and this board is 4 × 4.");
  await field.fill(REACHED_6);
  await field.press("Enter");
  await expect(status).toHaveText("A game can reach this position.", { timeout: 60_000 });

  // Analyze: the board opens from the position, with no moves
  await analyze.click();
  await expect(page).toHaveURL(atMistak("/analysis"));
  await expectBoard(page, { start: REACHED_6, main: [] });
  await expect(squares(page)).toHaveCount(36);
});

test("the Import takes a TPS, moves from it and a record with its komi, and refuses a start that no game reaches and a komi beyond the range", async ({ page }) => {
  test.setTimeout(240_000);
  await keepEngineOff(page);
  await page.goto(atMistak("/analysis"));
  const dialog = page.getByRole("dialog", { name: "Import a position or moves" });
  const submit = async (position: string, moves: string) => {
    await dialog.getByLabel("Position").fill(position);
    await dialog.getByLabel("Moves").fill(moves);
    await dialog.getByRole("button", { name: "Import" }).click();
  };
  // The board asks before it replaces a board kept here that has moves
  const importing = async (position: string, moves: string, replaces = false) => {
    await newMenu(page, /Import a position or moves/);
    await submit(position, moves);
    if (replaces) await page.getByRole("button", { name: "Replace it" }).click({ timeout: 120_000 });
  };
  // A TPS alone
  await importing(REACHED_6, "");
  await expectBoard(page, { start: REACHED_6, main: [] });
  await expect(page.locator("[data-komi]")).toHaveCount(0); // no komi: no card names one
  // Moves from a TPS
  await importing(REACHED_6, "2. c3 d4");
  await expectBoard(page, { start: REACHED_6, main: ["c3", "d4"] }); // the board had no moves: no question
  // A list of moves alone, of the size of the board on screen (6x6)
  await importing("", "a1 f6 c3", true);
  await expectBoard(page, { start: EMPTY[6], main: ["a1", "f6", "c3"] });
  // A record with its komi, in 5x5's trained range
  await importing("", '[Size "5"]\n[Komi "1.5"]\n\n1. a1 e5\n2. c3 *', true);
  await expectBoard(page, { start: EMPTY[5], main: ["a1", "e5", "c3"], komi: 1.5 });
  // Black's card names the komi, which its flats on top leave out (the row draws each card twice: one unseen)
  await expect(page.locator("[data-komi]")).toHaveCount(2);
  await expect(page.locator("[data-komi]").first()).toHaveText("+1½");
  await expect(page.locator("[data-komi]").first()).toHaveAttribute("title", /^Komi: 1\.5 flats added to Black's flat count/);
  // A start that no game reaches, alone and with moves: the engine's reasons
  await importing(UNREACHED, "");
  await expect(dialog.getByRole("alert")).toHaveText(new RegExp(`^Mistak cannot open this position: no game can reach it\\. ${NO_BLACK}`),
                                                     { timeout: 120_000 });
  await submit(UNREACHED, "2. c3");
  await expect(dialog.getByRole("alert")).toHaveText(new RegExp(`^Mistak cannot open this position: no game can reach it\\. ${NO_BLACK}`),
                                                     { timeout: 120_000 });
  // A komi beyond 5x5's limit of 3 flats
  await submit("", '[Size "5"]\n[Komi "4"]\n\n1. a1 e5');
  await expect(dialog.getByRole("alert")).toContainText("Komi");
  // A position that is not TPS: the line says what a position must look like
  await submit("x5/x5", "");
  await expect(dialog.getByRole("alert")).toHaveText("Mistak cannot open this position: a position must look like x5/x5/x5/x5/x5 1 1.");
  await expectBoard(page, { start: EMPTY[5], main: ["a1", "e5", "c3"], komi: 1.5 });
});

test("the Import of moves that the rules refuse: the dialog names the move and its turn, and the board stays", async ({ page }) => {
  // The player's own analysis, another game, at its 4th move
  const main = ["a1", "e5", "c3", "c2", "b3"], moves = page.locator(".movelist .mv");
  await keepEngineOff(page);
  await page.goto(atMistak(`/analysis#${new URLSearchParams({ record: '[Size "5"]\n\n1. a1 e5 2. c3 c2 3. b3 *', at: "4" })}`));
  await expectBoard(page, { start: EMPTY[5], main });
  await expect(moves.nth(3)).toHaveClass(/\bhere\b/, { timeout: 120_000 });
  const errors: string[] = [];
  page.on("pageerror", e => errors.push(String(e)));
  await newMenu(page, /Import a position or moves/);
  const dialog = page.getByRole("dialog", { name: "Import a position or moves" });
  // The 4th move places a flat on b1, where the 3rd placed one
  const illegal = '[Size "5"]\n\n1. e5 a1 2. b1 b1 *';
  await dialog.getByLabel("Moves").fill(illegal);
  await dialog.getByRole("button", { name: "Import" }).click();
  await expect(dialog.getByRole("alert")).toHaveText("Mistak cannot open these moves: Move 4 (b1), in turn 2, is not legal "
    + "in its position: b1 is not empty. Check the record from there.", { timeout: 120_000 });
  // The dialog stays open with the pasted moves, over the board as it was
  await expect(dialog.getByLabel("Moves")).toHaveValue(illegal);
  await page.keyboard.press("Escape");
  await expect(dialog).toHaveCount(0);
  await expect(moves).toHaveCount(main.length);
  await expect(moves.nth(3)).toHaveClass(/\bhere\b/);
  await expectBoard(page, { start: EMPTY[5], main });
  expect(errors).toEqual([]);
});

// Below the layout test's 360 pixels: at 320 the editor's page does not scroll sideways, and the board, each button,
// each field and the reasons stay in the window. A position that no game reaches gives the panel its longest text.
test("the editor at 320 pixels: nothing is cut", async ({ page }) => {
  await keepEngineOff(page);
  await page.setViewportSize({ width: 320, height: 700 });
  await page.goto(atMistak(`/editor#${new URLSearchParams({ position: "x6/x6/x2,2C,x3/x2,1C,x3/x,2S,x4/2,1,1212121,x3 1 5" })}`));
  await expect(page.getByText("No game reaches this position:")).toBeVisible({ timeout: 120_000 });
  await page.getByText("Keys and clicks").click();
  const cut = await page.evaluate(() => {
    const out: string[] = [];
    if (document.documentElement.scrollWidth > innerWidth) out.push(`the page is ${document.documentElement.scrollWidth} pixels wide`);
    for (const e of document.querySelectorAll<HTMLElement>("main svg[role=grid], main button, main input, main li, main label, main td, main summary")) {
      const r = e.getBoundingClientRect();
      if (r.width && (r.left < -0.5 || r.right > innerWidth + 0.5)) out.push(`${e.tagName} "${e.textContent?.trim().slice(0, 30)}": ${r.left}-${r.right}`);
    }
    return out;
  });
  expect(cut).toEqual([]);
});
