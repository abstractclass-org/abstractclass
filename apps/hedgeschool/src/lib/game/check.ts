// Checks a game's moves with the engine's rules before the game is kept: the CPU module in a worker, without a
// network (describe works before one loads). Finds which moves cut an enemy edge, so that the record carries the
// cut mark (record.ts), and refuses a mark on a move that cuts nothing. Problems count edges from 1 as the record does,
// and name the edge's turn as the record numbers it (moveTurn). Only the engine's answer refuses a record or a position
// (@abstractclass/engine's startCheck.ts, answered): a failure of the engine throws an EngineFailed, in the site's line
// for the failure (inSiteWords), which the page shows. It is no refusal of the game. A site with no engine files is an
// engine that did not start: no game and no position passes unchecked.
import { EngineError, neededManifest, type EngineWorker, type Manifest } from "@abstractclass/engine/client.ts";
import { setUpStart } from "#lib/engine/notation.ts";
import { errorText } from "@abstractclass/engine/errors.ts";
import { inOwnWorker } from "@abstractclass/engine/ownWorker.ts";
import { inSiteWords } from "@abstractclass/site/engineLines.ts";
import { checkProblem, positionQuery, unreached, type Unreached } from "@abstractclass/engine/protocol.ts";
import * as shared from "@abstractclass/engine/startCheck.ts";
import type { BroughtLine } from "@abstractclass/analysis/broughtCheck.ts";
import { illegalMoveProblem, moveName, moveRefused } from "@abstractclass/record/check.ts";
import { refusedBox, type ImportBox } from "@abstractclass/record/record.ts";
import type { DescribeReply, GamePosition } from "#lib/engine/position.ts";
import { moveTurn, startTags, type GameRecord } from "./record.ts";

/** What the checks ask of a rules worker. */
type Rules = Pick<EngineWorker, "describe" | "describeGame">;

export interface Checked {
  problem: string | null; // what is wrong, or null when the game is legal
  cuts: boolean[] | null; // by move: it cuts an enemy edge (null when the engine refuses the game)
  about?: ImportBox; // with a problem: whether the start or the moves are wrong, where the check can tell
}

/** Checks `record`'s moves, in a rules worker of its own. `given`: the engine's files, when the caller has them already.
 *  Without them, the check fetches them. `what` names a start that no game reaches in the problem's words
 *  (positionProblem). `apart`: the Import gives the start in a box of its own (gameRefused). An engine that does not
 *  start or that fails throws (inOwnWorker). */
export const checkMoves = (record: GameRecord, given?: Manifest, what?: Unreached, apart = false): Promise<Checked> =>
  inOwnWorker(rules => movesChecked(rules, record, what), e => gameRefused(e, apart), given).catch(failed);
/** checkMoves's problem by the rules of `rules`, a rules worker that has started, as Practice's: what is wrong with a
 *  record brought, or null. An engine that fails throws an EngineFailed. */
export const recordProblem = async (rules: Rules, record: GameRecord): Promise<string | null> =>
  (await shared.answered(() => movesChecked(rules, record, "its start"), e => gameRefused(e))).problem;
/** The engine's refusal of a game for another cause than a move: a start that it cannot read. A start that the Import
 *  gives `apart` gets the words of a position with no moves, beside its own box. */
export function gameRefused(e: EngineError, apart = false): Checked {
  const about = refusedBox(e);
  const problem = apart && about === "position" ? unread(e) : `The engine refused the game: ${errorText(e)}`;
  return { problem, cuts: null, about };
}
/** The engine's refusal of a position that it cannot read. */
const unread = (e: EngineError): string => `Hedge School cannot read the position: ${errorText(e)}`;
/** Throws an engine's failure in a check in the site's words (inSiteWords). */
const failed = (e: unknown): never => { throw inSiteWords(e); };
/** The engine's files for a load of the Review tab: a review file, a shared review, or a partner's. With none, the
 *  engine did not start, in the site's line (neededManifest). `load`: the manifest's load, when the page asked for it
 *  before. */
export const manifestToLoad = (load?: Promise<Manifest | null>): Promise<Manifest> => neededManifest(load).catch(failed);
/** checkMoves by the rules of `rules`: the record's start, then its moves. */
async function movesChecked(rules: Rules, record: GameRecord, what?: Unreached): Promise<Checked> {
  const { moves, marked } = record;
  const start = setUpStart(record.tags.Position) ?? null; // a set-up start, on the Analysis board only (import.ts)
  if (start) {
    const problem = positionProblem(await describeStart(rules, start), what);
    if (problem) return { problem, cuts: null, about: "position" };
  }
  let positions: GamePosition[];
  try {
    positions = (await rules.describeGame<GamePosition>(positionQuery(start, moves))).reply.positions;
  } catch (e) {
    const i = refusedMove(e);
    if (i === null) throw e;
    return { problem: illegalMoveProblem("Edge", i, moves[i], moveTurn(record, i)), cuts: null, about: "moves" };
  }
  const cuts = positions.slice(1).map(p => p.cuts !== null);
  const wrong = marked.findIndex((m, i) => m && !cuts[i]);
  if (wrong >= 0) {
    const edge = moveName("Edge", wrong, `${moves[wrong]}x`, moveTurn(record, wrong));
    return { problem: `${edge} has the cut mark, but it cuts nothing.`, cuts, about: "moves" };
  }
  return { problem: null, cuts };
}

/** The move that the engine's error `e` refuses, counted from 0, or null for another error. The engine names an illegal
 *  move in the moves field: "move 12: why". */
function refusedMove(e: unknown): number | null {
  const m = e instanceof EngineError && e.field === "moves" ? /^move (\d+)/.exec(e.error) : null;
  return m && Number(m[1]);
}

/** What is wrong with the main line of a link or of an analysis file by the engine's rules, or null
 *  (@abstractclass/analysis's broughtCheck.ts): the move that they refuse, named as a record's. An engine that fails
 *  throws an EngineFailed. */
export const lineProblem = (rules: Pick<EngineWorker, "describeGame">, { main, start }: BroughtLine): Promise<string | null> =>
  shared.answered(async () => { await rules.describeGame<GamePosition>(positionQuery(start ?? null, main)); return null; }, e => {
    const i = refusedMove(e);
    return i === null ? errorText(e)
      : moveRefused("Edge", i, main[i], moveTurn({ tags: startTags(start), moves: main }, i));
  });

/** The engine's description of a set-up start. */
const describeStart = async (rules: Pick<EngineWorker, "describe">, start: string): Promise<DescribeReply> =>
  (await rules.describe<DescribeReply>({ position: start, moves: [] })).reply;

/** Why no game can reach a position, with the engine's reasons (protocol 0.5's check), or null when a game can. With
 *  `what`, in the words that the sites' notices give after their colon (unreached). Without it, its first sentence
 *  stands alone, as the Import shows it alone. */
const positionProblem = (d: DescribeReply, what?: Unreached): string | null =>
  what ? unreached(d.check, what) : checkProblem(d.check, "No game can reach this position");

/** What is wrong with a game's set-up start by the engine's rules, or null: the engine reads it, and a game can reach
 *  it (protocol 0.5's check, with the engine's reasons). A start that the engine cannot read gets its refusal. Any
 *  other failure of the engine throws (@abstractclass/engine's startCheck.ts, answeredStartProblem). `rules`: a rules
 *  worker that has started, as Practice's (practice/game.svelte.ts checks a kept game's start with it). `what` names
 *  the start in the problem's words (unreached). */
export const answeredStartProblem = (rules: Pick<EngineWorker, "describe">, start: string,
                                     what: Unreached = "its start"): Promise<string | null> =>
  shared.answeredStartProblem(() => describeStart(rules, start), errorText, what);

/** Whether a set-up position could occur in a game (protocol 0.5's check, design 21): what is wrong, or null. A
 *  position whose form the engine refuses gets that refusal. `what` names the position in the problem's words
 *  (positionProblem). An engine that does not start or that fails throws, as in checkMoves. */
export const checkPosition = (position: string, what?: Unreached): Promise<string | null> =>
  inOwnWorker(async rules => positionProblem(await describeStart(rules, position), what),
              unread).catch(failed);
