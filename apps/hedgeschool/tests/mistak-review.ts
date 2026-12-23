// Mistak's review (its design 34, "The review") for the browser tests, on its preview (MISTAK_BASE_URL): the stored
// review of the 5x5 test game (apps/mistak/src/lib/review/fixtures/test-game.ptn, 15 moves), reviewed with the
// engine's test network on the CPU and exported as a review file (tests/fixtures/mistak-review.json), with a variation
// of two moves at the game's 14th move, Black's. The tests load it in the Review tab with the engine off, so nothing
// searches: the review shows the file's results. A case of the searches gives other engine settings (openMistakReview).
import { readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { expect, type Page } from "@playwright/test";
import { analysisKey, readAnalysisKey } from "../../../packages/analysis/src/cache.ts";
import { toAnalysis } from "../../../packages/analysis/src/reply.ts";
import { modelOf, moduleOf, type Manifest } from "../../../packages/engine/src/client.ts";
import { ENGINE_KEY } from "../../mistak/src/lib/site.ts";
import { keepBefore } from "./keep-before.ts";
import { fileInput, loadReviewFile, type ReviewFileInput } from "./review-file.ts";

export const MISTAK = process.env.MISTAK_BASE_URL;
export const NO_MISTAK = "MISTAK_BASE_URL gives no Mistak preview";
/** The stored review, and the test game's record as the site keeps it. */
export const MISTAK_REVIEW = "tests/fixtures/mistak-review.json";
export const TEST_GAME = "../mistak/src/lib/review/fixtures/test-game.ptn";

/** An address on Mistak's preview. */
export const atMistak = (path: string) => new URL(path, MISTAK).href;

/** A record of three moves for the Analysis board, on the 5x5 board. */
export const THREE_MOVES = '[Size "5"]\n\n1. a1 e5\n2. c3 *\n';

/** The stored review: its record, its variations, what the review ran with, and its results. */
export interface StoredReview {
  record: string;
  branches: unknown;
  review: { model: string; network: string; visits: number; search: string };
  analyses: [string, unknown][];
}
export const readMistakReview = (): StoredReview => JSON.parse(readFileSync(MISTAK_REVIEW, "utf8"));
/** Mistak's engine lock: its engine files, which the mark of the removal of earlier results names (cache.ts), and its
 *  one network. */
export const MISTAK_LOCK = JSON.parse(readFileSync(new URL("../../mistak/engine.lock.json", import.meta.url), "utf8")) as
  { artifacts: { id: string; kind: string; sha256: string; displayName?: string }[] };

/** The threat's note in the engine header, and the warning triangles of its line on Mistak's board. */
export const threatNote = (page: Page) => page.locator('p[role="status"]').filter({ hasText: /threat/i });
export const threatTriangles = (page: Page) => page.locator("svg polygon.triangle");

/** The stored review with the threat at the position after the game's first `ply` moves (Mistak's design 34, "The
 *  threat"), written to a file of this test process in the system's temporary folder, so that earlierReview opens it
 *  as a review snapshot. The threat is the engine's search of the position after the move `pass` there, to the
 *  review's visits, as the review searches it: on Takumi's CPU module in Node from Mistak's static/engine (npm run
 *  engine), with the review's network. Its result is stored as the review's other results are, under its key. */
export async function withStoredThreat(ply: number): Promise<string> {
  const path = join(tmpdir(), `mistak-threat-${ply}-${process.pid}.json`);
  const file = readMistakReview();
  const { review } = file;
  const own = file.analyses.map(([key]) => readAnalysisKey(key)).find(k => !k.map && k.visits === review.visits
    && k.moves.split(" ").length === ply + 2);
  const parts = own?.moves.match(/^@(\S+) komi=(\S+)((?: \S+)*)$/);
  if (!own || !parts) throw new Error(`${MISTAK_REVIEW} has no result at ${review.visits} visits after ${ply} moves`);
  const moves = parts[3].trim().split(" ").filter(Boolean);
  const { nodeEngine } = await import("../../../packages/engine/src/node-engine.mjs");
  const { call } = await nodeEngine(fileURLToPath(new URL("../../mistak", import.meta.url)), { network: review.network });
  let reply = call({ id: "a", position: parts[1].replace(/_/g, " "), komi: Number(parts[2]), moves: [...moves, "pass"],
                     maxVisits: review.visits, includePVVisits: true, includeOwnership: true });
  for (let n = 0; reply.isDuringSearch && n < 1000; n++) reply = call({ id: "a", action: "continue" });
  if (reply.error || reply.isDuringSearch) throw new Error(`the threat's search after ${ply} moves: ${reply.error}`);
  // A search to the review's visits, as a stored result is: the visits that the review reads it at
  const names = { equal: (a: string, b: string) => a === b, moveName: (m: string | null) => m ?? "pass",
                  parseMove: (n: string) => n };
  const threat = { ...toAnalysis(names, reply), visits: review.visits };
  file.analyses.push([analysisKey(own.search, own.model, [...own.moves.split(" "), "pass"], review.visits, own.shape),
                      threat]);
  writeFileSync(path, JSON.stringify(file));
  return path;
}

/** A made-up review file of a long game, 260 moves, whose record is too long for a link to PTN Ninja with the engine's
 *  notes (Mistak's ptnNinja.ts, MAX_LINK). Each player's flat goes to and fro, and two placements after each 40 moves
 *  keep off the draw by 50 moves without one. It holds a result at each position, with a line of 16 moves as the
 *  engine's are, a Blunder at White's fifth move, where b2 was best, and a variation there. */
export function longMistakReview(): Exclude<ReviewFileInput, string> {
  const file = readMistakReview(), { review } = file, BLUNDER = 8;
  const moves = ["a1", "e5", "c3", "a3"], placed = ["e1", "b5", "c1", "c5", "b1", "d5", "d1", "e3",
                                                      "e2", "e4", "d2", "b4"];
  for (let round = 1; moves.length < 260; round++) {
    moves.push("c3>", "a3+", "d3<", "a4-");
    if (round % 10 === 0) moves.push(...placed.splice(0, 2));
  }
  moves.length = 260;
  const own = file.analyses.map(([key]) => readAnalysisKey(key)).find(k => !k.map && k.visits === review.visits)!;
  const start = own.moves.split(" ").slice(0, 2); // the board's start and the komi
  // Squares by a fixed generator, which pack as badly as an engine's lines do
  let seed = 1;
  const pick = () => (seed = (seed * 48271) % 2147483647) % 5;
  const square = () => "abcde"[pick()] + (1 + pick());
  const result = (n: number, visits: number) => {
    const blueWin = n > BLUNDER ? 0.1 : 0.5, edge = n === BLUNDER ? "b2" : moves[n] ?? "b2";
    const line = [edge, ...Array.from({ length: 15 }, square)];
    return { blueWin, visits, lead: 0, margin: 0, spread: 2, draw: 0.1,
             candidates: [{ edge, visits: visits - 1, blueWin, lead: 0, margin: 0, prior: 0.5, draw: 0.1, line,
                            lineVisits: line.map((_, i) => visits - 1 - i) }] };
  };
  const analyses = Array.from({ length: moves.length + 1 }, (_, n) => [32, review.visits].map(visits =>
    [analysisKey(own.search, own.model, [...start, ...moves.slice(0, n)], visits, own.shape),
     result(n, visits)])).flat();
  const rows = Array.from({ length: moves.length / 2 }, (_, i) => `${i + 1}. ${moves[2 * i]} ${moves[2 * i + 1]}`);
  const tags = ['[Player1 "Alice"]', '[Player2 "Bob"]', '[PlayTakID "123"]', '[Size "5"]', '[Komi "2"]'];
  const record = `${tags.join("\n")}\n\n${rows.join("\n")}\n`;
  const branches = { version: 2, nodes: [[[...moves.slice(0, BLUNDER), "b2"].join(" "), 0]] };
  return { name: "long-review.json", mimeType: "application/json",
           buffer: Buffer.from(JSON.stringify({ ...file, record, branches, analyses })) };
}

/** Whether checkStored has passed: the preview and the stored review do not change while the tests run. */
let storedChecked = false;

/** Fails when the preview's engine is not the one that made the stored review: its network's file and its search. */
async function checkStored(page: Page) {
  if (storedChecked) return;
  const { review } = readMistakReview();
  const manifest: Manifest = await page.request.get(atMistak("/engine/manifest.json")).then(r => r.json());
  if (modelOf(manifest, review.network)?.sha256 !== review.model || moduleOf(manifest)?.search !== review.search)
    throw new Error(`${MISTAK_REVIEW} holds the results of the search ${review.search} with the network ` +
      `${review.network}, and Mistak's preview serves another engine: review the test game again and export it`);
  storedChecked = true;
}

/** Opens a review file in Mistak's Review tab (MISTAK_BASE_URL's /review) and waits until the review is done: by
 *  default the stored review, tests/fixtures/mistak-review.json (its test game, 15 moves, with its results). The
 *  settings: the engine off and the GPU off (keepEngineOff), so the page shows the file's results and searches
 *  nothing. `engine` gives other engine settings: with the engine on, a position with a stored result takes it, and
 *  the engine searches the others. It first checks that the preview serves the file's search and network
 *  (checkStored). Each page that opens next in `page` counts what it asks of the engine's workers (expectNoSearch).
 *  Other specs use it too (abscls-vgrk). */
export async function openMistakReview(page: Page, file: ReviewFileInput = MISTAK_REVIEW, engine: object = ENGINE_OFF) {
  await checkStored(page);
  await keepEngineAt(page, engine);
  await page.goto(atMistak("/review"));
  await loadReviewFile(page, file);
  await page.waitForURL(/#game=/, { timeout: 60_000 });
  await expect(page.locator("main.review")).not.toHaveAttribute("aria-busy", { timeout: 120_000 });
  await expect(page.getByText(/^Review done|^Reviewed on /)).toBeVisible({ timeout: 120_000 });
}

/** The engine off, and the GPU off too. */
const ENGINE_OFF = { on: false, gpu: "off" };

/** Keeps Mistak's engine off (the GPU off too) before each load of the page, and counts what each page asks of the
 *  engine's workers (expectNoSearch). */
export const keepEngineOff = (page: Page) => keepEngineAt(page, ENGINE_OFF);

/** Keeps Mistak's engine settings `settings` before each load of the page, and counts what each page asks of the
 *  engine's workers (expectNoSearch). */
export async function keepEngineAt(page: Page, settings: object) {
  await page.addInitScript(countEngineWork);
  await keepBefore(page, ENGINE_KEY, settings);
}

/** Opens the Review tab and waits until the page has chosen it (ReviewHome.svelte, `data-ready`): its code then
 *  reads a chosen file and listens to the address. */
export async function reviewTab(page: Page) {
  await page.goto(atMistak("/review"));
  await expect(fileInput(page).and(page.locator("[data-ready]"))).toBeAttached({ timeout: 60_000 });
}

/** The move list once it holds still: each move's text and title. */
export async function moveList(page: Page): Promise<string[]> {
  let list = "";
  await expect.poll(async () => {
    const now = JSON.stringify(await page.locator("button[data-path]").evaluateAll(buttons =>
      buttons.map(b => `${b.textContent?.trim()} | ${b.getAttribute("title") ?? ""}`)));
    const still = now === list && now !== "[]";
    list = now;
    return still;
  }, { intervals: [1_000], timeout: 60_000 }).toBe(true);
  return JSON.parse(list) as string[];
}

/** Chooses the entry `entry` of the page's first Export menu. */
export async function choose(page: Page, entry: RegExp) {
  await page.getByRole("button", { name: "Export" }).first().click();
  await page.getByRole("menuitem", { name: entry }).click();
}

/** Chooses the entry `entry` of the page's first Export menu, and answers the file that it saves: its name and text. */
export async function savedExport(page: Page, entry: RegExp): Promise<{ name: string; text: string }> {
  const [file] = await Promise.all([page.waitForEvent("download"), choose(page, entry)]);
  return { name: file.suggestedFilename(), text: readFileSync((await file.path())!, "utf8") };
}

/** What a page asks of the engine's workers since it opened: every message, and the searches among them. */
type EngineWork = { messages: number; searches: number };
/** Counts what the page asks of the engine's workers. A search is a message `search`, or a `call` whose request is an
 *  analysis (packages/engine/src/client.ts, analyse). As cyanotype-review.ts counts it. */
function countEngineWork() {
  const work: EngineWork = { messages: 0, searches: 0 };
  (window as unknown as { engineWork: EngineWork }).engineWork = work;
  const post = Worker.prototype.postMessage as (this: Worker, ...args: unknown[]) => void;
  Worker.prototype.postMessage = function (this: Worker, ...args: unknown[]) {
    const { type, request } = (args[0] ?? {}) as { type?: string; request?: { id?: string } };
    work.messages++;
    if (type === "search" || (type === "call" && request?.id === "a")) work.searches++;
    post.apply(this, args);
  };
}
/** Fails when the page asked the engine for a search since it opened, or when the count saw no message to the
 *  engine's workers (then the count does not work). */
export async function expectNoSearch(page: Page) {
  const work = await page.evaluate(() => (window as unknown as { engineWork?: EngineWork }).engineWork);
  expect(work?.messages ?? 0, "the messages to the engine's workers that the count saw").toBeGreaterThan(0);
  expect(work?.searches, "the searches that the page asked of the engine").toBe(0);
}
