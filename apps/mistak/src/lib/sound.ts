// Which of a move's two sounds (@abstractclass/site/sound.ts, Hedge School's design 08) a Tak move plays
// (docs/design/34-tak-site.md, "The sounds"): a stack move that covers an opponent's top piece, a flattening too, has
// the removal's sound, as Hedge School's edge that cuts. A placement, and a stack move that covers only the mover's
// pieces, have the move's sound.
import { moveParts } from "./board/lines.ts";
import { ownerOf, type BoardPosition } from "./board/position.ts";

/** Whether the move `name`, played from `before`, drops a piece on a stack with the opponent's piece on top. */
export function covers(before: Pick<BoardPosition, "size" | "squares" | "mover">, name: string): boolean {
  const move = moveParts(before.size, name);
  return move.kind === "spread" && move.path.some(square => {
    const top = before.squares[square].at(-1);
    return top !== undefined && ownerOf(top) !== before.mover;
  });
}
