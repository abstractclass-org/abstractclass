// A variation deleted while the engine's rules answer on a move from it (design 07, item 7), on Hedge School's Analysis
// board: the deletion stands, the move is dropped, and the position on screen stays where the deletion put it. The
// page's Worker keeps the rules' question on the move back until the test sends it. @abstractclass/analysis's
// addLine.test.ts checks the tree and the store in the other cases. The view's part is the same on each site
// (ReviewView.svelte, playPath). Run, with BASE_URL:
// npm run test:layout -- --project=chromium tests/deleted-start.spec.ts
import { expect, test, type Page } from "./page-log.ts";
import type { KeptBoard } from "../../../packages/analysis/src/kept.ts";
import { CONSENT_KEY, ENGINE_KEY } from "../src/lib/keys.ts";
import { keepBefore } from "./keep-before.ts";
import { boardMoves, keepBoard, storedBoard } from "./keep-board.ts";

const BOARD: KeptBoard = { version: 2, main: ["D10-G10"], nodes: [["D10-G10", -1], ["D10-F12", 0]] };

/** Keeps back the page's first question to the rules on the moves `line` (describe_game). `ask` then sends it, and ends
 *  once the page has the answer. */
async function holdLine(page: Page, line: string) {
  await page.addInitScript(line => {
    const post = Worker.prototype.postMessage, held = window as { askHeld?: () => Promise<void> };
    Worker.prototype.postMessage = function (this: Worker, ...args: unknown[]) {
      const m = args[0] as { id?: number; request?: { action?: string; moves?: string[] } } | null;
      if (held.askHeld || m?.request?.action !== "describe_game" || m.request.moves?.join(" ") !== line)
        return Reflect.apply(post, this, args);
      held.askHeld = () => new Promise<void>(resolve => {
        this.addEventListener("message", e => { if (e.data.id === m.id) setTimeout(resolve); });
        Reflect.apply(post, this, args);
      });
    };
  }, line);
  return {
    asked: () => page.evaluate(() => !!(window as { askHeld?: () => Promise<void> }).askHeld),
    ask: () => page.evaluate(() => (window as { askHeld?: () => Promise<void> }).askHeld!()),
  };
}

test("a variation deleted while the rules answer on a move from it: the move is dropped, and the board stays where it is", async ({ page }) => {
  await keepBefore(page, CONSENT_KEY, { games: "denied" });
  await keepBefore(page, ENGINE_KEY, { on: false, gpu: "off" });
  const rules = await holdLine(page, "D10-F12 N11-Q10");
  await keepBoard(page, BOARD);
  await page.goto("/analysis");
  const paths = () => boardMoves(page).evaluateAll(moves => moves.map(m => (m as HTMLElement).dataset.path!).sort());
  const play = async (...nodes: string[]) => {
    for (const name of nodes) await page.getByRole("button", { name, exact: true }).click();
  };
  const variation = boardMoves(page).and(page.locator('[data-path="D10-F12"]'));
  await variation.click({ timeout: 60_000 });
  await play("Q10", "N11"); // from Red's own node
  await expect.poll(rules.asked).toBe(true);
  await variation.click({ button: "right" });
  await page.getByRole("menuitem", { name: "Delete from here" }).click();
  await expect.poll(paths).toEqual(["D10-G10"]);
  await rules.ask();
  await play("D10", "G9"); // from the start, where the deletion put the board
  await expect.poll(paths).toEqual(["D10-G10", "D10-G9"]);
  await expect.poll(async () => (await storedBoard(page))?.nodes.map(n => n[0]).sort()).toEqual(["D10-G10", "D10-G9"]);
});
