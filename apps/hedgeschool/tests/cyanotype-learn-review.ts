// Tries of learning from mistakes on Cyanotype's board, for the browser tests (docs/design/35-learning-from-mistakes.md,
// item 7). A move plays on the board as a player plays it: a click on a cell of the blueprint, then on the place. The
// stored reviews, their made-up results and the tries are cyanotype-learn-data.ts's.
import { expect, type Page } from "@playwright/test";
import { parseMove, type HandCell } from "../../cyanotype/src/lib/game/notation.ts";
import { center } from "../../cyanotype/src/lib/board/hex.ts";
import { field, hexSpot } from "./cyanotype-notes.ts";

export * from "./cyanotype-learn-data.ts";

/** A hand's drawing, and a point of the window at a hex of one of its blueprints. */
export const hand = (page: Page, player: 0 | 1) => page.locator(`svg.hand.p${player}`);
export const handSpot = (page: Page, player: 0 | 1, c: HandCell) =>
  hand(page, player).locator("xpath=./*[local-name()='svg']").nth(c.blueprint - 1).locator("xpath=./*[local-name()='g']").evaluate((g, [x, y]) => {
    const p = new DOMPoint(x, y).matrixTransform((g as unknown as SVGGElement).getScreenCTM()!);
    return { x: p.x, y: p.y };
  }, center([c.q, c.r]));
/** Plays moves as a player does: a click on a cell of the blueprint, then on the hex of its anchor, or on the cell's new
 *  place. */
export async function playMoves(page: Page, names: string[], player: 0 | 1 = 0) {
  const status = page.locator("[data-learn] [role=status]"), click = async (p: { x: number; y: number }) => page.mouse.click(p.x, p.y);
  for (const name of names) {
    await expect(hand(page, player), `${name}: the hand takes moves, once the rules know the position`).toHaveClass(/\btakes\b/);
    const before = await status.textContent(), move = parseMove(name);
    if (move.kind === "place") {
      const cell = hand(page, player).locator("xpath=./*[local-name()='svg']").nth(move.blueprint - 1).locator("g.cell").first();
      const box = (await cell.boundingBox())!;
      await click({ x: box.x + box.width / 2, y: box.y + box.height / 2 });
      await expect(field(page).locator("g.input circle.dot").first()).toBeAttached();
      await click(await hexSpot(page, [move.q, move.r]));
    } else {
      await click(await handSpot(page, player, move.from));
      await expect(hand(page, player).locator("circle.dot").first()).toBeAttached();
      await click(await handSpot(page, player, move.to));
    }
    await expect(status, name).not.toHaveText(before ?? "");
  }
}
