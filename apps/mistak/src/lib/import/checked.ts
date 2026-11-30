// A game that the import took, checked by the engine's rules (review/recordCheck.ts) before a page shows it: the import
// page and the review page's form. A record that the rules refuse is refused with the rules' reason, as a record that
// the reader refuses is.
import { errorSentence } from "@abstractclass/engine/errors.ts";
import { checkRecord, type Checked } from "#lib/review/recordCheck.ts";
import type { GameRecord } from "#lib/game/record.ts";
import { SITE_NAME } from "#lib/site.ts";
import type { Brought } from "./ways.ts";

/** The game with the end of the game by the rules (Brought.outcome). Throws an Error whose message tells the player
 *  what is wrong. `check` is a test's. */
export async function checkBrought(brought: Brought,
                                   check: (record: GameRecord) => Promise<Checked> = checkRecord): Promise<Brought> {
  const { problem, outcome } = await check(brought.game);
  if (problem) throw new Error(`${SITE_NAME} cannot review this game: ${errorSentence(problem)}`);
  return { ...brought, outcome };
}
