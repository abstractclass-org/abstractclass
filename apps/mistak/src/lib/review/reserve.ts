// The reserve on a player's card ("30 stones, 1 capstone"), and what the cards' skeleton holds while the engine loads.
// The rules count a position's reserve (board/described.ts). Until they come, the skeleton counts it from the start and the
// moves that the page has, and takes the komi as Black's card does. In some widths "0 capstones", or a komi, takes one
// line more. With the cards' own text, the skeleton breaks where they will, and the board keeps its place.
import type { CardText } from "@abstractclass/review/game.ts";
import type { SkeletonParts } from "@abstractclass/review/ReviewView.svelte";
import type { Reserve } from "../board/described.ts";
import { placedStone } from "../board/lines.ts";
import { boardPosition, ownerOf, type Player } from "../board/position.ts";
import { readMove } from "../game/notation.ts";
import { readPosition, type Stone } from "../game/tps.ts";
import { cardKomi } from "./komiCard.ts";

/** Each player's reserve at the start of a game, by the board's size: the trained sizes' (reserve.engine.test.ts holds
 *  them to the rules). */
export const START_RESERVE: Record<number, Reserve> = { 5: { stones: 21, capstones: 1 }, 6: { stones: 30, capstones: 1 } };

/** The card's text of a reserve. Each number stays with its word. */
export const reserveText = ({ stones, capstones }: Reserve): CardText =>
  [stones, stones === 1 ? "\u00a0stone, " : "\u00a0stones, ",
   capstones, capstones === 1 ? "\u00a0capstone" : "\u00a0capstones"];

/** The widest text of a game on any size. */
export const WIDEST_RESERVE = reserveText({ stones: 30, capstones: 0 });

/** Each player's text (White's, Black's) after `moves` from `start` (TPS). The widest of any game where the start does
 *  not read, or is of another size. A damaged game in the browser's store can hold a start that is no text: it does not
 *  read either. */
export function skeletonReserves(start: string | null | undefined, moves: readonly string[] = []): [CardText, CardText] {
  const position = readPosition(String(start));
  if (typeof position === "string" || !START_RESERVE[position.size]) return [WIDEST_RESERVE, WIDEST_RESERVE];
  const left = [{ ...START_RESERVE[position.size] }, { ...START_RESERVE[position.size] }];
  const place = (stone: Stone) => { left[ownerOf(stone)][stone.kind === "capstone" ? "capstones" : "stones"]--; };
  const { squares, mover, ply } = boardPosition(position);
  squares.flat().forEach(place);
  moves.forEach((word, n) => {
    const move = readMove(word), placed = typeof move === "string" ? null : /^([SC]?)[a-h][1-8]$/.exec(move.name);
    if (placed) place(placedStone(((mover + n) % 2) as Player, placed[1] === "C" ? "capstone" : "flat", ply + n));
  });
  return [reserveText(left[0]), reserveText(left[1])];
}

/** What the skeleton's cards hold for a game that opens after `moves` from `start` (TPS), at `komi`. */
export const skeletonOpens = (start: string | null | undefined, moves?: readonly string[], komi = 0) =>
  ({ cards: skeletonReserves(start, moves), komi: cardKomi(komi) }) satisfies SkeletonParts["opens"];
