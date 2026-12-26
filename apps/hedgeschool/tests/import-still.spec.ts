// The import page of Cyanotype and of Mistak stands still on a first visit with a tool's game: while the engine checks
// the record, the page ends with its line for the check, and "The record" and the footer come with the two choices
// ("Review the game", "Analyze on the board": packages/import/src/importPhase.ts). So each shows once, at its last
// place, and never moves. Hedge School's import page checks no record before its choice, and has no footer.
//
// Each case holds the engine's files until the page has painted its line for the check, as on a slow first visit. It
// reads the top of each part in every frame: the browser's layout shift alone is small in a tall or wide window, also
// when the parts jump, and a slow engine divides one load's jumps into two windows of it. With the consent card
// answered, the case reads the layout shift too. With the card open, that number also counts the empty room that the
// page keeps for the card at its end (site.css, `#page::after`), which no visitor sees, so the case leaves it out.
// Mistak's game is a long one, with long names. No case rests on a move that an engine chooses.
// Run: npm run test:layout -- --project=chromium tests/import-still.spec.ts, with CYANOTYPE_BASE_URL and
// MISTAK_BASE_URL.
import { expect, test, type Page } from "./page-log.ts";
import { BOOKMARK_VERSION } from "../../../packages/import/src/bookmarklet.ts";
import { declineGames } from "./cyanotype-consent.ts";
import { noReview, toolLink } from "./cyanotype-review.ts";
import { declineMistakGames } from "./mistak-consent.ts";
import { MISTAK, NO_MISTAK, atMistak } from "./mistak-review.ts";

/** A made-up game of 124 moves on 6x6, with no road and no end: a flat of each player walks along its own edge row, and
 *  now and then each player places a flat between them (the rules end a game with no new piece for too long). */
function longGame(): string {
  const walk = (row: number, columns: string) => {
    const there = [...columns].slice(0, -1).map(c => `${c}${row}>`), back = [...columns].slice(1).reverse().map(c => `${c}${row}<`);
    return [...there, ...back];
  };
  const white = walk(1, "abcdef"), black = walk(6, "abcde");
  const placed = [["c3", "d4"], ["e3", "b4"], ["b2", "f2"], ["d2", "d5"], ["c5", "a5"], ["e5", "f3"]];
  const turns = ["a3 f4", "a1 a6"];
  for (let i = 0; turns.length < 62;) {
    if (turns.length % 9 === 1) { const flats = placed.shift(); if (flats) { turns.push(flats.join(" ")); continue; } }
    turns.push(`${white[i % white.length]} ${black[i % black.length]}`);
    i++;
  }
  return '[Player1 "Bartholomew_the_Patient_1"]\n[Player2 "Wilhelmina_of_the_Endgame"]\n[Size "6"]\n[Komi "2"]\n\n'
    + `${turns.map((turn, i) => `${i + 1}. ${turn}`).join(" ")} *\n`;
}
const mistakLink = () => atMistak(`/import#${new URLSearchParams({ tool: "bookmarklet", v: String(BOOKMARK_VERSION),
  site: "playtak.com", at: "60", record: longGame() })}`);

const SITES = [
  { name: "Cyanotype", link: () => toolLink({ at: 20 }), decline: declineGames, game: "39 moves.", skip: noReview },
  { name: "Mistak", link: mistakLink, decline: declineMistakGames, game: "124 moves.",
    skip: async () => (MISTAK ? "" : NO_MISTAK) },
];
const WINDOWS = [
  { name: "a phone", use: { viewport: { width: 390, height: 760 }, hasTouch: true, isMobile: true } },
  { name: "a desktop window", use: { viewport: { width: 1376, height: 900 } } },
];

/** What a load gave: each top that a part had, in order, and the page's layout shift (all its shifts together). */
interface Seen { footer: number[]; record: number[]; shift: number }
/** Reads the parts' tops in every frame from the page's start, and its layout shifts. */
const watchParts = (page: Page) => page.addInitScript(() => {
  const seen: Seen = { footer: [], record: [], shift: 0 };
  Object.assign(window, { seenParts: seen });
  const read = (tops: number[], selector: string) => {
    const part = document.querySelector(selector);
    const top = part && Math.round(part.getBoundingClientRect().top);
    if (top !== null && top !== tops.at(-1)) tops.push(top);
  };
  const frame = () => {
    read(seen.footer, "footer");
    read(seen.record, "main details");
    requestAnimationFrame(frame);
  };
  requestAnimationFrame(frame);
  new PerformanceObserver(list => {
    for (const e of list.getEntries() as (PerformanceEntry & { value: number })[]) seen.shift += e.value;
  }).observe({ type: "layout-shift", buffered: true });
});
/** Waits until the browser has painted two more frames. */
const painted = (page: Page) => page.evaluate(() =>
  new Promise<void>(done => requestAnimationFrame(() => requestAnimationFrame(() => setTimeout(done)))));

for (const site of SITES) for (const window of WINDOWS) test.describe(`${site.name} in ${window.name}`, () => {
  test.use(window.use);
  test.beforeEach(async ({ page }) => {
    const skip = await site.skip(page);
    test.skip(!!skip, skip);
  });

  for (const card of ["answered", "open"]) test(`the consent card ${card}: nothing jumps when a tool's game comes`, async ({ page, context }) => {
    if (card === "answered") await site.decline(context);
    let release!: () => void;
    const released = new Promise<void>(resolve => (release = resolve));
    await page.route(/^https?:\/\/[^/]+\/engine\//, async route => { await released; await route.continue(); });
    await watchParts(page);
    await page.goto(site.link());
    await expect(page.getByText("The engine examines the moves of the game…")).toBeVisible({ timeout: 60_000 });
    await expect(page.getByText(site.game)).toBeVisible();
    if (card === "open") await expect(page.locator("div.fixed[role=region]")).toBeVisible({ timeout: 60_000 });
    await painted(page);
    release();
    await expect(page.getByRole("button", { name: "Analyze on the board" })).toBeVisible({ timeout: 120_000 });
    await expect(page.getByRole("contentinfo")).toBeVisible();
    await painted(page);
    const { footer, record, shift } = await page.evaluate(() => (window as unknown as { seenParts: Seen }).seenParts);
    expect(record, "each top of The record").toHaveLength(1);
    expect(footer, "each top of the footer").toHaveLength(1);
    if (card === "answered") expect(shift, "the layout shift").toBeLessThan(0.1);
  });
});
