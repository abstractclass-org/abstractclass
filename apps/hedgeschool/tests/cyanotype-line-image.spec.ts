// Cyanotype's image of a line (Hedge School's design 07, item 17; Cyanotype's design 33), on its preview
// (CYANOTYPE_BASE_URL): the checks of Hedge School's line-image-theme.spec.ts (line-image.ts), in a review of the test
// game (StampDuty against itself, from its stored results) and on the Analysis board. The move menu's "Copy static",
// "Save static" and "Save animated" each give an image in the theme that the page shows, light then dark, also after a
// refused copy and a change of theme while the site makes the animated image. The saved files have Cyanotype's names.
// The board's colour shows in the field, under the hand above it. An image of the position after a turn's second move
// marks both moves of the turn, as the page does, and so does the start's frame of the animated image of a line from
// there: a turn's placements on the field, and a turn's edits in the hands. The engine's line has each edit's number and
// old place on its own cell's hexes, at each length, on the page and in its image. The head of each edit's arrow stands
// out from the player's own cells there. Where the line places twice on one anchor hex, both numbers belong to it and
// nothing hides either. Late in a game each number can be read, on a wide page, on a phone and in the image. A number
// keeps its place while the line is drawn one move at a time, and a pan moves none beside the cells. By the same rule, the
// quality labels and the first three candidates' ranks can be read there, on a wide page and on a phone. The pointer on
// a smaller rank makes it large and moves no other mark, and a press on a rank beside its hex picks its candidate. On a
// phone, the field's edge cuts no number of a line whose hex is outside it. The note of a candidate's win chance stands
// above or below its mark, inside the field, and covers no mark where there is a free place. It stands still while the
// line is drawn one move at a time. The engine is off.
// Without the engine's files the tests skip, with a message. With LINE_IMAGE_DIR set, the spec also saves each image
// there, for a look. Run:
// npx playwright test tests/cyanotype-line-image.spec.ts --project=chromium, with CYANOTYPE_BASE_URL.
import { copyFileSync } from "node:fs";
import { join } from "node:path";
import { center, hexAt, hexKey, sameHex, type Hex } from "../../cyanotype/src/lib/board/hex.ts";
import { declineGames } from "./cyanotype-consent.ts";
import { analysisAt } from "./cyanotype-notes.ts";
import { noReview, OTHER_STORED, pasteRecord, readStored, reviewTestGame, storeReview, testRecord } from "./cyanotype-review.ts";
import { downloaded, expectThemedImages, generateImage, imageBoards, keepImageBoards, lineImageBoard, numbersDrawn, type ImageChecks }
  from "./line-image.ts";
import { candidateRows, tableBox, toMove } from "./move-header.ts";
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
 *  A panel's box is its group's, the grid and the cells: the panel's own holds the arrows' outlines too, also the part
 *  that it cuts off, over another panel.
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
      const group = panel.querySelector<SVGGElement>(":scope > g")!, unit = group.getScreenCTM()!.a;
      const first = cells.reduce((a, b) => (b.f < a.f - unit / 2 || (Math.abs(b.f - a.f) < unit / 2 && b.e < a.e) ? b : a));
      return { n: i + 1, box: group.getBoundingClientRect(), cells, unit, first };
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

/** The heads of the line's arrows in the hands, on the page or in an image's board (`drawing`), by their numbers. `points`
 *  are places one pixel outside the head's two front edges, where no number covers them. `lost` are those with the head's
 *  own colour in a screenshot: a player cannot see where the head ends there. */
async function arrowHeads(page: Page, drawing?: string) {
  if (drawing) await page.evaluate(drawing => {
    const host = document.createElement("div");
    host.id = "drawn-board";
    host.innerHTML = drawing;
    host.style.cssText = "position: fixed; left: 0; top: 0; z-index: 9999";
    document.body.append(host);
  }, drawing);
  const png = (await page.screenshot()).toString("base64");
  return page.evaluate(async png => {
    const image = await createImageBitmap(new Blob([Uint8Array.from(atob(png), c => c.charCodeAt(0))]));
    const ctx = new OffscreenCanvas(image.width, image.height).getContext("2d")!, scale = image.width / innerWidth;
    ctx.drawImage(image, 0, 0);
    const host = document.querySelector("#drawn-board");
    const heads = [...(host ?? document.querySelector(".board-wrap")!).querySelectorAll<SVGPolygonElement>(
      "line + polygon:has(+ circle + text)")].map(head => {
      const on = head.getScreenCTM()!, [tip, ...back] = [...head.points].map(p => p.matrixTransform(on));
      const colour = getComputedStyle(head).fill.match(/\d+/g)!.map(Number);
      const discs = [...head.ownerSVGElement!.querySelectorAll("circle")].map(disc => disc.getBoundingClientRect());
      const points = back.flatMap((end, i) => {
        const [x, y] = [end.x - tip.x, end.y - tip.y], long = Math.hypot(x, y), other = back[1 - i];
        // The edge's normal, away from the head's third corner
        const out = Math.sign(y * (other.x - tip.x) - x * (other.y - tip.y)) / long;
        return [0.1, 0.3, 0.5, 0.7, 0.9].map(t => [tip.x + t * x - out * y, tip.y + t * y + out * x]);
      }).filter(([x, y]) => discs.every(d => Math.hypot(x - d.x - d.width / 2, y - d.y - d.height / 2) > d.width / 2 + 1));
      const lost = points.filter(([x, y]) => {
        const at = ctx.getImageData(Math.floor(x * scale), Math.floor(y * scale), 1, 1).data;
        return Math.hypot(...colour.map((c, i) => c - at[i])) < 60;
      });
      return { number: head.nextElementSibling!.nextElementSibling!.textContent, points: points.length, lost: lost.length };
    });
    host?.remove();
    return heads.sort((a, b) => Number(a.number) - Number(b.number));
  }, png);
}
/** Checks that the heads of the arrows `numbers` stand out from the cells under them. */
async function expectHeadsSeen(page: Page, where: string, numbers: string[], drawing?: string) {
  const heads = await arrowHeads(page, drawing);
  expect(heads.map(h => h.number), `${where}: the arrows`).toEqual(numbers);
  expect(Math.min(...heads.map(h => h.points)), `${where}: the points read beside a head`).toBeGreaterThan(3);
  expect(heads.filter(h => h.lost), `${where}: the heads with their own colour beside them`).toEqual([]);
}

test.describe("three pixels for one", () => {
  test.use({ deviceScaleFactor: 3 });
  test("the head of an edit's arrow stands out from the player's own cells", async ({ page }) => {
    test.setTimeout(180_000);
    // The first of LINES: moves 1 and 4 are Red's and move 2 is Blue's, each onto the player's own blueprint 2
    await reviewTestGame(page);
    await toMove(page, 6);
    await keepImageBoards(page);
    const last = lineMoves(page).last();
    await last.hover();
    await expect.poll(async () => (await numbersIn(page)).length, "the numbers in the hands").toBe(3);
    await expectHeadsSeen(page, "the page", ["1", "2", "4"]);
    await expectHeadsSeen(page, "the image", ["1", "2", "4"], await lineImageBoard(page, last));
  });
});

/** The line's numbers on the field of the board on the page, or of an image's board (`drawing`), in the line's order: each
 *  number with its hex, which is where its short line starts, or else where its disc's middle is, and "hidden" where a
 *  player does not see its whole disc (line-image.ts, numbersDrawn). */
const fieldNumbers = async (page: Page, drawing?: string) => named(await numbersDrawn(page, drawing));
const named = (numbers: Awaited<ReturnType<typeof numbersDrawn>>) => numbers
  .map(d => `${d.number} on ${hexKey(hexAt(...(d.from ?? [d.x, d.y]) as [number, number]))}${d.seen ? "" : ", hidden"}`);

/** Opens the stored review of the seed12 game after move 86, whose first choice is 3@-6,5 2@-8,7 3@-4,5 1@-6,4 3@-6,5: its
 *  moves 1 and 5 have one anchor hex. At the board's own fit a hex is about 9 pixels wide there, on a wide page. The
 *  board shows a line at once, or one move at a time (`lineSteps`, the site's default). */
async function lateLine(page: Page, lineSteps = false) {
  await openSeed12(page, 86, lineSteps);
}
const openSeed12 = (page: Page, move: number, lineSteps = false) =>
  openStored(page, "tests/fixtures/cyanotype-seed12-whole-review.json", "stampduty-seed12.txt", move, lineSteps);
/** A test game's stored review, after a move. */
async function openStored(page: Page, file: string, game: string, move: number, lineSteps = false) {
  await storeReview(page, { lineSteps }, { results: readStored(file).analyses });
  await pasteRecord(page, testRecord(Infinity, game));
  await expect(page.getByText(/^Review done/)).toBeAttached({ timeout: 120_000 });
  await toMove(page, move);
}
const LATE = ["1 on -6,5", "2 on -8,7", "3 on -4,5", "4 on -6,4", "5 on -6,5"];

/** Checks that a player can read each number of that line, on the page or in an image's board: its disc is `least` pixels
 *  wide or more, shows whole, and touches no other. */
async function expectReadable(page: Page, least: number, drawing?: string) {
  const numbers = await numbersDrawn(page, drawing), circles = numbers.map(n => n.circle);
  expect(named(numbers), "the numbers with their hexes").toEqual(LATE);
  expect(Math.min(...circles.map(c => 2 * c.r)), "the narrowest number, in pixels").toBeGreaterThan(least - 0.01);
  const gaps = circles.flatMap((a, i) => circles.slice(0, i).map(b => Math.hypot(a.x - b.x, a.y - b.y) - a.r - b.r));
  expect(Math.min(...gaps), "the smallest gap between two numbers, in pixels").toBeGreaterThan(0);
}
/** The places of the line's numbers beside the cells, in the units of the board's SVG. */
const places = async (page: Page) => (await numbersDrawn(page)).map(({ x, y }) => [x, y]);
const lineMoves = (page: Page) => page.getByRole("group", { name: "The engine's line" }).locator("[data-line-edge]");
/** Chooses the first candidate, so that its whole line stays on the board. */
const chooseFirst = async (page: Page) => {
  await candidateRows(page).first().locator("td").nth(1).click();
  await expect.poll(async () => (await numbersDrawn(page)).length).toBe(LATE.length);
};

for (const [width, height] of [[1376, 952], [390, 844]]) test(`late in a game each number of the line can be read, ${width} wide`, async ({ page }) => {
  test.setTimeout(180_000);
  await page.setViewportSize({ width, height });
  await lateLine(page);
  if (width < 800) await page.getByRole("tab", { name: "Analysis", exact: true }).click();
  await chooseFirst(page);
  await page.locator(".board-wrap").first().evaluate(e => e.scrollIntoView({ block: "center" }));
  await expectReadable(page, 14);
});

test("late in a game each number of the line can be read in the saved image", async ({ page }) => {
  test.setTimeout(180_000);
  await lateLine(page);
  await keepImageBoards(page);
  await expect(lineMoves(page), "the moves of the line").toHaveCount(LATE.length);
  // The board is drawn 600 pixels wide, the width at which the image is reckoned to be looked at (image.ts, SHOWN_WIDTH)
  await expectReadable(page, 14, await lineImageBoard(page, lineMoves(page).last()));
});

test("a number keeps its place while the line is drawn one move at a time", async ({ page }) => {
  test.setTimeout(180_000);
  // On a phone, where a rule that knew the later moves would put number 1 in another place
  await page.setViewportSize({ width: 390, height: 844 });
  await lateLine(page, true);
  await page.getByRole("tab", { name: "Analysis", exact: true }).click();
  await candidateRows(page).first().locator("td").nth(1).click();
  const steps: number[][][] = []; // the places, by how many numbers show
  await expect.poll(async () => { const now = await places(page); steps[now.length] = now; return now.length; }, { intervals: [100] })
    .toBe(LATE.length);
  const seen = steps.filter(step => step?.length);
  expect(seen.length, "the steps seen").toBeGreaterThan(2);
  for (const step of seen) expect(step, `the places with ${step.length} numbers`).toEqual(steps.at(-1)!.slice(0, step.length));
});

test("a pan moves the line's numbers with the cells, and sets their places again at its end", async ({ page }) => {
  test.setTimeout(180_000);
  await lateLine(page);
  await chooseFirst(page);
  const before = await numbersDrawn(page), box = (await page.locator(".field > svg").first().boundingBox())!;
  const third = before[2], from = [box.x + 0.6 * box.width, box.y + 0.85 * box.height] as const;
  // Until the field's right edge cuts the third number in half. Its hex, on the number's left, still shows
  const by = box.x + box.width - third.circle.x;
  await page.mouse.move(...from);
  await page.mouse.down();
  await page.mouse.move(from[0] + by, from[1], { steps: 8 });
  await expect.poll(async () => Math.abs((await numbersDrawn(page))[2].circle.x - box.x - box.width), "the pan").toBeLessThan(2);
  expect(await places(page), "the places while the player pans").toEqual(before.map(({ x, y }) => [x, y]));
  await page.mouse.up();
  await expect.poll(async () => (await numbersDrawn(page))[2].seen, "the third number shows whole after the pan").toBe(true);
  expect((await places(page))[2], "its place after the pan").not.toEqual([third.x, third.y]);
});

/** The seed12 game after move 59: the hexes of its two labels and of its candidates' ranks (their footprints' middles). */
const MARKS_59: Record<string, Hex> = { "label 1": [6, -16], "label 2": [10, -19], 1: [13, -17], 2: [15, -17], 3: [-45, -2], 4: [-45, -3] };
/** The quality labels and the candidates' ranks on the field, by name: each mark's middle in the plane's units (`at`) and
 *  in the window, and its width in pixels, without its edge. */
const marksOnField = (page: Page) => page.locator(".field > svg").first().evaluate((svg: SVGSVGElement) => {
  const m = svg.getScreenCTM()!, n = (e: Element, name: string) => Number(e.getAttribute(name));
  const mark = (name: string, square: boolean, x: number, y: number, w: number) =>
    ({ name, square, at: [x, y] as [number, number], x: m.a * x + m.e, y: m.d * y + m.f, w: m.a * w });
  return [...[...svg.querySelectorAll('g[role="img"] > circle')].map((e, i) => mark(`label ${i + 1}`, false, n(e, "cx"), n(e, "cy"), 2 * n(e, "r"))),
    ...[...svg.querySelectorAll("g.candidate > rect.rank")].map(e => mark(e.parentElement!.querySelector("text")!.textContent!, true,
      n(e, "x") + n(e, "width") / 2, n(e, "y") + n(e, "height") / 2, n(e, "width")))];
});
type FieldMark = Awaited<ReturnType<typeof marksOnField>>[number];
/** Opens a game after a move (the seed12 game, or as `open` does), with the Analysis tab on a phone, the pointer off the
 *  board, and the ranks shown. */
async function openRanks(page: Page, width: number, height: number, move: number, least = 4, open = () => openSeed12(page, move)) {
  await page.setViewportSize({ width, height });
  await open();
  if (width < 800) await page.getByRole("tab", { name: "Analysis", exact: true }).click();
  await page.mouse.move(2, 2);
  await page.locator(".board-wrap").first().evaluate(e => e.scrollIntoView({ block: "center" }));
  await expect.poll(async () => (await marksOnField(page)).length, "the marks").toBeGreaterThanOrEqual(least);
}

test("the field's edge cuts no number of a line, 390 wide", async ({ page }) => {
  test.setTimeout(180_000);
  // The third candidate's line is 2@-45,-4 2@-45,-9. The hex of its second move is outside the field
  await openRanks(page, 390, 844, 59);
  const rank = (await marksOnField(page)).find(m => m.name === "3")!;
  await page.mouse.move(rank.x, rank.y);
  await expect.poll(() => fieldNumbers(page), "the line's numbers").toEqual(["1 on -45,-4", "2 on -45,-9"]);
});

/** Points inside the cells of a candidate's move, on the screen. The outlines stand in the ranks' order, the last first.
 *  An outline is separate lines (hex.ts, outlinePath), with no fill: a point is inside with an odd number of them above. */
const moveCells = (page: Page, name: string) => page.locator(".field > svg").first().evaluate((svg: SVGSVGElement, name) => {
  const ranks = [...svg.querySelectorAll("g.candidate > rect.rank")].map(e => Number(e.parentElement!.querySelector("text")!.textContent));
  const outlines = [...svg.querySelectorAll<SVGPathElement>("path.candidate-outline")].reverse();
  const path = outlines[ranks.toSorted((a, b) => a - b).indexOf(Number(name))], box = path.getBBox(), m = svg.getScreenCTM()!;
  const sides = [...path.getAttribute("d")!.matchAll(/M([^L]+)L([^M]+)/g)].map(s => [s[1], s[2]].map(p => p.trim().split(/[ ,]+/).map(Number)));
  const inside = (x: number, y: number) => sides.filter(([[ax, ay], [bx, by]]) =>
    ax > x !== bx > x && ay + (by - ay) * (x - ax) / (bx - ax) < y).length % 2 === 1;
  const points: [number, number][] = [];
  for (let x = box.x; x < box.x + box.width; x += 0.4) for (let y = box.y; y < box.y + box.height; y += 0.4)
    if (inside(x, y)) points.push([m.a * x + m.e, m.d * y + m.f]);
  return points;
}, name);

// The first two have no line, so that the ranks stay, and the third has a line of twelve moves. At each, the note lies over
// another mark where its place leaves out the marks, and over its own move where it leaves out the move
for (const [width, height, move, name, text] of [[1376, 952, 10, "11", "−2.9% · −16.6"], [390, 844, 10, "11", "−2.9% · −16.6"],
                                                 [390, 844, 43, "1", "Blue wins 20.8% · lead Red +168.5"]] as const)
  test(`a candidate's note covers no mark and not its own move, after move ${move}, ${width} wide`, async ({ page }) => {
    test.setTimeout(180_000);
    await openRanks(page, width, height, move, 3);
    const rank = (await marksOnField(page)).find(m => m.name === name)!, cells = await moveCells(page, name);
    expect(cells.length, "the points of the move's cells").toBeGreaterThan(50);
    await page.mouse.move(rank.x, rank.y);
    const note = page.locator(".field > div", { hasText: text });
    await expect(note, "the note").toBeVisible();
    await expect.poll(async () => (await numbersDrawn(page)).length, "the line's numbers").toBe(move === 43 ? 12 : 0);
    const box = (await note.boundingBox())!, field = (await page.locator(".field > svg").first().boundingBox())!;
    const marks = [...await marksOnField(page), ...(await numbersDrawn(page)).map(({ circle: { x, y, r } }, i) =>
      ({ name: `${i + 1}`, square: false, x, y, w: 2 * r }))];
    const covered = marks.filter(({ x, y, w, square }) => {
      const dx = Math.max(box.x - x, x - box.x - box.width, 0), dy = Math.max(box.y - y, y - box.y - box.height, 0);
      return (square ? Math.max(dx, dy) : Math.hypot(dx, dy)) < w / 2;
    });
    expect(marks.length, "the marks that show with the note").toBeGreaterThan(9);
    expect(covered.map(m => m.name), "the marks under the note").toEqual([]);
    expect(cells.filter(([x, y]) => x > box.x && x < box.x + box.width && y > box.y && y < box.y + box.height).length,
      "the points of its own move under the note").toBe(0);
    expect(box.x, "the note's left edge").toBeGreaterThanOrEqual(field.x);
    expect(box.x + box.width, "the note's right edge").toBeLessThanOrEqual(field.x + field.width);
    const own = marks.find(m => m.name === name)!;
    expect(box.x <= own.x && own.x <= box.x + box.width, "the note is above or below its mark").toBe(true);
  });

// On a line drawn a move each half second, a later number would come where the note stands with the first numbers alone: the
// seventh of seed16's nine numbers, and the ninth of seed13's nine
for (const [width, height, game, move] of [[1376, 952, "seed16", 50], [390, 844, "seed13", 48]] as const)
  test(`a candidate's note stands still while its line is drawn, in ${game} after move ${move}, ${width} wide`, async ({ page }) => {
    test.setTimeout(180_000);
    const stored = OTHER_STORED.find(o => o.game === `stampduty-${game}.txt`)!;
    await openRanks(page, width, height, move, 2, () => openStored(page, stored.file, stored.game, move, true));
    const rank = (await marksOnField(page)).find(m => m.name === "1")!;
    await page.mouse.move(rank.x, rank.y);
    const places: string[] = []; // the note's place, by how many numbers show
    await expect.poll(async () => {
      const [numbers, place] = await page.locator(".field").first().evaluate(field => {
        const box = [...field.querySelectorAll(":scope > div")].find(e => e.textContent!.includes(" wins "))?.getBoundingClientRect();
        return [field.querySelectorAll("circle.line-badge").length, box ? `${box.x.toFixed(1)}, ${box.y.toFixed(1)}` : "no note"] as const;
      });
      if (numbers) places[numbers] = place;
      return numbers;
    }, { message: "the line's numbers", intervals: [100], timeout: 20_000 }).toBe(9);
    const seen = places.filter(p => p);
    expect(seen.length, "the steps seen").toBeGreaterThan(5);
    expect(new Set(seen), "the note's places while the line is drawn").toEqual(new Set([places[9]]));
    expect(places[9]).not.toBe("no note");
  });

/** The table's row of the chosen candidate, whose line stays on the board. */
const chosen = (page: Page) => tableBox(page).locator("tbody tr[class*='inset_3px']");

for (const [width, height] of [[1376, 952], [390, 844]]) test.describe(`the marks of a late position, ${width} wide`, () => {
  test.use({ hasTouch: width < 800 });

  async function openMarks(page: Page): Promise<Map<string, FieldMark>> {
    await page.setViewportSize({ width, height });
    await openSeed12(page, 59);
    if (width < 800) await page.getByRole("tab", { name: "Analysis", exact: true }).click();
    return backToMarks(page);
  }
  /** Goes to the position again, with no candidate chosen and the pointer off the board, and gives its marks. */
  async function backToMarks(page: Page) {
    await toMove(page, 59);
    await page.mouse.move(2, 2);
    await page.locator(".board-wrap").first().evaluate(e => e.scrollIntoView({ block: "center" }));
    await expect.poll(async () => (await marksOnField(page)).map(m => m.name).sort(), "the marks").toEqual(Object.keys(MARKS_59).sort());
    return new Map((await marksOnField(page)).map(m => [m.name, m]));
  }

  test("the labels and the first three ranks can be read, and the pointer on another rank moves none", async ({ page }) => {
    test.setTimeout(180_000);
    const marks = await openMarks(page), small = marks.get("4")!, large = [...marks.values()].filter(m => m !== small);
    expect(Math.min(...large.map(m => m.w)), "the narrowest of the labels and the first three ranks, in pixels").toBeGreaterThan(13.99);
    const gaps = large.flatMap((a, i) => large.slice(0, i).map(b => {
      const dx = Math.abs(a.x - b.x), dy = Math.abs(a.y - b.y);
      return (a.square || b.square ? Math.max(dx, dy) : Math.hypot(dx, dy)) - (a.w + b.w) / 2;
    }));
    expect(Math.min(...gaps), "the smallest gap between two of them, in pixels").toBeGreaterThan(0);
    expect(small.w, "the fourth rank's width, in pixels").toBeLessThan(10);
    expect(small.at, "the fourth rank's place").toEqual([...center(MARKS_59["4"])]);
    await page.mouse.move(small.x, small.y);
    await expect.poll(async () => (await marksOnField(page)).find(m => m.name === "4")?.w, "the fourth rank under the pointer, in pixels")
      .toBeGreaterThan(13.99);
    const pointed = await marksOnField(page);
    for (const { name, at, w } of large) expect(pointed.find(m => m.name === name), `the place of ${name}`).toMatchObject({ at, w });
  });

  test("a press on a rank beside its hex picks its candidate", async ({ page }) => {
    test.setTimeout(180_000);
    let marks = await openMarks(page);
    for (const rank of ["1", "2", "3"]) {
      const { x, y, at } = marks.get(rank)!;
      expect(sameHex(hexAt(...at), MARKS_59[rank]), `rank ${rank} is on its own hex`).toBe(false);
      const press = () => (width < 800 ? page.touchscreen.tap(x, y) : page.mouse.click(x, y));
      await press();
      await page.mouse.move(2, 2); // off the board: the table marks the chosen candidate, not the one under the pointer
      await expect(chosen(page).locator("td").first(), `the candidate of rank ${rank}`).toHaveText(rank);
      // Its line can hide the ranks. A second press at the same place still finds it, and chooses it no more
      await press();
      await page.mouse.move(2, 2);
      await expect(chosen(page), `a second press on rank ${rank}`).toHaveCount(0);
      marks = await backToMarks(page);
    }
    // The third candidate's line hides the ranks. The pointer that goes on over its rank keeps the line
    const { x, y } = marks.get("3")!;
    for (const by of [0, 2, 4]) {
      await page.mouse.move(x + by, y);
      await expect.poll(async () => (await numbersDrawn(page)).length, `the line's numbers, ${by} pixels on`).toBeGreaterThan(0);
    }
  });
});

test("a press on a rank picks its own candidate where a better one has its rank on the same hex", async ({ page }) => {
  test.setTimeout(180_000);
  await page.setViewportSize({ width: 1376, height: 952 });
  const { file, game } = OTHER_STORED.find(o => o.game === "stampduty-seed16.txt")!;
  await openStored(page, file, game, 109);
  // The ranks 4 and 14 have one hex. The candidate chosen in the table has its rank beside it
  await tableBox(page).locator("tr[data-rank='14']").click();
  await page.mouse.move(2, 2);
  await expect(chosen(page).locator("td").first()).toHaveText("14");
  await expect.poll(async () => (await marksOnField(page)).find(m => m.name === "14")?.w, "the width of rank 14, in pixels").toBeGreaterThan(13.99);
  const mark = (await marksOnField(page)).find(m => m.name === "14")!;
  await page.mouse.click(mark.x, mark.y);
  await page.mouse.move(2, 2);
  await expect(chosen(page), "a press on rank 14 chooses it no more, and chooses no other").toHaveCount(0);
});

test("the dots of a begun move are over the quality labels", async ({ page }) => {
  test.setTimeout(180_000);
  await page.setViewportSize({ width: 1376, height: 952 });
  await openSeed12(page, 59);
  const cell = page.locator("svg.hand.takes > svg:nth-of-type(1) g.cell").first();
  await cell.click({ force: true }); // the cell's shape takes no pointer: the hand does
  await expect(page.locator(".field g.input circle.dot").first()).toBeAttached();
  expect(await page.locator(".field > svg").first().evaluate(svg => {
    const input = svg.querySelector("g.input")!;
    return [...svg.querySelectorAll('g[role="img"]')].map(label => !!(label.compareDocumentPosition(input) & Node.DOCUMENT_POSITION_FOLLOWING));
  }), "each label comes before the move's dots").toEqual([true, true]);
});

test("the engine's line shows both numbers of two placements on one anchor cell", async ({ page }) => {
  test.setTimeout(180_000);
  await lateLine(page);
  const lengths = [[3, LATE.slice(0, 4)], [4, LATE]] as const;
  await keepImageBoards(page);
  const moves = lineMoves(page);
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
