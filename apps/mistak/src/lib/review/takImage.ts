// The image of a line (Hedge School's design 07, item 17), Tak's part (docs/design/34-tak-site.md, "The review"): the
// caption under the board and the saved file's name (the board's properties are takView.ts's). The
// frame, the caption's place, the PNG and the GIF are the review package's (@abstractclass/review/boardImage.ts,
// lineImage.ts, gif.ts). The caption is the site's own: Tak numbers its moves as the notation does ("move 7"), where
// the package's caption counts turns, and it gives each player's flats on top and the pieces left in reserve.
import type { FileWords } from "@abstractclass/review/boardImage.ts";
import { PLAYER_NAMES, type Player } from "../board/position.ts";
import { WORDS } from "./gameFacts.ts";
import { flatsText, numberOf, type Position } from "./tak.ts";

const plural = (n: number, one: string, many: string) => `${n} ${n === 1 ? one : many}`;

/** A player's pieces left in reserve, in words: "15 stones and 1 capstone". */
export const reserveText = ({ reserves }: Pick<Position, "reserves">, p: Player): string =>
  `${plural(reserves[p].stones, "stone", "stones")} and ${plural(reserves[p].capstones, "capstone", "capstones")}`;

/** The players' numbers, in one line: "White has 12 flats on top and 15 stones and 1 capstone in reserve." */
const numbers = (at: Pick<Position, "flats" | "reserves">) => ([0, 1] as const)
  .map(p => `${PLAYER_NAMES[p]} has ${flatsText(at.flats[p])} on top and ${reserveText(at, p)} in reserve.`).join(" ");

/** The caption's lines (text that explains): who plays where the line starts and its move's number, then the players'
 *  numbers there and after the line's last move (`end`, after `moves` moves). With no line, the position's numbers. */
export function imageCaption({ position: start }: { position: Position }, end: Position | null, moves: number):
  string[] {
  const n = numberOf(start.count);
  const head = start.over ? "The game is over." : `Move ${n.turn}. ${PLAYER_NAMES[start.player]} to play.`;
  if (!end || !moves) return [head, numbers(start)];
  return [head, `Before move 1: ${numbers(start)}`, `After move ${moves}: ${numbers(end)}`];
}

/** The file's words, which the view gives to imageParts: "mistak-after-move-N-line-M.png", or "-animated.gif" for a
 *  GIF. */
export const FILE_WORDS: FileWords = { move: WORDS.move, file: "mistak" };
