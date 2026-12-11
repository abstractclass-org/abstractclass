// Practice's words for the player's turn, in the status line (design 34, "Practice against Takumi"): what the next click
// does, the piece chosen in the reserve, or why a click did nothing. The Analysis board's texts (board/input.ts) are
// longer, and one of them says how to change the piece just placed, which Practice does not do. In one column the status
// line is two lines high, so each text here fits two lines of 320 pixels. Strict Simplified Technical English, with the
// glossary's words (CLAUDE.md, "Writing the site's text"), and "tap" on a touch screen.
import { carriedOf, placeable, type InputView } from "../board/input.ts";
import { PLAYER_NAMES, type Player } from "../board/position.ts";
import { squareName } from "../board/squares.ts";

/** Whether the next ply is one of the first two, which each place one of the opponent's flats. */
export const opens = (ply: number): boolean => ply < 2;

const pieces = (n: number) => `${n} ${n === 1 ? "piece" : "pieces"}`;

/** The status line on the player's turn. `mover` is the player. */
export function turnStatus(input: Omit<InputView, "placed">, mover: Player): string {
  const { rules, legal, pending: begun, refused, chosen } = input;
  if (!rules || !legal) return "";
  const Verb = input.touch ? "Tap" : "Click", verb = Verb.toLowerCase(), other = PLAYER_NAMES[1 - mover];
  if (begun) {
    const from = squareName(rules.position.size, begun.from), n = carriedOf(begun);
    if (refused === "path") return `The pieces cannot go to this square. ${Verb} a marked square, or ${from} to stop.`;
    const fewer = !begun.drops.length && begun.counts.some(c => c < begun.count);
    return `You carry ${pieces(n)}. ${Verb} a marked square to drop ${n === 1 ? "it" : "1"}, `
      + `or ${from} to ${fewer ? "carry 1 fewer" : "stop"}.`;
  }
  if (refused === "opponent") return `${other}'s piece is on top of this stack. You cannot move it.`;
  if (refused === "nothing") return "No move starts on this square.";
  if (opens(rules.position.ply)) return `${Verb} an empty square to place one of ${other}'s flats.`;
  const placing = chosen ?? (!placeable(legal, "flat") && placeable(legal, "capstone") ? "capstone" : "flat");
  if (chosen) {
    return `${Verb} an empty square to place a ${placing}. ` + (chosen === "flat" && placeable(legal, "wall")
      ? `For a wall, ${verb} the chosen flat again.` : `To put it back, ${verb} outside the board.`);
  }
  return `${Verb} an empty square to place a ${placing}, or a stack that you control to move it.`;
}
