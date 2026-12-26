// The move list's previews on a touch screen (design 07, item 14; design 33, item 6: a touch screen has no hover), on
// Hedge School and on Cyanotype (CYANOTYPE_BASE_URL), by edge and by turn, with CDP touch events in a touch context
// (hasTouch, 390 x 844). A browser sends mouseenter for a touch and no mouseleave until the next touch elsewhere, so a
// move list that previewed on those events left the preview on the board after a long press's release: the status line
// said "Preview: ... Click to go there." and the board showed another position than the position on screen. The move
// list starts a preview only for a mouse (pointerType "mouse"). The engine is off. A Cyanotype case skips, with a
// message, when its preview has none of the engine's files, and fails in CI. With a mouse, the previews are as before
// (book-review.spec.ts, "a book move's mark, pointed at and clicked").
import { expect, test, type Locator, type Page } from "./page-log.ts";
import { toMove } from "./move-header.ts";
import { CLICK_HOLD_MS, CYANOTYPE_REVIEW, HEDGE_SCHOOL_REVIEW, PHONE, SETTLE_MS, seen, touchOn, watch, type ReviewSite }
  from "./touch.ts";

/** The game's move that the cases press: the ninth. */
const NINTH = 9;

/** The move list of the review on a phone: in the Analysis tab. */
async function openMoveList(page: Page, site: ReviewSite, judge: "edge" | "turn") {
  await site.open(page, { judge });
  await page.getByRole("tab", { name: "Analysis", exact: true }).tap();
  await expect(page.locator(".movelist")).toBeVisible();
  // The setup's mouse clicks left the mouse pointer somewhere. A phone has none: put it at the page's corner, where the
  // move list is not, so that the cases show what a touch does and a mouse over a move does not.
  await page.mouse.move(1, 1);
}

/** The game's move `n` (1 is the first) in the move list: its button, found by the key of its path (`data-path`: the
 *  names of the moves up to it), which has n names. A variation's key has more names than the game's moves before the
 *  variation, so the test game's first moves have one key each here. */
async function moveButton(page: Page, n: number): Promise<{ key: string; button: Locator }> {
  const keys = await page.locator(".movelist button.mv[data-path]").evaluateAll(bs => bs.map(b => (b as HTMLElement).dataset.path!));
  const key = keys.find(k => k.split(" ").length === n);
  if (!key) throw new Error(`no move ${n} in the move list: ${keys.join(", ")}`);
  return { key, button: page.locator(`.movelist button.mv[data-path="${key}"]`) };
}

/** What the page shows of the position on screen: the board's markup, which a preview changes (it hides the candidates
 *  and the notes, and draws the move's position). */
const boardMarkup = (page: Page) => page.locator(".board-wrap").first().innerHTML();
/** A preview's status line: "Preview: the position after ..." or "Variation preview: ...". */
const PREVIEW = /Preview: the position|Variation preview: /;
/** The place on screen in the move list: the key of the move with the "here" look, or null at the start. */
const hereKey = (page: Page) => page.locator(".movelist .mv.here").first().getAttribute("data-path", { timeout: 1000 }).catch(() => null);

/** The menu of a move, which a long press opens. */
const moveMenu = (page: Page) => page.getByRole("menu");

for (const site of [HEDGE_SCHOOL_REVIEW, CYANOTYPE_REVIEW]) test.describe(`${site.name}: the move list on a touch screen`, () => {
  test.use(PHONE);
  test.beforeEach(async ({ page }) => {
    test.setTimeout(5 * 60_000);
    const why = await site.skipped?.(page);
    test.skip(!!why, why);
  });

  for (const judge of ["edge", "turn"] as const) {
    /** The parts of move 9 that a press lands on, by their name: the move's button, and its judgement: by edge the
     *  button's loss figure (the label slot's neighbour), by turn the turn's judgement cell, a button of its own. */
    const parts = async (page: Page): Promise<[string, Locator][]> => {
      const { key, button } = await moveButton(page, NINTH);
      const judgement = judge === "edge" ? button.locator("span.tabular-nums")
        : page.locator(`.movelist button[data-path="${key}"]:not(.mv)`);
      return [["the move", button], ["its judgement cell", judgement]];
    };

    test(`by ${judge}: a long press on a move and on its judgement cell opens the menu and leaves no preview`, async ({ page }) => {
      await openMoveList(page, site, judge);
      await toMove(page, 0);
      const screen = await boardMarkup(page), place = await hereKey(page);
      for (const [name, part] of await parts(page)) await test.step(name, async () => {
        await watch(page, PREVIEW);
        await touchOn(page, part, CLICK_HOLD_MS);
        await page.waitForTimeout(SETTLE_MS); // the click at the release has come: the menu is still open
        await expect(moveMenu(page)).toBeVisible();
        expect(await seen(page), "a preview showed after the release").toBe(false);
        expect(await boardMarkup(page), "the board shows the position on screen").toBe(screen);
        expect(await hereKey(page), "the position on screen stays").toBe(place);
        await page.keyboard.press("Escape");
        await expect(moveMenu(page)).toHaveCount(0);
      });
    });

    test(`by ${judge}: a tap on a move goes to it, and leaves no preview`, async ({ page }) => {
      await openMoveList(page, site, judge);
      await toMove(page, 0);
      const { key, button } = await moveButton(page, NINTH);
      await button.scrollIntoViewIfNeeded();
      await watch(page, PREVIEW);
      await button.tap();
      await expect(page.locator(`.movelist .mv.here[data-path="${key}"]`)).toHaveCount(1);
      await page.waitForTimeout(SETTLE_MS);
      expect(await seen(page), "a preview showed after the tap").toBe(false);
    });
  }
});
