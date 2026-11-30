// The fields of a Tak position as Takumi's module gives them (protocol 0.8.1, the engine repository's
// games/tak/docs/design/12-browser-module.md, "Decision: describe's fields"), and the board's position from them.
// The site has no rules: the stacks, the flat count, the reserves, the end of the game and the legal moves come from
// the engine. A TPS of the site's own (position.ts, positionOf) is for a board that the engine has not described yet.
import type { CheckReason, PositionCheck, PositionQuery } from "@abstractclass/engine/protocol.ts";
import type { Stone, StoneKind } from "../game/tps.ts";
import type { BoardPosition, Player } from "./position.ts";

export type Colour = "white" | "black";
/** A query of Takumi's module: the shared one (a TPS in `position`, and the moves), or the standard start of `size`
 *  in place of a position, with the komi in flats: a multiple of half a flat, added to Black's flat count. */
export interface TakQuery extends PositionQuery { size?: number; komi?: number }

/** A player's pieces off the board. */
export interface Reserve { stones: number; capstones: number }
/** The end of a game: the winner (null for a draw), its kind, and PTN's result. */
export interface Outcome { winner: Colour | null; kind: "road win" | "flat win" | "flat tie" | "50-ply draw"; result: string }
/** A reason of the position check, with the squares that it names (PTN's names). */
export interface TakReason extends CheckReason { squares?: string[] }

/** The fields that describe and each position of describe_game share. */
export interface TakPosition {
  position: string; // TPS, with the draw clock as a fourth field
  size: number;
  mover: Colour;
  ply: number;
  moveNumber: number;
  drawClock: number;
  /** Each occupied square's pieces from the bottom, by the square's name: `[colour, kind]`. */
  stacks: Record<string, [Colour, StoneKind][]>;
  reserves: Record<Colour, Reserve>;
  flats: Record<Colour, number>;
  outcome: Outcome | null;
}
/** describe's reply: the position, whether a game can reach its start, and its legal moves in the short form. */
export interface DescribeReply extends TakPosition { check?: PositionCheck<TakReason>; legal: string[] }
/** A position of describe_game: the move to it in the short form, and whether that move flattened a wall. Both are
 *  null for the first position. */
export interface GamePosition extends TakPosition { move: string | null; flattened: boolean | null }

export const PLAYER_OF: Record<Colour, Player> = { white: 0, black: 1 };

/** A square's index from its name in PTN ("c3"): the files from a, the ranks from 1. */
export const squareOf = (size: number, name: string): number =>
  (Number(name.slice(1)) - 1) * size + name.charCodeAt(0) - 97;

/** The board's position of the engine's fields. */
export function boardOf(p: TakPosition): BoardPosition {
  const squares: Stone[][] = Array.from({ length: p.size * p.size }, () => []);
  for (const [name, pieces] of Object.entries(p.stacks)) {
    squares[squareOf(p.size, name)] = pieces.map(([colour, kind]) => ({ player: colour === "white" ? 1 : 2, kind }));
  }
  return { size: p.size, squares, flats: [p.flats.white, p.flats.black], mover: PLAYER_OF[p.mover], ply: p.ply };
}

/** The end of a game in words, with PTN's result: "White wins with a road (R-0).". */
export function outcomeWords({ winner, kind, result }: Outcome): string {
  const who = winner === "white" ? "White" : "Black";
  if (kind === "road win") return `${who} wins with a road (${result}).`;
  if (kind === "flat win") return `${who} wins by the flat count (${result}).`;
  if (kind === "flat tie") return `The game is a draw: the flat counts are equal (${result}).`;
  return `The game is a draw: 50 plies without a placement or a flattening (${result}).`;
}
