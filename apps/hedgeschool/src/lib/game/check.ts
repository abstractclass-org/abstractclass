// Checks a game's moves with the engine's rules before the game is kept: the CPU module in a worker, without a
// network (describe works before one loads). Finds which moves cut an enemy edge, so that the record carries the
// cut mark (record.ts), and refuses a mark on a move that cuts nothing. Problems count edges from 1 as the record does,
// and name the edge's turn as the record numbers it (moveTurn). Only the engine's answer refuses a record or a position
// (@abstractclass/engine's startCheck.ts, answered): a failure of the engine throws an EngineFailed, in the site's line
// for the failure (inSiteWords), which the page shows. It is no refusal of the game.
import { EngineError, engineManifest, moduleOf, neededManifest, type EngineWorker,
         type Manifest } from "@abstractclass/engine/client.ts";
import { setUpStart } from "#lib/engine/notation.ts";
import { errorText } from "@abstractclass/engine/errors.ts";
import { inOwnWorker } from "@abstractclass/engine/ownWorker.ts";
import { inSiteWords } from "@abstractclass/site/engineLines.ts";
import { checkProblem, positionQuery, unreached, type Unreached } from "@abstractclass/engine/protocol.ts";
import * as shared from "@abstractclass/engine/startCheck.ts";
import { illegalMoveProblem, moveName } from "@abstractclass/record/check.ts";
import type { DescribeReply, GamePosition } from "#lib/engine/position.ts";
import { moveTurn, type GameRecord } from "./record.ts";

export interface Checked {
  problem: string | null; // what is wrong, or null when the game is legal
  cuts: boolean[] | null; // by move: it cuts an enemy edge (null when the site has no engine)
}

/** Checks `record`'s moves, in a rules worker of its own. `given`: the engine's files, when the caller has them already.
 *  Without them, the check fetches them. `what` names a start that no game reaches in the problem's words
 *  (positionProblem). An engine that fails throws (inOwnWorker). */
export async function checkMoves(record: GameRecord, given?: Manifest, what?: Unreached): Promise<Checked> {
  const manifest = given ?? await engineManifest().catch(failed);
  if (!manifest || !moduleOf(manifest)) return { problem: null, cuts: null }; // no engine on this site: the review will check
  return inOwnWorker(rules => movesChecked(rules, record, what),
                     e => ({ problem: `The engine refused the game: ${errorText(e)}`, cuts: null }), manifest)
    .catch(failed);
}
/** Throws an engine's failure in a check in the site's words (inSiteWords). */
const failed = (e: unknown): never => { throw inSiteWords(e); };
/** The engine's files for a load of the Review tab: a review file, a shared review, or a partner's. With none, the
 *  engine did not start, in the site's line (neededManifest). `load`: the manifest's load, when the page asked for it
 *  before. */
export const manifestToLoad = (load?: Promise<Manifest | null>): Promise<Manifest> => neededManifest(load).catch(failed);
/** checkMoves by the rules of `rules`: the record's start, then its moves. */
async function movesChecked(rules: EngineWorker, record: GameRecord, what?: Unreached): Promise<Checked> {
  const { moves, marked } = record;
  const start = setUpStart(record.tags.Position) ?? null; // a set-up start, on the Analysis board only (import.ts)
  if (start) {
    const problem = positionProblem(await describeStart(rules, start), what);
    if (problem) return { problem, cuts: null };
  }
  let positions: GamePosition[];
  try {
    positions = (await rules.describeGame<GamePosition>(positionQuery(start, moves))).reply.positions;
  } catch (e) {
    // The engine names an illegal move in the moves field: "move 12: why".
    const m = e instanceof EngineError && e.field === "moves" ? /^move (\d+)/.exec(e.error) : null;
    if (!m) throw e;
    const i = Number(m[1]);
    return { problem: illegalMoveProblem("Edge", i, moves[i], moveTurn(record, i)), cuts: null };
  }
  const cuts = positions.slice(1).map(p => p.cuts !== null);
  const wrong = marked.findIndex((m, i) => m && !cuts[i]);
  if (wrong >= 0) {
    const edge = moveName("Edge", wrong, `${moves[wrong]}x`, moveTurn(record, wrong));
    return { problem: `${edge} has the cut mark, but it cuts nothing.`, cuts };
  }
  return { problem: null, cuts };
}

/** The engine's description of a set-up start. */
const describeStart = async (rules: Pick<EngineWorker, "describe">, start: string): Promise<DescribeReply> =>
  (await rules.describe<DescribeReply>({ position: start, moves: [] })).reply;

/** Why no game can reach a position, with the engine's reasons (protocol 0.5's check), or null when a game can. With
 *  `what`, in the words that the sites' notices give after their colon (unreached). Without it, its first sentence
 *  stands alone, as the Import shows it alone. */
const positionProblem = (d: DescribeReply, what?: Unreached): string | null =>
  what ? unreached(d.check, what) : checkProblem(d.check, "No game can reach this position");

/** What is wrong with a game's set-up start by the engine's rules, or null: the engine reads it, and a game can reach
 *  it (protocol 0.5's check, with the engine's reasons). A start that the engine cannot read gets its refusal. `rules`:
 *  a rules worker that has started, as Practice's (practice/game.svelte.ts checks a kept game's start with it). */
export const startProblem = (rules: Pick<EngineWorker, "describe">, start: string): Promise<string | null> =>
  shared.startProblem(() => describeStart(rules, start), errorText, "its start");

/** startProblem by the engine's own answer only: any other failure of the engine throws (@abstractclass/engine's
 *  startCheck.ts, answeredStartProblem). */
export const answeredStartProblem = (rules: Pick<EngineWorker, "describe">, start: string): Promise<string | null> =>
  shared.answeredStartProblem(() => describeStart(rules, start), errorText, "its start");

/** Whether a set-up position could occur in a game (protocol 0.5's check, design 21): what is wrong, or null. A
 *  position whose form the engine refuses gets that refusal. Null when the site has no engine. `what` names the
 *  position in the problem's words (positionProblem). An engine that fails throws, as in checkMoves. */
export async function checkPosition(position: string, what?: Unreached): Promise<string | null> {
  const manifest = await engineManifest().catch(failed);
  if (!manifest || !moduleOf(manifest)) return null;
  return inOwnWorker(async rules => positionProblem(await describeStart(rules, position), what),
                     e => `Hedge School cannot read the position: ${errorText(e)}`, manifest).catch(failed);
}
