// Cyanotype's image of a line (Hedge School's design 07, item 17; Cyanotype's design 33), on its preview
// (CYANOTYPE_BASE_URL): the checks of Hedge School's line-image-theme.spec.ts (line-image.ts), in a review of the test
// game (StampDuty against itself, from its stored results) and on the Analysis board. The move menu's "Copy static",
// "Save static" and "Save animated" each give an image in the theme that the page shows, light then dark, also after a
// refused copy and a change of theme while the site makes the animated image. The saved files have Cyanotype's names.
// The board's colour shows in the field, under the hand above it. An image of the position after a turn's second move
// marks both moves of the turn, as the page does, and so does the start's frame of the animated image of a line from
// there: a turn's placements on the field, and a turn's edits in the hands. The engine's line has each edit's number and
// old place on its own cell's hexes, at each length, on the page and in its image. Where the line places twice on one
// anchor hex, both numbers stand on it and nothing hides either. The engine is off. Without the engine's
// files the tests skip, with a message. With LINE_IMAGE_DIR set, the spec also saves each image there, for a look. Run:
// npx playwright test tests/cyanotype-line-image.spec.ts --project=chromium, with CYANOTYPE_BASE_URL.
import { copyFileSync } from "node:fs";
import { join } from "node:path";
import { hexAt, hexKey } from "../../cyanotype/src/lib/board/hex.ts";
import { declineGames } from "./cyanotype-consent.ts";
import { analysisAt } from "./cyanotype-notes.ts";
import { noReview, pasteRecord, readStored, reviewTestGame, storeReview, testRecord } from "./cyanotype-review.ts";
import { downloaded, expectThemedImages, generateImage, type ImageChecks } from "./line-image.ts";
import { toMove } from "./move-header.ts";
import { expect, test, type Locator, type Page } from "./page-log.ts";

/** Where the board's colour shows in Cyanotype's image: the field's top left corner, under Blue's hand. The board is
 *  square, at the image's width, with a hand above the field and one below it (apps/cyanotype/src/lib/board/image.ts). */
const BOARD_AT: ImageChecks["boardAt"] = [0.01, 0.26];

test.beforeEach(async ({ page, context }) => {
  const skip = await noReview(page);
  test.skip(!!skip, skip);
  await declineGames(context);
  await context.grantPermissions(["clipboard-read", "clipboard-write"]);
  await page.setViewportSize({ width: 1376, height: 952 });
});

test("a review's images follow the theme that the page shows", async ({ page }) => {
  await reviewTestGame(page);
  await page.keyboard.press("Home");
  // The line of the game's first 10 moves
  await expectThemedImages(page, "cyanotype-review", 9, { boardAt: BOARD_AT, name: "cyanotype-start-line-10.png" });
});

/** Keeps the drawing of each board that the site draws for an image from now on. The site draws each board as an SVG
 *  image and decodes it (@abstractclass/review/boardImage.ts): one board for a static image, one for each frame of an
 *  animated one. `imageBoards` gives the drawings, in order, and starts a new list. */
const keepImageBoards = (page: Page) => page.evaluate(() => {
  const w = window as unknown as { boards: Promise<string>[] };
  w.boards = [];
  const decode = HTMLImageElement.prototype.decode;
  HTMLImageElement.prototype.decode = function () {
    w.boards.push(fetch(this.src).then(r => r.text()));
    return decode.call(this);
  };
});
const imageBoards = (page: Page) => page.evaluate(() => {
  const w = window as unknown as { boards: Promise<string>[] };
  const boards = Promise.all(w.boards);
  w.boards = [];
  return boards;
});

/** The turn's outlines on the field of an image's board: Board.svelte's last-move outlines, each clipped to its
 *  `…-last-N`. */
const outlinesIn = (board: string) => board.match(/clip-path="url\(#[^"]*-last-\d+\)"/g)?.length ?? 0;

/** The properties that tell one mark of an edit in a hand from the hand's other parts. */
const MARK_STYLE = ["fill", "stroke", "stroke-width", "stroke-dasharray"];
/** The number of elements of an image's board drawn in the style `mark` (MARK_STYLE's values). The drawing has no
 *  classes: each element has its computed style in its style attribute. */
const styledIn = (board: string, mark: string[]) => [...board.matchAll(/ style="([^"]*)"/g)].filter(([, style]) => {
  const of = new Map(style.split(";").map(s => [s.slice(0, s.indexOf(":")), s.slice(s.indexOf(":") + 1).trim()]));
  return MARK_STYLE.every((property, i) => of.get(property) === mark[i]);
}).length;

/** Goes to the position after the move `move`, and moves the pointer off the move list: a move under the pointer
 *  shows its preview on the board. */
async function goTo(page: Page, move: number) {
  await page.locator(".mv").nth(move).click();
  await page.mouse.move(0, 0);
}

/** Chooses `item` in the Generate image submenu of the move `move`, and gives the saved file. */
const saveImage = (page: Page, move: number, item: string) => downloaded(page, () => generateImage(page, move, item));

/** A mark that each move of a turn has: its name, its elements on the page, and its count in an image's board. */
type Mark = { name: string; onPage: Locator; countIn: (board: string) => number };

/** Checks that the page and its images mark each move so far of the turn that the move `at` belongs to, `made` of its
 *  two moves: the page at the move, then the boards of its images, with each of `marks` once for each move. */
async function expectTurnMarked(page: Page, at: number, made: number, marks: Mark[]) {
  const turn = `move ${made} of 2`;
  // The page at the move, then the static image of it: the position after the move, with no line
  await goTo(page, at);
  for (const { name, onPage } of marks) await expect(onPage, `the page after ${turn}: ${name}`).toHaveCount(made);
  await saveImage(page, at, "Save static");
  const still = await imageBoards(page);
  for (const { name, countIn } of marks)
    expect.soft(still.map(countIn), `the static image after ${turn}: ${name}`).toEqual([made]);
  // The animated image of the line of two moves from there: the whole line, the start, then each move of the line.
  // The turn's moves before the line are marked while no move of the line is drawn.
  await saveImage(page, at + 2, "Save animated");
  const frames = await imageBoards(page);
  for (const { name, countIn } of marks)
    expect.soft(frames.map(countIn), `the animated image of the line after ${turn}: ${name}`).toEqual([0, made, 0, 0]);
}

test("an image marks the moves of the turn where its line starts, as the page does", async ({ page }) => {
  await reviewTestGame(page);
  const outlines = { name: "outlines", onPage: page.locator(".board-wrap .last-move-outline"), countIn: outlinesIn };
  await keepImageBoards(page);
  // The first turn has one move, each other turn two. Turn 4 places two cards: the move list's sixth move (index 5) is
  // its first, and its seventh (index 6) its second. Each placement of the turn so far has its outline on the field:
  // after move `made` of 2, `made` outlines.
  for (const [at, made] of [[6, 2], [5, 1]]) await expectTurnMarked(page, at, made, [outlines]);
  // For a look, in each theme: the board on the page after the second move of turn 4, and its static image
  const look = process.env.LINE_IMAGE_DIR;
  if (look) for (const theme of ["light", "dark"] as const) {
    await page.emulateMedia({ colorScheme: theme });
    await expect(page.locator("html")).toHaveAttribute("data-theme", theme);
    await goTo(page, 6);
    // The board shows the move list's preview of the move under the pointer until a moment after the pointer leaves
    // (ReviewView's PREVIEW_END_MS): the shot waits for the position after the move, with both of the turn's outlines.
    await expect(outlines.onPage, `the page after move 2 of 2, ${theme}`).toHaveCount(2);
    await page.locator(".board-wrap").screenshot({ path: join(look, `cyanotype-turn-marks-${theme}-page.png`) });
    copyFileSync((await saveImage(page, 6, "Save static")).path, join(look, `cyanotype-turn-marks-${theme}-image.png`));
  }
});

test("an image marks the turn's edits in the hands, the earlier one too, as the page does", async ({ page }) => {
  await reviewTestGame(page);
  await keepImageBoards(page);
  // Turn 2 edits a hand twice: the move list's second move (index 1) and its third (index 2). Each edit of the turn so
  // far has a ring at its cell's new place, and a dashed ring at its old place (Hand.svelte). The page gives each
  // ring's style.
  await goTo(page, 2);
  const rings: Mark[] = [];
  for (const place of ["new-place", "old-place"]) {
    const onPage = page.locator(`.board-wrap .hand .${place}`);
    const style = await onPage.first().evaluate((el, properties) =>
      properties.map(p => getComputedStyle(el).getPropertyValue(p)), MARK_STYLE);
    rings.push({ name: `${place} rings`, onPage, countIn: board => styledIn(board, style) });
  }
  for (const [at, made] of [[2, 2], [1, 1]]) await expectTurnMarked(page, at, made, rings);
});

/** The line's edits in the hands of the board on the page, or of an image's board (`drawing`): each number, with its
 *  cell's old place and its hex as the notation names them, read from the drawing. A number's disc is at the upper right
 *  of its cell, and its arrow starts at the old place (Hand.svelte). A blueprint's cell first in reading order is 0,0.
 *  A number on a hex with no cell ends with "no cell". The drawing of an image has no classes, so this reads both by
 *  their elements. */
const numbersIn = (page: Page, drawing?: string) => page.evaluate(drawing => {
  const host = document.createElement("div");
  if (drawing) {
    host.innerHTML = drawing;
    host.style.cssText = "position: fixed; left: 0; top: 0";
    document.body.append(host);
  }
  const root = drawing ? host : document.querySelector(".board-wrap")!, marks: string[] = [];
  for (const hand of root.querySelectorAll<SVGSVGElement>("svg")) {
    const panels = [...hand.querySelectorAll<SVGSVGElement>(':scope > svg[overflow="hidden"]')].map((panel, i) => {
      const cells = [...panel.querySelectorAll<SVGGElement>(":scope > g > g")].map(g => g.getScreenCTM()!);
      const unit = panel.querySelector<SVGGElement>(":scope > g")!.getScreenCTM()!.a;
      const first = cells.reduce((a, b) => (b.f < a.f - unit / 2 || (Math.abs(b.f - a.f) < unit / 2 && b.e < a.e) ? b : a));
      return { n: i + 1, box: panel.getBoundingClientRect(), cells, unit, first };
    });
    // The hex at a point of the hand's drawing, less `off` units to the right and up
    const hexAt = (x: number, y: number, off: number) => {
      const at = new DOMPoint(x, y).matrixTransform(hand.getScreenCTM()!), p = panels.find(p =>
        at.x > p.box.left && at.x < p.box.right && at.y > p.box.top && at.y < p.box.bottom);
      if (!p) return { name: "no blueprint", cell: false };
      const dx = at.x - off * p.unit - p.first.e, dy = at.y + off * p.unit - p.first.f;
      const r = Math.round(dy / p.unit / 1.5), q = Math.round(dx / p.unit / Math.sqrt(3) - r / 2);
      return { name: `${p.n}:${q},${r}`,
               cell: p.cells.some(c => Math.hypot(c.e - p.first.e - dx, c.f - p.first.f - dy) < p.unit / 4) };
    };
    const n = (e: Element, name: string) => Number(e.getAttribute(name));
    if (panels.length) for (const disc of hand.querySelectorAll(":scope > circle")) {
      const number = disc.nextElementSibling, arrow = disc.previousElementSibling?.previousElementSibling;
      if (number?.localName !== "text" || arrow?.localName !== "line") continue;
      const to = hexAt(n(disc, "cx"), n(disc, "cy"), 0.62), from = hexAt(n(arrow, "x1"), n(arrow, "y1"), 0);
      marks.push(`${number.textContent} ${from.name}>${to.name}${to.cell ? "" : " no cell"}`);
    }
  }
  host.remove();
  return marks.sort();
}, drawing);

/** The board of the static image that the menu of the line's move `move` saves. */
async function lineImageBoard(page: Page, move: Locator): Promise<string> {
  await move.click({ button: "right" });
  await Promise.all([page.waitForEvent("download"), page.getByRole("menuitem", { name: "Save static" }).click()]);
  return (await imageBoards(page))[0];
}

/** Two first choices of stored reviews in which a player edits twice. At each length of the line, the edits as the
 *  hands after its last move name them, counted by hand from the moves. */
const LINES = [
  { name: "a later edit moves the earlier one's cell to another hex", after: 6,
    open: (page: Page) => reviewTestGame(page),
    // 1:1,0>2:2,-1 1:1,0>2:-2,4 2@5,-8 1:-1,2>2:-2,0 2@8,-10: moves 1 and 4 are Red's, and each puts its cell first in
    // blueprint 2
    at: [["1 1:1,0>2:0,0"], ["1 1:1,0>2:0,0", "2 1:1,0>2:-2,4"], ["1 1:1,0>2:0,0", "2 1:1,0>2:-2,4"],
         ["1 1:1,0>2:2,0", "2 1:1,0>2:-2,4", "4 1:-1,2>2:0,0"], ["1 1:1,0>2:2,0", "2 1:1,0>2:-2,4", "4 1:-1,2>2:0,0"]] },
  { name: "a later edit moves the earlier one's old place to another hex", after: 3,
    open: async (page: Page) => {
      await storeReview(page, {}, { results: readStored("tests/fixtures/cyanotype-twin-turn-review.json").analyses });
      await pasteRecord(page, testRecord(Infinity, "stampduty-twin-turn.txt"));
      await expect(page.getByText(/^Review done/)).toBeVisible({ timeout: 120_000 });
    },
    // 1:1,0>2:-1,3 1:0,0>2:3,1 1:0,2>2:-2,4: moves 1 and 2 are Blue's, and move 2 takes blueprint 1's first cell
    at: [["1 1:1,0>2:-1,3"], ["1 1:2,-1>2:-1,3", "2 1:1,-1>2:3,1"], ["1 1:2,-1>2:-1,3", "2 1:1,-1>2:3,1", "3 1:0,2>2:-2,4"]] },
];
for (const { name, after, open, at } of LINES) test(`the engine's line marks its edits on their cells: ${name}`, async ({ page }) => {
  test.setTimeout(180_000);
  await open(page);
  await toMove(page, after);
  await keepImageBoards(page);
  const moves = page.getByRole("group", { name: "The engine's line" }).locator("[data-line-edge]");
  await expect(moves, "the moves of the line").toHaveCount(at.length);
  for (const [k, marks] of at.entries()) {
    await moves.nth(k).hover();
    await expect.poll(() => numbersIn(page), `the page, up to move ${k + 1} of the line`).toEqual(marks);
  }
  for (const [k, marks] of at.entries()) {
    const board = await lineImageBoard(page, moves.nth(k));
    expect(await numbersIn(page, board), `the image, up to move ${k + 1} of the line`).toEqual(marks);
  }
});

/** The line's numbers on the field of the board on the page, or of an image's board (`drawing`), from the top down: each
 *  number with the hex where its disc's middle is. The field's SVG has the plane's units, so a disc's place is in its
 *  attributes. A number ends with "hidden" where a player does not see its whole disc: something lies over its middle or
 *  near its edge (another number, or the hands' panel over the page's field), or that point is out of the field. */
async function fieldNumbers(page: Page, drawing?: string): Promise<string[]> {
  const discs = await page.evaluate(drawing => {
    const host = document.createElement("div");
    if (drawing) {
      host.innerHTML = drawing;
      host.style.cssText = "position: fixed; left: 0; top: 0; z-index: 9999";
      document.body.append(host);
    }
    const root = drawing ? host : document.querySelector(".board-wrap")!;
    const discs = [...root.querySelectorAll<SVGCircleElement>("g > circle:has(+ text)")];
    // The line takes no pointer, and elementFromPoint finds only what takes one: here the discs, and not their texts,
    // whose boxes are higher than the discs where the board is small
    const setPointerEvents = (ofDisc: string, ofText: string) => discs.forEach(disc => {
      disc.style.pointerEvents = ofDisc;
      (disc.nextElementSibling as SVGTextElement).style.pointerEvents = ofText;
    });
    setPointerEvents("all", "none");
    const found = discs.map(disc => {
      const [x, y, r] = ["cx", "cy", "r"].map(name => Number(disc.getAttribute(name)));
      const seen = [[0, 0], [0.9, 0], [0, 0.9], [-0.9, 0], [0, -0.9]].every(([dx, dy]) => {
        const at = new DOMPoint(x + dx * r, y + dy * r).matrixTransform(disc.getScreenCTM()!);
        return document.elementFromPoint(at.x, at.y) === disc;
      });
      return { number: disc.nextElementSibling!.textContent, x, y, seen };
    });
    setPointerEvents("", "");
    host.remove();
    return found;
  }, drawing);
  return discs.toSorted((a, b) => a.y - b.y || a.x - b.x)
    .map(d => `${d.number} on ${hexKey(hexAt(d.x, d.y))}${d.seen ? "" : ", hidden"}`);
}

test("the engine's line shows both numbers of two placements on one anchor cell", async ({ page }) => {
  test.setTimeout(180_000);
  await storeReview(page, {}, { results: readStored("tests/fixtures/cyanotype-seed12-whole-review.json").analyses });
  await pasteRecord(page, testRecord(Infinity, "stampduty-seed12.txt"));
  await expect(page.getByText(/^Review done/)).toBeVisible({ timeout: 120_000 });
  // The first choice after move 86: 3@-6,5 2@-8,7 3@-4,5 1@-6,4 3@-6,5. Its moves 1 and 5 have one anchor hex.
  const lengths = [[3, ["4 on -6,4", "1 on -6,5", "3 on -4,5", "2 on -8,7"]],
                   [4, ["4 on -6,4", "1 on -6,5", "3 on -4,5", "5 on -6,5", "2 on -8,7"]]] as const;
  await toMove(page, 86);
  await keepImageBoards(page);
  const moves = page.getByRole("group", { name: "The engine's line" }).locator("[data-line-edge]");
  await expect(moves, "the moves of the line").toHaveCount(5);
  for (const [k, numbers] of lengths) {
    await moves.nth(k).hover();
    await expect.poll(() => fieldNumbers(page), `the field on the page, up to move ${k + 1} of the line`).toEqual(numbers);
  }
  for (const [k, numbers] of lengths) {
    const board = await lineImageBoard(page, moves.nth(k));
    expect(await fieldNumbers(page, board), `the field in the image, up to move ${k + 1} of the line`).toEqual(numbers);
  }
});

test("the Analysis board's images follow the theme that the page shows", async ({ page }) => {
  await analysisAt(page, 0);
  // The line of the record's first 3 moves
  await expectThemedImages(page, "cyanotype-analysis", 2, { boardAt: BOARD_AT, name: "cyanotype-start-line-3.png" });
});
