// The other order of a turn's two moves, where only the engine's rules can say whether it is the same turn, or which of
// the two orders is as good as the other (design 29, item 9). A game that needs them names the other order (game.ts,
// otherOrder), the rules describe the position after it, and the game keeps the answer in the position before the turn
// (settleOrder), where its turnKey and its asGoodTurn read it. So the review and the verdict on a try stay plain
// functions of the positions. A game with neither otherOrder nor settleOrder asks nothing.
import { Stopped, WorkerFailed } from "@abstractclass/engine/channel.ts";
import type { Game, GameTypes, Player } from "./game.ts";

/** What the rules say of one turn: `settle` gives the position before it, `positions[at]`, with the answer. */
export interface SettledOrder<P> { at: number; settle(before: P): P }

/** Asks the rules for the other order of each whole turn of a line that needs it. `positions` are the line's, one more
 *  than its moves `played`. `describe` gives the position after `moves` from `positions[at]`. The questions go out
 *  together. An answer that does not come, such as the refusal of an illegal order, leaves its turn as it was: not
 *  known. Throws only where the rules worker failed as a whole, or ended. */
export async function ordersOf<G extends GameTypes>(
  game: Game<G>, played: { player: Player; edge: G["move"] | null }[], positions: G["position"][],
  describe: (at: number, moves: string[]) => Promise<G["position"]>,
): Promise<SettledOrder<G["position"]>[]> {
  if (!game.otherOrder || !game.settleOrder) return [];
  const asked = played.map(async ({ player, edge }, at): Promise<SettledOrder<G["position"]>[]> => {
    const next = played[at + 1], before = positions[at];
    if (edge === null || !next || next.edge === null || next.player !== player || !game.turn(before.count ?? 0).first) return [];
    const turn = [edge, next.edge], other = game.otherOrder!(turn, before);
    if (!other) return [];
    try {
      const end = await describe(at, other.map(m => game.moveName(m)));
      return [{ at, settle: p => game.settleOrder!(p, turn, positions[at + 2], end) }];
    } catch (e) {
      if (e instanceof WorkerFailed || e instanceof Stopped) throw e;
      return [];
    }
  });
  return (await Promise.all(asked)).flat();
}

/** `positions` with the answers `orders` in them. */
export function settled<P>(positions: P[], orders: SettledOrder<P>[]): P[] {
  if (!orders.length) return positions;
  const next = [...positions];
  for (const { at, settle } of orders) next[at] = settle(next[at]);
  return next;
}
