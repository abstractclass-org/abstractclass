// The player's own moves on the view's board (the game's `input`, game.ts): a move entered plays from the position on
// screen, and a move that the input replaces (Tak's piece changed just after it was placed, Mistak's design 34) plays
// from the position before it. Both go the view's way of playing a path (ReviewView's playPath): a move of the game
// goes along the game, and another makes a variation, so a replaced move of the game's own line becomes a variation and
// the record stays. Only the move that the player has just entered is replaced: the view replaces a move only while the
// board shows the position that the input's last move made, whatever the input asks. When the board shows another
// position (a step through the game, a click in the lists), the input also forgets its last move (MoveInput `forget`).
// An input with one callback and no `forget` (Hedge School's, Cyanotype's) works as before.
import type { MoveInput, ViewGame, ViewTypes } from "./game.ts";

export interface OwnMoves<G extends ViewTypes> {
  input: G["input"];
  /** The board shows the position `here` (its path's key, tree.ts pathKey): the move begun stops, and the input
   *  forgets its last move unless that move made this position. */
  shown(here: string): void;
}

/** The view's own moves. `path`: the position on screen. `resolve`: the path that the view goes to for a path (the
 *  analysis's nodesOf: a move that gives a node's position goes there). `go`: the view goes there. */
export function ownMoves<G extends ViewTypes>(view: Pick<ViewGame<G>, "input" | "moveName">, path: () => readonly string[],
                                              resolve: (target: string[]) => string[], go: (target: string[]) => void):
  OwnMoves<G> {
  // The path that the input's last move went to, while the board shows it: a replace goes only from there
  let last: string | null = null;
  const play = (target: string[]) => {
    const to = resolve(target);
    last = to.join(" ");
    go(to);
  };
  const input = view.input(move => play([...path(), view.moveName(move)]), move => {
    // The guard of the call itself, whatever the input does: the move that led to the position on screen is the one
    // that this board's input has just played, else nothing is replaced
    if (path().join(" ") === last) play([...path().slice(0, -1), view.moveName(move)]);
  });
  return {
    input,
    shown(here) {
      input.reset();
      if (here === last) return;
      last = null;
      (input as MoveInput<unknown>).forget?.();
    },
  };
}
