// The event `learn_end` of learning from mistakes (Hedge School's design 35, item 6, and design 17): how one time that the
// mode was open went, as counts in ranges, with no game, position or move in it. LearnMode (learn.svelte.ts) says when it
// goes, and a site's review page gives it to the site's analytics.
import type { GameTypes, Player } from "@abstractclass/analysis/game.ts";
import { learnCounts, type LearnState } from "@abstractclass/analysis/learn.ts";
import { BOT_SECOND_RANGES, GAME_RANGES, range } from "@abstractclass/site/measure.ts";

/** The waits for the verdicts that needed a search: their number, and their milliseconds together. */
export interface Waits { count: number; ms: number }

/** The parameters of `learn_end`, after one try or more, so with one moment or more. The unit is the moments' own: "Review by" can have changed already, which closes the
 *  mode. `verdict_seconds` is the average wait, "none" where no verdict needed a search. */
export function learnEndParams<G extends GameTypes>(s: LearnState<G>, player: Player, waits: Waits) {
  const { solved, shown, skipped } = learnCounts(s), count = (n: number) => range(n, GAME_RANGES);
  return {
    learn_side: player === 0 ? "blue" : "red", learn_unit: s.moments[0].unit,
    learn_moments: count(s.moments.length), learn_solved: count(solved), learn_shown: count(shown), learn_skipped: count(skipped),
    learn_tries: count(s.tries), learn_hints: count(s.hintsShown),
    verdict_seconds: waits.count ? range(Math.floor(waits.ms / waits.count / 1000), BOT_SECOND_RANGES) : "none",
  };
}
export type LearnEnd = ReturnType<typeof learnEndParams>;
