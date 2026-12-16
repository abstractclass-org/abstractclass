// A practice game against Takumi as the site stores it (docs/design/34-tak-site.md, "Practice against Takumi"; Hedge
// School's design 25): the stored game and its check are the practice's (@abstractclass/practice/stored.ts). Mistak's
// part is Tak's: a move's name as the bot and the rules write it (game/notation.ts, the short form), the players'
// words White and Black, the komi in half flats within its size's limit (game/komi.ts), and a record's moves, which the
// server keeps beside the game (functions/api/practice-games.ts). The sender and the Function take the same object
// (TAK), so that the two cannot differ. The server's bundle takes this module, the shared one and game/komi.ts with its
// reader of a start: not the record's reader.
import { recordMoves, storedProblem as gameProblem, type StoredRules } from "@abstractclass/practice/stored.ts";
import { sizeKomiLimit } from "../game/komi.ts";

export type { StoredPractice } from "@abstractclass/practice/stored.ts";

/** The players' words in a stored game: Player1 of PTN is White, and plays first. */
export type TakSide = "white" | "black";

/** A move's name as the engine writes it: a placement `a1`, `Sb3`, `Cc4`, or a stack move `a1>`, `3b2+12`. */
const MOVE = /^(?:[SC]?[a-h][1-8]|[2-8]?[a-h][1-8][<>+-][1-8]{0,8})$/;

/** A move of a record, as PTN writes it there: with the `2` of the double black stack opening, and the `*` of a
 *  flattening. A turn's number (`2.`) and a result (`R-0`, `1/2-1/2`) are not moves. */
const RECORD_MOVE = /(?<![\w*<>+/-])[2-8]?[SC]?[a-h][1-8](?:[<>+-][1-8]*)?\*?(?![\w*<>+/-])/g;

/** The moves of a record's main line: without its tags, comments and variations. */
export const recordTakMoves = (record: string): number => recordMoves(record, RECORD_MOVE);

/** A komi that the site takes for a game: a whole number of half flats, within the limit of the record's size. */
function komiTaken(komi: number, record: string): boolean {
  const size = /\[Size "(\d)"\]/.exec(record)?.[1];
  const limit = size === undefined ? undefined : sizeKomiLimit(Number(size));
  return Number.isInteger(komi * 2) && limit !== undefined && Math.abs(komi) <= limit;
}

/** Tak's part of the check. */
export const TAK: StoredRules<TakSide> = {
  move: MOVE, recordMoves: recordTakMoves, sides: ["white", "black"], komi: komiTaken,
};

/** Why a sent game is not one that the site keeps, or null when it is. */
export const storedProblem = (x: unknown): string | null => gameProblem(x, TAK);
