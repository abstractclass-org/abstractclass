// Positions as numbers, for the result cache (cache.ts). A position is its moves (keyMoves), and a text of them for each
// position of a line would keep the line's first moves again and again: about N²/2 moves for a line of N plies. Here a
// position is its parent's number and one move, so that a line of N plies keeps N moves, and lines with a common start
// keep it once.
export class PositionNumbers {
  /** The positions after each position, by the move: the start's number is 0. */
  private readonly after: (Map<string, number> | undefined)[] = [undefined];
  // The last line asked for and the number after each of its moves: a line's positions are mostly asked for in order, and
  // each then takes one step from the one before it.
  private readonly line: string[] = [];
  private readonly numbers: number[] = [];

  /** How many moves are kept: one for each position but the start. */
  get size() { return this.after.length - 1; }

  /** The position's number, a new one when it has none yet. Two positions with the same moves have the same number, and no
   *  move holds a space, so that this is so exactly when their keys' moves are the same text. */
  of(moves: readonly string[]): number {
    let same = 0;
    while (same < moves.length && same < this.line.length && moves[same] === this.line[same]) same++;
    if (same < moves.length) this.line.length = this.numbers.length = same; // a shorter position leaves the line
    let at = same ? this.numbers[same - 1] : 0;
    for (const move of moves.slice(same)) {
      const next = (this.after[at] ??= new Map());
      let number = next.get(move);
      if (number === undefined) {
        next.set(move, (number = this.after.length));
        this.after.push(undefined);
      }
      this.line.push(move);
      this.numbers.push(at = number);
    }
    return at;
  }
}
