// The reserve on a player's card ("30 stones, 1 capstone"), and the one that the cards' skeleton holds while the engine
// loads. The rules count a position's reserve (board/described.ts). Until they come, the skeleton counts it from what the
// page has, the start and the moves, so that its text breaks as the card's will and the board keeps its place: in some
// widths "0 capstones" takes one line more than "1 capstone".
import type { CardText } from "@abstractclass/review/game.ts";
import type { Reserve } from "../board/described.ts";
import { readMove } from "../game/notation.ts";
import { readPosition } from "../game/tps.ts";

/** Each player's reserve at the start of a game, by the board's size: the trained sizes' (reserve.engine.test.ts holds
 *  them to the rules). */
export const START_RESERVE: Record<number, Reserve> = { 5: { stones: 21, capstones: 1 }, 6: { stones: 30, capstones: 1 } };

/** The card's text of a reserve. Each number stays with its word. */
export const reserveText = ({ stones, capstones }: Reserve): CardText =>
  [stones, stones === 1 ? "\u00a0stone, " : "\u00a0stones, ",
   capstones, capstones === 1 ? "\u00a0capstone" : "\u00a0capstones"];

/** The widest text of a game on any size. */
export const WIDEST_RESERVE = reserveText({ stones: 30, capstones: 0 });

/** Each player's text (White's, Black's) after `moves` from `start` (TPS), for the skeleton before the rules come. The
 *  widest of any game where the start does not read, or is of another size. */
export function skeletonReserves(start: string | null | undefined, moves: readonly string[] = []): [CardText, CardText] {
  const position = readPosition(start ?? "");
  if (typeof position === "string" || !START_RESERVE[position.size]) return [WIDEST_RESERVE, WIDEST_RESERVE];
  const left = [{ ...START_RESERVE[position.size] }, { ...START_RESERVE[position.size] }];
  const place = (player: number, capstone: boolean) => { left[player][capstone ? "capstones" : "stones"]--; };
  for (const stone of position.squares.flat()) place(stone.player - 1, stone.kind === "capstone");
  // Each player's first move places a flat of the other player's (glossary/tak.md): the plies at move 1
  let ply = (position.number - 1) * 2 + position.player - 1;
  for (const word of moves) {
    const move = readMove(word), name = typeof move === "string" ? "" : move.name;
    if (/^[SC]?[a-h][1-8]$/.test(name)) place(ply < 2 ? 1 - ply % 2 : ply % 2, name.startsWith("C"));
    ply++;
  }
  return [reserveText(left[0]), reserveText(left[1])];
}

/** One text for both cards, where the skeleton takes one (ReviewView's reviewSkeleton). With the bar, each column is as
 *  wide as the wider card (PlayerRow), so the wider text gives the row's height. With the gauge, the two cards share
 *  the row, and their sum counts: the narrower text is right in Segoe UI at 390 pixels, where one capstone is placed and
 *  both texts still fit. Two texts of one width, as at the start of a game, give the row's height in both forms. */
export function skeletonReserve(gauge: boolean, start: string | null | undefined, moves: readonly string[] = []): CardText {
  const [white, black] = skeletonReserves(start, moves);
  const wider = white.join("").length - black.join("").length;
  return (gauge ? wider < 0 : wider > 0) ? white : black;
}
