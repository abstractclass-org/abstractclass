// The layout test's game (tests/fixtures/hedgefund-review.json) for the browser tests of learning from mistakes
// (docs/design/35-learning-from-mistakes.md). Its one Blunder is Blue's turn 7, G10-J13 H13-L14, from the position
// after 11 edges, and Red has no Mistake. A test can change the results of the game's positions, and give results to
// the positions of the player's tries, so that a verdict comes with the engine off. Such numbers are made up.
import { readFileSync } from "node:fs";
import { expect, type Page } from "@playwright/test";
import { analysisKey, readAnalysisKey } from "../../../packages/analysis/src/cache.ts";
import { edgeName } from "../src/lib/engine/notation.ts";
import { parseRecord } from "../src/lib/game/record.ts";
import type { ReviewFileInput } from "./review-file.ts";

export const FIXTURE = "tests/fixtures/hedgefund-review.json";
type Edge = Parameters<typeof edgeName>[0];
interface Stored { blueWin: number; visits: number; candidates?: { edge: Edge; line?: Edge[] }[]; ownership?: number[] }
interface File { record: string; branches: unknown; analyses: [string, Stored][] }
const read = (): File => JSON.parse(readFileSync(FIXTURE, "utf8"));
/** The game's edges by their names. */
export const MOVES = parseRecord(read().record).moves;
const main = (n: number) => MOVES.slice(0, n).join(" ");
const isAt = (key: string, moves: string) => readAnalysisKey(key).moves === moves;

/** Where the Blunder starts, by the edges before it, and tries of it that the rules allow: each a whole turn. */
export const BLUNDER = 11;
export const GOOD_TRY = ["D9-G6", "G9-H12"], BAD_TRY = ["G10-H12", "D9-G6"], GAME_TURN = MOVES.slice(BLUNDER, BLUNDER + 2);

/** The engine's best turn at the game's position after `n` edges, from its stored result. */
export function bestTurn(n: number): string[] {
  const [, value] = read().analyses.find(([key, v]) => isAt(key, main(n)) && v.candidates)!;
  return value.candidates![0].line!.slice(0, 2).map(edgeName);
}
/** The edges of the best turn at `n` that the game never plays: the page can show them only as the answer. */
export const answerAt = (n: number) => bestTurn(n).filter(e => !MOVES.includes(e));

/** The fixture's review file. `wins`: Blue's win chance at the game's positions, by their number of edges. `tries`:
 *  Blue's win chance after a turn from a position, each with a result of the review's depth, or of `visits` visits.
 *  `branches`: the variations that the browser kept, each move evaluated where `judged` says so. `drop`: the game's
 *  positions with no result, so that the review is not done. `first`: the edge of a candidate that becomes the first
 *  choice at a position, by its number of edges: the engine's best turn there is then another one. `maps`: the results
 *  have their maps, as those of an older review do not. */
export function learnFile({ wins = {}, tries = [], branches = [], judged = false, drop = [], first = {}, maps = true }: {
  wins?: Record<number, number>; tries?: { from: number; turn: string[]; blueWin: number; visits?: number }[];
  branches?: string[][]; judged?: boolean; drop?: number[]; first?: Record<number, string>; maps?: boolean;
} = {}): ReviewFileInput {
  const file = read();
  if (!maps) for (const [, value] of file.analyses) delete value.ownership;
  for (const [n, name] of Object.entries(first))
    for (const [key, value] of file.analyses) if (isAt(key, main(Number(n)))) value.candidates?.sort((a, b) => Number(edgeName(b.edge) === name) - Number(edgeName(a.edge) === name));
  file.analyses = file.analyses.filter(([key]) => !drop.some(n => isAt(key, main(n))));
  for (const [n, blueWin] of Object.entries(wins))
    for (const [key, value] of file.analyses) if (value.candidates && isAt(key, main(Number(n)))) value.blueWin = blueWin;
  for (const { from, turn, blueWin, visits: reached } of tries) {
    const [key, value] = file.analyses.find(([k, v]) => isAt(k, main(from + 2)) && v.candidates)!, { search, model, visits, shape } = readAnalysisKey(key);
    const moves = [...MOVES.slice(0, from), ...turn];
    file.analyses.push([analysisKey(search, model, moves, visits, shape), { ...value, blueWin, visits: reached ?? value.visits, ownership: undefined }]);
  }
  const nodes = [...new Set(branches.flatMap(line => line.map((_, k) => line.slice(0, k + 1).join(" "))))].filter(k => k !== main(k.split(" ").length));
  if (nodes.length) file.branches = { version: 2, nodes: nodes.map((key, k) => (judged ? [key, k, 1] : [key, k])) };
  return { name: "learn-review.json", mimeType: "application/json", buffer: Buffer.from(JSON.stringify(file)) };
}

export const board = (page: Page) => page.locator("svg[aria-label='Enclosure board']");
export const card = (page: Page) => page.locator("[data-learn]");
/** The card's text, and one of its buttons by its whole name. */
export const text = (page: Page) => card(page).getByRole("status");
export const button = (page: Page, name: string) => card(page).getByRole("button", { name, exact: true });
/** The line that says where the review's board is, beside its step buttons. */
export const status = (page: Page) => page.locator(".step-dock p").first();
/** The state of the card (learn.ts, LearnStep), once it is `step`. */
export const cardIs = (page: Page, step: string, timeout = 10_000) => expect(card(page)).toHaveAttribute("data-learn", step, { timeout });
/** Opens the mode from the Report on a side's mistakes. */
export async function openLearn(page: Page, side = "Blue") {
  const button = page.getByRole("button", { name: `Learn from ${side}'s mistakes` });
  await expect(button).toBeEnabled({ timeout: 60_000 });
  await button.click();
}
/** Plays edges on the board as a player does: a click on each end. */
export async function playEdges(page: Page, edges: string[]) {
  for (const edge of edges) {
    const before = await page.locator("[data-learn] [role=status]").textContent();
    for (const point of edge.split("-")) await board(page).locator(`circle.hit[aria-label='${point}']`).click(); // once the rules have come
    await expect(page.locator("[data-learn] [role=status]")).not.toHaveText(before ?? "");
  }
}
