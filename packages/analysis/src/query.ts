// The query of a search whose result the review shows. The review builds it here, and so does the engine measure
// (@abstractclass/measure/run.svelte.ts), which measures the review's own work. A module of its own, so that the
// measure's page loads nothing of the review for it.
import type { AnalysisQuery } from "@abstractclass/engine/protocol.ts";

/** A search's query of `position` (with the game's komi, where it has one), to `visits`, in slices of `slice` visits
 *  (null: none). Every search asks for the ownership of each point, so that a stored review has the area map whatever
 *  the display settings (Hedge School's design 30). */
export const searchQuery = (position: Pick<AnalysisQuery, "position" | "moves" | "komi">, visits: number,
                            slice: number | null): AnalysisQuery =>
  ({ ...position, maxVisits: visits, includePVVisits: true, includeOwnership: true,
     ...(slice ? { slice: { visits: slice } } : {}) });

/** The slices of a search to `visits` that shows its result at `early` visits too, as the label stage does
 *  (LABEL_VISITS): of that size, or none where the search ends by then. */
export const earlySlice = (visits: number, early: number | undefined): number | null =>
  (early && early < visits ? early : null);
