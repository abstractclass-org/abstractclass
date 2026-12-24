// Review again on a review snapshot (design 20, item 4), on the three sites: the board stays on screen and takes moves
// while the new review starts, and the new review takes them (@abstractclass/analysis's takeFrom). Before, a move made
// after the new analysis had read the kept variations was not in the new review, and the next move there wrote the
// store without it. The case holds each game that the new engine's workers are asked to describe (holdNewWorkers): the
// new analysis has then read the store, and waits. It plays a move on the old board, lets the new analysis go on, and
// plays another move there. takeFrom.test.ts checks the deletions, the promotions, the evaluated moves and the tries.
// The engine is off: nothing searches. Cyanotype's case runs when CYANOTYPE_BASE_URL gives its preview with the
// engine's files, and Mistak's when MISTAK_BASE_URL gives its preview. Run, with BASE_URL:
// npm run test:layout -- --project=chromium tests/review-again-moves.spec.ts
import { expect, test, type BrowserContext, type Page } from "./page-log.ts";
import { declineGames } from "./cyanotype-consent.ts";
import { STORED, loadStoredFile, noReview } from "./cyanotype-review.ts";
import { storedBoard } from "./keep-board.ts";
import { declineMistakGames } from "./mistak-consent.ts";
import { MISTAK, MISTAK_REVIEW, NO_MISTAK, openMistakReview } from "./mistak-review.ts";
import { EARLIER_REVIEWED, earlierReview, openReviewFile } from "./review-file.ts";
import { PLAYS, paths, playFromStart, type Play } from "./start-moves.ts";

interface Site {
  site: string;
  open(page: Page, context: BrowserContext): Promise<string>; // opens the review snapshot: why the case cannot run, or ""
  play: Play[]; // two moves from the start, neither of them the game's
}

const SITES: Site[] = [
  {
    site: "Hedge School",
    async open(page) {
      await openReviewFile(page, earlierReview("tests/fixtures/hedgefund-review.json"),
                           { engine: { on: false, gpu: "off" }, consent: { games: "denied" } });
      return "";
    },
    play: PLAYS.hedgeschool,
  },
  {
    site: "Cyanotype",
    async open(page, context) {
      const skip = await noReview(page);
      if (skip) return skip;
      await declineGames(context);
      await loadStoredFile(page, earlierReview(STORED));
      return "";
    },
    play: PLAYS.cyanotype,
  },
  {
    site: "Mistak",
    async open(page, context) {
      if (!MISTAK) return NO_MISTAK;
      await declineMistakGames(context);
      await openMistakReview(page, earlierReview(MISTAK_REVIEW));
      return "";
    },
    play: PLAYS.mistak,
  },
];

/** The hold in the page on screen: how many requests wait, and what lets them go. */
type Hold = { waiting: number; release(): void };
/** Holds each game that the page asks a worker of its own from now on to describe (describe_game). The workers that
 *  the page has already, such as the review snapshot's rules, answer as before. */
const holdNewWorkers = (page: Page) => page.evaluate(() => {
  const fresh = new WeakSet<Worker>(), post = Worker.prototype.postMessage;
  const held: (() => void)[] = [];
  let open = false;
  window.Worker = new Proxy(Worker, { construct(target, args, newTarget) {
    const worker = Reflect.construct(target, args, newTarget) as Worker;
    fresh.add(worker);
    return worker;
  } });
  Worker.prototype.postMessage = function (this: Worker, ...args: unknown[]) {
    const action = (args[0] as { request?: { action?: string } } | undefined)?.request?.action;
    const send = () => Reflect.apply(post, this, args);
    if (open || action !== "describe_game" || !fresh.has(this)) return send();
    held.push(send);
  };
  (window as unknown as { hold: Hold }).hold = {
    get waiting() { return held.length; },
    release() { open = true; for (const send of held.splice(0)) send(); },
  };
});
const waiting = (page: Page) => page.evaluate(() => (window as unknown as { hold: Hold }).hold.waiting);
const release = (page: Page) => page.evaluate(() => (window as unknown as { hold: Hold }).hold.release());

for (const { site, open, play } of SITES) {
  test(`${site}: a move made on the old board while the review starts again is in the new review and in the store`, async ({ page, context }) => {
    test.setTimeout(240_000);
    const skip = await open(page, context);
    test.skip(!!skip, skip);
    await expect(page.getByText(EARLIER_REVIEWED)).toBeVisible({ timeout: 60_000 });
    const id = new URLSearchParams(new URL(page.url()).hash.slice(1)).get("game")!;
    const stored = async () => ((await storedBoard(page, id))?.nodes ?? []).map(n => n[0]);
    const before = await stored();

    await holdNewWorkers(page);
    await page.getByRole("button", { name: "Review again" }).click();
    await expect.poll(() => waiting(page), { message: "the new analysis waits for the rules", timeout: 60_000 })
      .toBeGreaterThan(0);
    const first = await playFromStart(page, play[0]);
    await expect.poll(stored, { message: "the old board keeps its move" })
      .toEqual(expect.arrayContaining([...before, first]));

    await release(page);
    // The new review is on screen: the line under its progress says why the game is reviewed again
    await expect(page.getByText(/, so the engine reviews the game again\.$/).first()).toBeVisible({ timeout: 120_000 });
    expect(await paths(page)).toContain(first);
    const second = await playFromStart(page, play[1]);
    await expect.poll(stored, { message: "the new review keeps both moves" })
      .toEqual(expect.arrayContaining([...before, first, second]));
  });
}
