// The Review tab's "Load a review file", for the browser tests that open a game from its file, and a review file as an
// earlier engine's review, which opens as a review snapshot. And a finished review with a kept variation on each site
// (openWithVariation), and a kept line on Openings (keepOpenings), for the cases of kept variations: unread-line.spec.ts,
// not-kept-note.spec.ts, kept-later.spec.ts and kept-lines-failure.spec.ts.
import { readFileSync } from "node:fs";
import { expect, type BrowserContext, type Locator, type Page } from "@playwright/test";
import { MAP_PREFIX, analysisKey, readAnalysisKey } from "../../../packages/analysis/src/cache.ts";
import type { KeptBoard } from "../../../packages/analysis/src/kept.ts";
import { keepBefore } from "./keep-before.ts";
import { keepBoard } from "./keep-board.ts";
import { OPENINGS_ID } from "../src/lib/game/store.ts";
import { CONSENT_KEY, DISPLAY_KEY, ENGINE_KEY } from "../src/lib/keys.ts";
import { declineGames } from "./cyanotype-consent.ts";
import { STORED, noReview, reviewStoredFile } from "./cyanotype-review.ts";
import { declineMistakGames } from "./mistak-consent.ts";
import { MISTAK, MISTAK_REVIEW, NO_MISTAK, openMistakReview } from "./mistak-review.ts";

/** The Review tab's file input. */
export const fileInput = (page: Page) => page.locator('input[type="file"][accept*="json"]');

/** A review file: its path, or a file that a test makes (its name, type and contents). */
export type ReviewFileInput = string | { name: string; mimeType: string; buffer: Buffer };

/** A file that a test makes, named `name`, with the JSON text `text`. */
export const asFile = (name: string, text: string) =>
  ({ name, mimeType: "application/json", buffer: Buffer.from(text) });

/** Gives `file` to the page's file input `input`. It waits for the input up to `bound` ms, 60 s when left out, and then
 *  fails with an error that names the input: a page whose code does not load ends there, not at the test's own limit. */
export const chooseFile = (input: Locator, file: ReviewFileInput, bound = 60_000) =>
  input.setInputFiles(file, { timeout: bound });

/** Chooses the review file `file` in the Review tab, once the tab has opened (ReviewTab.svelte, `data-ready`). The
 *  page stores the game, names it in the address, then reloads to review it. `bound`: chooseFile's. */
export async function loadReviewFile(page: Page, file: ReviewFileInput, bound?: number) {
  await chooseFile(fileInput(page).and(page.locator("[data-ready]")), file, bound);
}

/** What openReviewFile does before and after the file's load. Each setting that it gives is kept before each load of
 *  the page (keepBefore), and a setting that it leaves out stays as it is: `engine`, the engine's settings
 *  (src/lib/analysis/engineSettings.ts), `display`, the review's display settings (src/lib/review/display.ts), and
 *  `consent`, the consent's answer (src/lib/analytics.svelte.ts). `ready`: the longest wait, in ms, for the review to
 *  be ready (main.review with no aria-busy), or false for no wait. Its default is 120 s. */
type OpenReview = { engine?: object; display?: object; consent?: object; ready?: number | false };

/** Opens the review file `file` on Hedge School: keeps the settings that it is given, opens the Review tab, chooses
 *  the file (loadReviewFile) and waits up to 60 s until the page names its game in the address. The tab then loads
 *  again to review the game, and the call waits until the review is ready, as `ready` says. */
export async function openReviewFile(page: Page, file: ReviewFileInput,
                                     { engine, display, consent, ready = 120_000 }: OpenReview = {}) {
  if (engine) await keepBefore(page, ENGINE_KEY, engine);
  if (display) await keepBefore(page, DISPLAY_KEY, display);
  if (consent) await keepBefore(page, CONSENT_KEY, consent);
  await page.goto("/review");
  await loadReviewFile(page, file);
  await page.waitForURL(/#game=/, { timeout: 60_000 });
  if (ready !== false) await expect(page.locator("main.review")).not.toHaveAttribute("aria-busy", { timeout: ready });
}

/** The review file at `path` with one variation, the single move `move` from the start. */
function withVariation(path: string, move: string): ReviewFileInput {
  const file = JSON.parse(readFileSync(path, "utf8"));
  file.branches = { version: 2, nodes: [[move, 0]] };
  return asFile("review.json", JSON.stringify(file));
}

/** Opens a finished review with a kept variation on each site, whose results are in the store, with the engine off and
 *  the consent answered. `move`: the variation, a single move from the start. Mistak's stored review has variations of
 *  its own. Answers why the case cannot run, or "". */
export const openWithVariation = {
  async hedgeschool(page: Page, _: BrowserContext, move = "D10-F13") {
    await openReviewFile(page, withVariation("tests/fixtures/hedgefund-review.json", move),
                         { engine: { on: false, gpu: "off" }, consent: { games: "denied" } });
    return "";
  },
  async cyanotype(page: Page, context: BrowserContext, move = "1@-13,-1") {
    const skip = await noReview(page);
    if (skip) return skip;
    await declineGames(context);
    await reviewStoredFile(page, withVariation(STORED, move));
    return "";
  },
  async mistak(page: Page, context: BrowserContext) {
    if (!MISTAK) return NO_MISTAK;
    await declineMistakGames(context);
    await openMistakReview(page);
    return "";
  },
};

/** The review file that openWithVariation opens on each site, for a case that brings its game again. */
export const VARIATION_FILES: Record<keyof typeof openWithVariation, () => ReviewFileInput> = {
  hedgeschool: () => withVariation("tests/fixtures/hedgefund-review.json", "D10-F13"),
  cyanotype: () => withVariation(STORED, "1@-13,-1"),
  mistak: () => MISTAK_REVIEW,
};

/** The three sites, each with its key in openWithVariation and in PLAYS (start-moves.ts). */
export const REVIEW_SITES = [["Hedge School", "hedgeschool"], ["Cyanotype", "cyanotype"], ["Mistak", "mistak"]] as const;

/** The game that the review on screen shows, by its id in the store. */
export const gameShown = (page: Page) => new URLSearchParams(new URL(page.url()).hash.slice(1)).get("game")!;

/** Keeps `kept` as the player's board on Hedge School's Openings, with the engine off and the consent answered, and leaves
 *  the page on About. Answers why the case cannot run, or "". */
export async function keepOpenings(page: Page, kept: KeptBoard) {
  await keepBefore(page, CONSENT_KEY, { games: "denied" });
  await keepBefore(page, ENGINE_KEY, { on: false, gpu: "off" });
  await page.goto("/about");
  if (!(await page.locator('header a[href="/openings"]').count())) return "a build without Openings";
  await keepBoard(page, kept, undefined, OPENINGS_ID);
  return "";
}

/** The search of an earlier engine: not the site's. A review snapshot of an earlier engine leaves it out. */
const EARLIER_SEARCH = "earlier-search";

/** The review file at `path` as a review by an earlier engine: its review names a CPU module that no site ships,
 *  and its results are of the search EARLIER_SEARCH. The import then keeps the file's review as an earlier engine's
 *  (src/lib/game/reviewFile.ts, importReview), and the review opens as a review snapshot (design 20). `named`: the
 *  review names that search, else it names none, not its own either, as an older file's does. `keep`: the results that
 *  stay, by the number of edges of their position (all by default). `maps`: the results keep their maps (true by
 *  default). */
export function earlierReview(path: string, { named = true, keep = () => true, maps = true }:
                                { named?: boolean; keep?: (edges: number) => boolean; maps?: boolean } = {}): ReviewFileInput {
  const file = JSON.parse(readFileSync(path, "utf8"));
  // JSON leaves out undefined, here and in the results
  file.review = { ...file.review, module: "0".repeat(64), search: named ? EARLIER_SEARCH : undefined };
  file.analyses = file.analyses.flatMap(([key, value]: [string, Record<string, unknown>]) => {
    const result = readAnalysisKey(key), moves = result.moves ? result.moves.split(" ") : [];
    if (!keep(moves.length)) return [];
    const earlier = analysisKey(EARLIER_SEARCH, result.model, moves, result.visits, result.shape);
    return [[(result.map ? MAP_PREFIX : "") + earlier, maps ? value : { ...value, ownership: undefined }]];
  });
  return asFile("earlier-review.json", JSON.stringify(file));
}

/** The review snapshot's line for such a review (design 20). */
export const EARLIER_REVIEWED = /^Reviewed on .+ with an earlier version of the engine\.$/;
