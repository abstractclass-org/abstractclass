// The title of the candidates' table's mark ⇅ (ReviewView.svelte): the twins of a row's move, each by its kind.
import type { Candidate } from "@abstractclass/analysis/model.ts";

/** The names of a candidate's twins (model.ts, twinsOf), each kind after its words: the moves that give the same position
 *  (withTwins), then the engine's symmetric twins, after the game's own words for them (`twinWords`) or "Mirror". */
export function twinsTitle<M>(view: { moveName(move: M): string; twinWords?: string }, twins: Candidate<M>[]): string {
  const kinds: [string, Candidate<M>[]][] = [["Same position", twins.filter(t => t.samePosition)],
                                             [view.twinWords ?? "Mirror", twins.filter(t => !t.samePosition)]];
  return kinds.filter(([, of]) => of.length).map(([words, of]) => `${words}: ${of.map(t => view.moveName(t.edge)).join(", ")}`).join(" · ");
}
