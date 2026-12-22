// The board editor's changes to a position (docs/design/34-tak-site.md, "The board"): a piece put on top of a square's
// stack, the top piece taken off, the player to move, the number of the move, and an empty board of a size. Each change
// gives a new position, and the editor writes it in TPS (game/tps.ts). A position here is TPS's: it holds only what a
// TPS holds, so only a stack's top piece can be a wall or a capstone. The editor does not judge the position: the
// engine's position check says whether a game can reach it, and the engine's reader refuses counts beyond the reserves.
import { TRAINED_SIZES } from "#lib/game/komi.ts";
import { readPosition, type Position, type Stone, type StoneKind } from "#lib/game/tps.ts";

/** A TPS that the editor sets up, or what is wrong with it: text that is no TPS, or a board of a size that the network
 *  does not learn. */
export function editablePosition(text: string): Position | string {
  const p = readPosition(text);
  if (typeof p === "string" || TRAINED_SIZES.includes(p.size)) return p;
  return `the engine learned the sizes ${TRAINED_SIZES.map(n => `${n} × ${n}`).join(" and ")} only, and this board is ${p.size} × ${p.size}`;
}

/** The empty board of `size`, White to move at move 1: the standard start of its size. */
export const emptyPosition = (size: number): Position =>
  ({ size, squares: Array.from({ length: size * size }, () => []), player: 1, number: 1 });

/** The stack of `square` with `square`'s stack replaced. */
const withStack = (p: Position, square: number, stack: Stone[]): Position =>
  ({ ...p, squares: p.squares.map((s, i) => (i === square ? stack : s)) });

/** Why a piece cannot go on top of a square's stack, or null: TPS writes a wall or a capstone only on top. */
export function putProblem(p: Position, square: number): string | null {
  const top = p.squares[square]?.at(-1);
  return top && top.kind !== "flat"
    ? `Only the top piece of a stack can be a wall or a capstone. Remove the ${top.kind} first.` : null;
}

/** `p` with the piece `kind` of `player` (1 White, 2 Black) on top of `square`'s stack, or `p` itself when its top
 *  piece is a wall or a capstone (putProblem). */
export function putPiece(p: Position, square: number, player: 1 | 2, kind: StoneKind): Position {
  if (putProblem(p, square)) return p;
  return withStack(p, square, [...p.squares[square], { player, kind }]);
}

/** `p` with the top piece of `square`'s stack taken off: `p` itself for an empty square. */
export function takePiece(p: Position, square: number): Position {
  const stack = p.squares[square];
  return stack.length ? withStack(p, square, stack.slice(0, -1)) : p;
}

/** `p` with every square empty, and the same player to move and number of the move. */
export const removeAll = (p: Position): Position => ({ ...p, squares: p.squares.map(() => []) });

/** `p` with `player` to move. */
export const withPlayer = (p: Position, player: 1 | 2): Position => ({ ...p, player });

/** `p` at the move `number`, a whole number from 1 to 9007199254740991, the largest that JavaScript holds exactly:
 *  another number keeps `p`. */
export const withNumber = (p: Position, number: number): Position =>
  (Number.isSafeInteger(number) && number >= 1 ? { ...p, number } : p);
