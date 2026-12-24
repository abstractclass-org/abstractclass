// The data of the browser tests of learning from mistakes on Cyanotype (docs/design/35-learning-from-mistakes.md, item
// 7), as learn-data.ts gives Hedge School's: its stored reviews. A test can change the results of the game's positions, and
// give results to the positions of the player's tries, so that a verdict comes with the engine off. Such numbers and
// lines are made up. A made-up best turn and a made-up try stand here, not in a spec:
// apps/cyanotype/src/lib/review/learnTries.test.ts asks for the verdict of each, with no browser. So this module has no
// Playwright import, and cyanotype-learn-review.ts exports it again.
import { readFileSync } from "node:fs";
import { analysisKey, readAnalysisKey } from "../../../packages/analysis/src/cache.ts";
import { parseRecord } from "../../cyanotype/src/lib/game/record.ts";
import { moveName, parseMove, type Move } from "../../cyanotype/src/lib/game/notation.ts";
import { STORED, TEST_GAME, TURNS, WHOLE_STORED, readStored, testRecord } from "./cyanotype-fixture.ts";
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
/** Made up (learnFile's `first`): the first move of the game's turn is right, and the edit `edit` goes on. */
const goesOn = (edit: string) => ({ [EDIT_START]: [GAME_TURN[0], edit], [EDIT_START + 1]: [edit] });
/** The longest hint in words. Its edit is not BAD_TRY's: that try would be the best turn in the other order. */
export const FIRST_MOVE_RIGHT = goesOn("1:1,1>2:1,3");
/** The ring on a cell of blueprint 1. No test plays BAD_TRY here: it is this best turn in the other order. */
export const RING_ON_1 = goesOn("1:1,1>2:0,4");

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
  const json = { ...JSON.parse(readFileSync(new URL(`../${STORED}`, import.meta.url), "utf8")), record: testRecord(turns, game), analyses };
  return { name: "cyanotype-learn.json", mimeType: "application/json", buffer: Buffer.from(JSON.stringify(json)) };
}
/** The first choice of the game's position after `n` moves, but for the moves `not`. */
export function choiceAt(name: LearnGame, n: number, not: string[] = []): string {
  const [, value] = resultsAt(readStored(GAMES[name].file).analyses as [string, Stored][], movesOf(name).slice(0, n).join(" "))[0];
  return moveName(value.candidates!.find(c => !not.includes(moveName(c.edge)))!.edge);
}

// The rules' scores after the two orders of a turn (describe_game): 1847 to 1988 both times at Blue's turn 41. At Red's
// turn 40, 1635 to 1887 in the engine's order and 1635 to 1890 in the other: a capture scores the stars on the board. The
// last case has the two orders turned round (made up), so that the engine's order is the one with 1890. The two orders
// are one turn all the same (item 7).
const TURN_40 = ["3@-1,6", "2@-27,-1"], START_40 = 2 * 40 - 3;
/** Best turns of the whole game, each by its side and its turn: a test plays the two moves in the other order. */
export const TWO_ORDERS: { side: "Blue" | "Red"; turn: number; best: string[]; points: string; first?: Record<number, string[]> }[] = [
  { side: "Blue", turn: 41, best: ["2@-29,2", "2@-1,6"], points: "as many" },
  { side: "Red", turn: 40, best: TURN_40, points: "more" },
  { side: "Red", turn: 40, best: TURN_40.toReversed(), points: "fewer",
    first: { [START_40]: TURN_40.toReversed(), [START_40 + 1]: TURN_40.slice(0, 1) } },
];
/** A bad try at Red's turn 18 of the whole game, with its made-up result. */
export const RED_START = 2 * 18 - 3, RED_BAD_TRY = ["3:-1,1>2:-2,4", "2@6,-26"];
export const RED_TRIES = [{ from: RED_START, turn: RED_BAD_TRY, blueWin: 0.99 }];

/** The best turn under another name, at Blue's turn 7 of the game with a twin. The game's 1:0,2>2:1,-1 gives the hand of
 *  1:0,0>2:1,-1, which the engine's line has here (made up, as is the loss). `turn`: the best turn with the game's name. */
const TWIN_START = 11, TWIN_SECOND = choiceAt("twin", TWIN_START + 1, ["2@-3,2"]);
export const TWIN = {
  start: TWIN_START, turn: ["1:0,2>2:1,-1", TWIN_SECOND],
  file: { wins: { [TWIN_START]: 0.75 }, first: { [TWIN_START]: ["1:0,0>2:1,-1", TWIN_SECOND], [TWIN_START + 1]: [TWIN_SECOND] } },
};
