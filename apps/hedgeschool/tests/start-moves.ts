// Two moves from the start on each site's board, for the cases that play on a game's review or on a board
// (review-again-moves.spec.ts and unread-line.spec.ts): neither is a move of the sites' stored reviews.
import { expect, type Page } from "./page-log.ts";
import { square } from "./mistak-practice.ts";

export type Play = (page: Page) => Promise<void>;

/** A placement on Cyanotype's board: a click on the mover's first blueprint, then on the `nth` anchor that a click
 *  reaches (an anchor can be under the hands, or outside the board's view). */
const place = (nth: number) => async (page: Page) => {
  const cell = (await page.locator("svg.hand.takes > svg:nth-of-type(1) g.cell").first().boundingBox())!;
  await page.mouse.click(cell.x + cell.width / 2, cell.y + cell.height / 2);
  const dots = page.locator("g.input circle.dot");
  await expect(dots.first()).toBeVisible();
  const reached = await dots.evaluateAll(els => els.flatMap((el, i) => {
    const r = el.getBoundingClientRect(), at = document.elementFromPoint(r.x + r.width / 2, r.y + r.height / 2);
    let svg = (el as SVGElement).ownerSVGElement; // the board's own drawing
    while (svg?.ownerSVGElement) svg = svg.ownerSVGElement;
    return at && svg?.contains(at) ? [i] : [];
  }));
  expect(reached.length, "the anchors that a click reaches").toBeGreaterThan(nth);
  const dot = (await dots.nth(reached[nth]).boundingBox())!;
  await page.mouse.click(dot.x + dot.width / 2, dot.y + dot.height / 2);
};
const edge = (a: string, b: string) => async (page: Page) => {
  for (const name of [a, b]) await page.getByRole("button", { name, exact: true }).click();
};

export const PLAYS: Record<"hedgeschool" | "openings" | "cyanotype" | "mistak", [Play, Play]> = {
  hedgeschool: [edge("D10", "G9"), edge("D10", "F12")],
  // Neither is in the test book: the next visit to Openings shows a kept book move in a closed fold (design 32, item 5)
  openings: [edge("D10", "F8"), edge("D10", "F12")],
  cyanotype: [place(0), place(1)],
  mistak: [page => square(page, "c3").click(), page => square(page, "b2").click()],
};

/** The paths of the move list's moves, the variations' too. */
export const paths = (page: Page) =>
  page.locator("[data-path]").evaluateAll(moves => [...new Set(moves.map(m => (m as HTMLElement).dataset.path!))]);

/** Plays `play` from the start, and answers its path once the move list has it: the new path of one move. The Openings
 *  page adds the book's lines after the move too. */
export async function playFromStart(page: Page, play: Play): Promise<string> {
  await page.keyboard.press("Home");
  const had = new Set(await paths(page));
  const added = async () => (await paths(page)).filter(p => !had.has(p) && !p.includes(" "));
  await play(page);
  // The rules worker plays the move: on a loaded machine that can take longer than the 5 seconds of a poll
  await expect.poll(async () => (await added()).length, { message: "the move is in the move list", timeout: 30_000 }).toBe(1);
  return (await added())[0];
}
