// Cyanotype's own part of "learning from mistakes" (Hedge School's design 35, item 7): the kind of a move in words, the
// place where a move starts, and the game's turn as the board draws it faintly where the turn starts. An edit names
// its hexes in the frames of the hand before it, and each blueprint then goes back to its own frame (position.ts,
// editHand). So a cell that a turn's second move names can stand at another hex of the hand that the board shows.
import type { MoveKind } from "@abstractclass/review/game.ts";
import { hexKey, shift } from "../board/hex.ts";
import { handHexOf } from "../board/input.ts";
import { editHand, sameHandHex, type BoardHex, type BoardMove, type Hand, type HandHex, type Player } from "../board/position.ts";
import type { Move } from "../game/notation.ts";
import { handKey, moveBefore, type Position } from "./blueprints.ts";

/** A move's kind and its blueprint: the first hint. */
export const kindOf = (move: Move): MoveKind => move.kind === "place" ? { noun: `a placement of blueprint ${move.blueprint}` }
  : { noun: `an edit that takes a cell from blueprint ${move.from.blueprint}`, short: `an edit from blueprint ${move.from.blueprint}` };

/** An edit of a hand, with the hand before it. */
interface Edited { hand: Hand; from: HandHex; to: HandHex; anchors: ReturnType<typeof editHand>["anchors"] }
/** The edits among a player's moves from `hand`, each with the hand before it, and the hand after them. A move that the
 *  hand cannot make changes nothing. */
function editsFrom(hand: Hand, moves: readonly Move[]): { edits: Edited[]; after: Hand } {
  const edits: Edited[] = [];
  for (const m of moves) {
    if (m.kind === "place") continue;
    const from = handHexOf(m.from), to = handHexOf(m.to), { hand: next, anchors } = editHand(hand, from, to);
    if (!next) continue;
    edits.push({ hand, from, to, anchors });
    hand = next as unknown as Hand;
  }
  return { edits, after: hand };
}
/** A hex of the frames after an edit, in the frames before it. */
const beforeEdit = (at: HandHex, e: Edited): HandHex => ({ ...at, hex: shift([at.hex], e.anchors[at.blueprint - 1])[0] });
/** The cell at a hex of the frames after an edit, where it stood before the edit: the cell that the edit moved is at its
 *  old place. */
function cellBefore(at: HandHex, e: Edited): HandHex {
  const before = beforeEdit(at, e);
  return sameHandHex(before, e.to) ? e.from : before;
}

/** Where the player begins to play `move`: a placement's anchor hex on the board, or the cell that an edit takes from the
 *  hand, with its name. The hand that `on` shows is the one after the turn's moves `before`, or an earlier one of the
 *  turn, whose frames can differ. Null: the hand of `on` is another one, so the cell has no place in it. */
export function startOf(move: Move, position: Pick<Position, "player" | "blueprints">, before: Move[],
                        on: Pick<Position, "blueprints">): { place: BoardHex | null; name: string } {
  if (move.kind === "place") return { place: { hand: null, hex: [move.q, move.r] }, name: `${move.q},${move.r}` };
  const { player } = position, { edits, after } = editsFrom(position.blueprints[player], before);
  const shown = handKey(on.blueprints[player]);
  // The hand shown among the turn's hands, the latest one like it: the cell goes back through the edits after it
  const shownAt = [...edits.map(e => e.hand), after].findLastIndex(hand => handKey(hand) === shown);
  const at = edits.slice(Math.max(shownAt, 0)).reduceRight((hex, e) => cellBefore(hex, e), handHexOf(move.from));
  return { place: shownAt < 0 ? null : { hand: { player, ...at }, hex: at.hex }, name: `${at.blueprint}:${hexKey(at.hex)}` };
}

/** The place in `hand` of a hex of the hand after a player's moves from it: where a click on the hand that a line shows
 *  begins a move from the hand before the line. */
export const hexAtStart = (at: HandHex, hand: Hand, moves: readonly Move[]): HandHex =>
  editsFrom(hand, moves).edits.reduceRight((hex, e) => cellBefore(hex, e), at);

/** A player's turn as the board draws it before it is played: each placement's footprint, from the hand that places it,
 *  and each edit in the frames of `hands`, the hands at the turn's start. */
export function turnAtStart(moves: readonly Move[], player: Player, hands: readonly [Hand, Hand]): BoardMove[] {
  return moves.map((move, k) => {
    const { edits, after } = editsFrom(hands[player], moves.slice(0, k));
    const drawn = moveBefore(move, player, player === 0 ? [after, hands[1]] : [hands[0], after]);
    if (drawn.type !== "edit") return drawn;
    return { ...drawn, from: edits.reduceRight((at, e) => cellBefore(at, e), drawn.from),
             to: edits.reduceRight((at, e) => beforeEdit(at, e), drawn.to) };
  });
}
