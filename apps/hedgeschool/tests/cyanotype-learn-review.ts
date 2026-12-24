// The stored reviews of Cyanotype for the browser tests of learning from mistakes there (docs/design/
// 35-learning-from-mistakes.md, item 7), as learn-review.ts gives Hedge School's. A test can change the results of the
// game's positions, and give results to the positions of the player's tries, so that a verdict comes with the engine off.
// Such numbers and lines are made up. A move plays on the board as a player plays it: a click on a cell of the
// blueprint, then on the place.
import { readFileSync } from "node:fs";
import { expect, type Page } from "@playwright/test";
import { analysisKey, readAnalysisKey } from "../../../packages/analysis/src/cache.ts";
import { parseRecord } from "../../cyanotype/src/lib/game/record.ts";
import { moveName, parseMove, type HandCell, type Move } from "../../cyanotype/src/lib/game/notation.ts";
import { center } from "../../cyanotype/src/lib/board/hex.ts";
import { STORED, TEST_GAME, TURNS, WHOLE_STORED, readStored, testRecord } from "./cyanotype-fixture.ts";
import { field, hexSpot } from "./cyanotype-notes.ts";
import type { ReviewFileInput } from "./review-file.ts";

interface Stored { blueWin: number; visits: number; candidates?: { edge: Move; line?: Move[] }[]; ownership?: number[] }
const TWIN_GAME = "stampduty-twin-turn.txt";
/** The games: the review's test game to turn 20, the whole of it, and the short game with a twin. */
const GAMES = {
  stored: { file: STORED, turns: TURNS, game: TEST_GAME },
  whole: { file: WHOLE_STORED, turns: Infinity, game: TEST_GAME },
  twin: { file: "tests/fixtures/cyanotype-twin-turn-review.json", turns: Infinity, game: TWIN_GAME },
} as const;
export type LearnGame = keyof typeof GAMES;

/** A game's moves by their names. */
export const movesOf = (game: LearnGame = "stored") => parseRecord(testRecord(GAMES[game].turns, GAMES[game].game)).moves;

/** Blue's first Mistake of the test game, turn 13, by the number of moves before it, with turns there that the rules
 *  allow. The engine's best turn starts with an edit. */
export const EDIT_START = 23;
export const BEST = ["3:1,1>2:0,4", "2@-7,-19"], GAME_TURN = ["2@-7,-19", "3@-7,-22"];
export const GOOD_TRY = ["3:0,0>2:2,0", "2@-8,-18"], BAD_TRY = ["1:1,1>2:0,4", "2@-7,-19"], OFF_TRY = ["1:0,0>2:0,4", "2@-7,-19"];
/** The results of those tries, made up: the turn starts at 36.3%. */
export const TRIES = [{ from: EDIT_START, turn: GOOD_TRY, blueWin: 0.36 }, { from: EDIT_START, turn: BAD_TRY, blueWin: 0.2 }];

/** The results with candidates at the position after `moves`, the one with the most visits first. */
const resultsAt = (analyses: [string, Stored][], moves: string) =>
  analyses.filter(([key, v]) => v.candidates && readAnalysisKey(key).moves === moves).sort(([, a], [, b]) => b.visits - a.visits);

/** A game's stored review as a review file. `wins`: Blue's win chance at the game's positions, by their number of moves.
 *  `first`: the line that becomes the engine's first choice at a position. `tries`: Blue's win chance after a turn
 *  from a position. */
export function learnFile(name: LearnGame = "stored", { wins = {}, first = {}, tries = [] }: {
  wins?: Record<number, number>; first?: Record<number, string[]>; tries?: { from: number; turn: string[]; blueWin: number }[];
} = {}): ReviewFileInput {
  const { file, turns, game } = GAMES[name], played = movesOf(name), main = (n: number) => played.slice(0, n).join(" ");
  const analyses = structuredClone(readStored(file).analyses) as [string, Stored][];
  const at = (n: number) => resultsAt(analyses, main(n)).map(([, v]) => v);
  for (const [n, blueWin] of Object.entries(wins)) for (const v of at(Number(n))) v.blueWin = blueWin;
  for (const [n, names] of Object.entries(first)) for (const v of at(Number(n))) {
    const line = names.map(parseMove), rest = v.candidates!.filter(c => moveName(c.edge) !== names[0]);
    v.candidates = [{ ...v.candidates![0], edge: line[0], line }, ...rest];
  }
  for (const { from, turn, blueWin } of tries) {
    const [key, value] = resultsAt(analyses, main(from + 2))[0];
    const { search, model, visits, shape } = readAnalysisKey(key);
    analyses.push([analysisKey(search, model, [...played.slice(0, from), ...turn], visits, shape), { ...value, blueWin, ownership: undefined }]);
  }
  const json = { ...JSON.parse(readFileSync(STORED, "utf8")), record: testRecord(turns, game), analyses };
  return { name: "cyanotype-learn.json", mimeType: "application/json", buffer: Buffer.from(JSON.stringify(json)) };
}
/** The first choice of the game's position after `n` moves, but for the moves `not`. */
export function choiceAt(name: LearnGame, n: number, not: string[] = []): string {
  const [, value] = resultsAt(readStored(GAMES[name].file).analyses as [string, Stored][], movesOf(name).slice(0, n).join(" "))[0];
  return moveName(value.candidates!.find(c => !not.includes(moveName(c.edge)))!.edge);
}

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
