// Tak as the shared packages read it (docs/design/29-shared-packages.md, docs/design/34-tak-site.md, "The review"): its
// types, its game (@abstractclass/analysis/game.ts) and its texts. The site has no rules: a position, its legal moves
// and what each move did come from the engine (Takumi's describe and describe_game, board/described.ts). A move is its
// name, PTN's short form (game/notation.ts), so two moves are one move exactly when their names are equal. A Tak turn
// is one move, and the notation gives one number to White's move and Black's after it (`numbers`). Each board size
// keeps its empty board as its start (`sizes`), so that the stored results of 5x5 and 6x6 stay apart. The scores are
// the flat counts, to which the analysis adds the komi (withKomi). The game's result: a road and the 50-ply rule give
// the position's own result, and a flat win or a flat tie is a result by the scores, with the komi (design 34,
// "Draws"). The record's other results (a resignation, time) are its own (`ownResult`). The view (takView.ts) gives the
// rest of the view's game interface.
import * as shared from "@abstractclass/analysis/model.ts";
import type { Game, MoveNumber, Player } from "@abstractclass/analysis/game.ts";
import type { GameResult } from "@abstractclass/analysis/result.ts";
import { endingWords, type GameWords, type ViewTypes } from "@abstractclass/review/game.ts";
import type { BoardNote } from "@abstractclass/review/notes.ts";
import { boardOf, PLAYER_OF, type DescribeReply, type GamePosition, type Outcome, type Reserve,
         type TakPosition } from "../board/described.ts";
import type { InputRules } from "../board/input.ts";
import { PLAYER_NAMES, type BoardPosition } from "../board/position.ts";
import type { TakInput } from "../board/takInput.svelte.ts";
import { readMove } from "../game/notation.ts";
import { emptyBoard } from "../game/tps.ts";
import { covers } from "../sound.ts";
import type { Display } from "./display.ts";

/** Tak's word for a move: the shared glossary's (a ply is a move). The status line counts the positions in plies and
 *  names the notation's row a move, as PTN does ("Ply 15 of 15 · Move 8 · White to play"). The candidates' table heads
 *  the mover's win with "Wins", and its title names the side ("White wins"), so that the heading fits its column. Tak
 *  has no pass: the threat is the other player's best move if the player skips a move (design 34, "The threat"). */
export const WORDS: GameWords = { move: "move", moves: "moves", Move: "Move", ply: "ply", Ply: "Ply", Turn: "Move",
                                  Wins: "Wins",
                                  pass: { you: "skip your move", side: "skips a move", noun: "skipped move" } };

/** The board sizes that the network learns (game/komi.ts, TRAINED_SIZES): each with its empty board as its start. */
export const SIZES = [5, 6].map(size => ({ name: `${size}x${size}`, start: emptyBoard(size) }));

/** A position, as the board draws it (BoardPosition) and the analysis reads it: who moves next, the flat counts as the
 *  scores, whether the game has ended, its result where the rules give one in words, the moves played (the plies from
 *  the standard start), and each player's reserve. */
export interface Position extends BoardPosition {
  player: Player;
  over: boolean;
  scores: [number, number];
  flats: readonly [number, number]; // the flats on top, which the komi that the analysis adds to the scores leaves as they are
  result?: GameResult;
  count: number;
  reserves: readonly [Reserve, Reserve];
}

/** What a move of the game's tree or of a line did, from the position after it: whether it flattened a wall, and the
 *  reserves, the flat counts and the stacks after it (the board draws the line's next placements on them). */
export interface Step {
  flattened: boolean;
  reserves: readonly [Reserve, Reserve];
  flats: readonly [number, number];
  squares: BoardPosition["squares"];
}

/** A move played: its player, its name (no move is a pass: Tak has none), whether it flattened a wall, and whether it
 *  covered an opponent's piece (its sound, sound.ts). */
export interface Played { player: Player; edge: string | null; flattened: boolean; covers: boolean }

/** Tak's types (GameTypes): a move is its name, a position the board's with the analysis's fields, the engine's fields
 *  are describe_game's and describe's, the rules are the board's input's, and a line's step is what the move did. And
 *  the view's (ViewTypes, takView.ts): the display settings (display.ts), the board's input, a square for the area map,
 *  the notes at squares, and no book. */
export interface Tak extends ViewTypes {
  move: string;
  position: Position;
  played: Played;
  fields: GamePosition;
  described: DescribeReply;
  rules: InputRules;
  step: Step;
  display: Display;
  note: BoardNote;
  input: TakInput;
  point: number;
  book: never;
}

const reservesOf = (f: TakPosition): [Reserve, Reserve] => [f.reserves.white, f.reserves.black];

/** The result that the rules give in words: a road win, and the 50-ply rule's draw. A flat win and a flat tie have
 *  none: the scores give them, with the komi, which the engine's rules queries do not take. */
export function rulesResult(outcome: Outcome | null): GameResult | undefined {
  if (!outcome) return undefined;
  if (outcome.kind === "road win") {
    const winner = PLAYER_OF[outcome.winner!];
    return { winner, words: `${PLAYER_NAMES[winner]} won by a road` };
  }
  if (outcome.kind === "50-ply draw") return { winner: null, words: "A draw by the 50-ply rule" };
  return undefined;
}

/** A position from the engine's fields. */
export function positionOf(f: TakPosition): Position {
  const result = rulesResult(f.outcome);
  return { ...boardOf(f), player: PLAYER_OF[f.mover], over: !!f.outcome, scores: [f.flats.white, f.flats.black],
           flats: [f.flats.white, f.flats.black], ...(result ? { result } : {}), count: f.ply, reserves: reservesOf(f) };
}

/** What a move did, from the position after it. */
export const stepOfAfter = (after: GamePosition): Step =>
  ({ flattened: !!after.flattened, reserves: reservesOf(after), flats: [after.flats.white, after.flats.black],
     squares: boardOf(after).squares });

/** A move's name from a text: its one spelling (notation.ts). A text that is no move throws its problem. */
export function parseMove(name: string): string {
  const read = readMove(name);
  if (typeof read === "string") throw new Error(`${name}: ${read}`);
  return read.name;
}

/** The notation's number of the next move after `count` moves from the standard start, and whether it is White's:
 *  "12. e4 e5" gives White's and Black's move one number. */
export const numberOf = (count: number): MoveNumber => ({ turn: Math.floor(count / 2) + 1, first: count % 2 === 0 });

/** Why a position has no threat (design 34, "The threat"): Takumi searches the position with the other player to move
 *  as the move `pass`, and refuses it at the end of a game and in the first two plies, where each player places one of
 *  the opponent's flats (the engine repository's games/tak/docs/design/12-browser-module.md, "Decision: the other
 *  player to move"). Text that a player follows. */
export function noPass(p: Pick<Position, "over" | "count">): string | undefined {
  if (p.over) return "the game is over";
  if (p.count < 2) return "each of the first two plies places the opponent's flat";
  return undefined;
}

/** Tak's game. The engine's score is the flat margin, in flats (the engine repository's games/tak/docs/design/08-levers.md,
 *  SCORE_SCALE 0.15625: 5/32 of a flat to one of Go's points). */
export const tak: Game<Tak> = {
  equal: (a, b) => a === b,
  moveName: move => move ?? "pass",
  parseMove,
  sizes: SIZES,
  position: positionOf,
  played: (name, before, after) => ({ player: PLAYER_OF[before.mover], edge: name, flattened: !!after.flattened,
                                      covers: covers(boardOf(before), name) }),
  rules: d => ({ position: boardOf(d), legal: d.legal }),
  step: stepOfAfter,
  // A turn is one move: each move has its own turn, and the notation's numbers give the move list's rows
  turn: count => ({ turn: count + 1, first: true }),
  numbers: numberOf,
  scoreScale: 0.15625,
  noPass,
};

/** Each player's move from a position: one each, in turn. */
export function lineMovers(p: Pick<Position, "player">, n: number): Player[] {
  return Array.from({ length: n }, (_, i) => ((p.player + i) % 2) as Player);
}

// --- The shared types, for Tak --------------------------------------------------------------------------------------
export type ReviewData = shared.ReviewData<Tak>;
export type MoveReview = shared.MoveReview<Tak>;
export type TurnReview = shared.TurnReview<Tak>;

// --- Tak's texts ----------------------------------------------------------------------------------------------------
/** The note's word on what a Great does besides being the only good move (design 10). */
const KEPT_NOTE = "It keeps the gain from the opponent's last move.";

/** A note in one line: the label, and the engine's choice (`best`) when the move was not it. */
function noteOf(label: MoveReview["label"], best: string | null): string {
  if (label === "great") return `Great. The only good move. ${KEPT_NOTE}`;
  return `${label ? shared.LABEL_TEXT[label] : "Not analyzed yet"}.${best && label !== "best" ? ` ${best} was best.` : ""}`;
}
/** A note for the move list: the move's label, and the engine's choice when the move was not it. */
export const shortNote = (e: MoveReview): string =>
  noteOf(e.label, e.best && e.edge && e.best.edge !== e.edge ? e.best.edge : null);
/** A turn's note: a turn is one move, so its move's note. */
export const turnShortNote = (t: TurnReview): string => noteOf(t.label, t.best ? t.best.join(" ") : null);

/** A number of flats with its unit: half flats from a half komi, "1 flat", "2.5 flats". */
export const flatsText = (m: number) => `${Number.isInteger(m) ? m : m.toFixed(1)} ${m === 1 ? "flat" : "flats"}`;
/** A margin in Tak's format, for the result's words (resultText): the flats with their unit, "White won by 2 flats". A
 *  flat count with a komi is on the half-flat grid. */
export const fmtMargin = flatsText;

/** A record's result in words, where its form is not the scores' (PTN's results): a road, the flat count, and the
 *  other win (a resignation or time, which PTN does not tell apart). None for a game with no result (`*`). */
export function ownResult(result: string | null | undefined): GameResult | undefined {
  if (result === "1/2-1/2") return { winner: null, words: "A draw" };
  const m = /^(?:([RF1])-0|0-([RF1]))$/.exec(result ?? "");
  if (!m) return undefined;
  const winner: Player = m[1] ? 0 : 1, how = m[1] ?? m[2];
  const name = PLAYER_NAMES[winner], other = PLAYER_NAMES[1 - winner];
  return { winner, words: how === "R" ? `${name} won by a road` : how === "F" ? `${name} won by the flat count`
    : `${name} won: ${other} resigned or ran out of time` };
}

/** The game's outcome in words. When the rules ended the game, its last position's result (a road, the 50-ply rule,
 *  or the flat count with the komi). Else the record's own result, or the move after which the game stops: "Unfinished
 *  after Black's move 12". */
export function endingText(data: ReviewData): string {
  const n = data.moves.length, over = data.positions[n]?.over ?? false;
  if (over || data.ending?.own) return endingWords(data, over, WORDS.move, fmtMargin, PLAYER_NAMES);
  if (!n) return "Unfinished: no move played";
  const start = data.positions[0]?.count ?? 0, last = numberOf(start + n - 1);
  return `Unfinished after ${PLAYER_NAMES[last.first ? 0 : 1]}'s move ${last.turn}`;
}
