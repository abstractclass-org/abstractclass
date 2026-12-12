// Checks a game's moves with the engine's rules before the game is kept: the CPU module in a worker, without a
// network (describe works before one loads). Finds which moves cut an enemy edge, so that the record carries the
// cut mark (record.ts), and refuses a mark on a move that cuts nothing. Problems count edges from 1 as the record does,
// and name the edge's turn as the record numbers it (moveTurn).
import { EngineError, loadManifest, moduleOf, type EngineWorker, type Manifest } from "@abstractclass/engine/client.ts";
import { setUpStart } from "#lib/engine/notation.ts";
import { errorText } from "@abstractclass/engine/errors.ts";
import { inOwnWorker } from "@abstractclass/engine/ownWorker.ts";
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
 *  (positionProblem). */
export async function checkMoves(record: GameRecord, given?: Manifest, what?: Unreached): Promise<Checked> {
  const manifest = given ?? await loadManifest();
  if (!manifest || !moduleOf(manifest)) return { problem: null, cuts: null }; // no engine on this site: the review will check
  return inOwnWorker(rules => movesChecked(rules, record, what),
                     problem => ({ problem: `The engine refused the game: ${problem}`, cuts: null }), manifest);
}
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

/** startProblem by the engine's own answer only: its check, or its refusal of a start that it cannot read (an
 *  EngineError). Any other failure (a worker that fails or ends, a trap of its module) says nothing of the start, and
 *  throws again. The Analysis board checks a link's, a file's and the kept board's start with it, by the rules worker
 *  of its pool: a failure of the engine must not take the player's own board away. */
export const answeredStartProblem = (rules: Pick<EngineWorker, "describe">, start: string): Promise<string | null> =>
  shared.startProblem(() => describeStart(rules, start), e => {
    if (e instanceof EngineError) return errorText(e);
    throw e;
  }, "its start");

/** Whether a set-up position could occur in a game (protocol 0.5's check, design 21): what is wrong, or null. A
 *  position whose form the engine refuses gets that refusal. Null when the site has no engine. `what` names the
 *  position in the problem's words (positionProblem). */
export async function checkPosition(position: string, what?: Unreached): Promise<string | null> {
  const manifest = await loadManifest();
  if (!manifest || !moduleOf(manifest)) return null;
  return inOwnWorker(async rules => positionProblem(await describeStart(rules, position), what),
                     problem => `Hedge School cannot read the position: ${problem}`, manifest);
}
