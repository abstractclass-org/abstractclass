// Mistak's part of the engine measure (packages/measure; Hedge School's docs/decisions/engine.md, "The engine measure on
// a visitor's device"), for the page /lab/measure: its engine settings' defaults (the lock's network, Lite's depth, the
// default pool), and the moves of the review's test game, from its start and at its komi, both read from the record by
// the same code as the review's (record.ts, startOf, and the record's komi). The record is our own game of 5x5 at komi 2
// (lib/review/fixtures/test-game.ptn, the record of the review file that the layout test reviews), not one from playtak.
import type { MeasureSite } from "@abstractclass/measure/run.svelte.ts";
import { parseRecord, startOf } from "../game/record.ts";
import { defaultEngine, networkName } from "./engineSettings.ts";

/** The time of one search of the review's depth on a phone's worker, in seconds, for the estimate before Start.
 *  A visit of the lock's test network took about 9.5 ms on one thread of this site's development machine: the CPU
 *  module in Node, 512 visits from the label stage's slice, on each of the test game's 15 positions, about 4.9 s a
 *  search. A phone's worker is taken as about twice as slow. The trained network (abscls-shfz.18.18) is larger, so
 *  its measure gives this number again. */
const SEARCH_SECONDS = 10;

/** Mistak's MeasureSite: the game of `record` (a PTN file's text) at the site's commit `commit`. */
export function measureSite(record: string, commit: string): MeasureSite {
  const settings = defaultEngine(), game = parseRecord(record);
  return {
    commit, settings, networkName: networkName(settings.network), moves: game.moves, komi: game.komi,
    start: startOf(game.tags),
    game: `Tak ${game.tags.Size}x${game.tags.Size}, komi ${game.komi}, the review's test game (${game.moves.length} positions)`,
    searchSeconds: SEARCH_SECONDS,
  };
}
