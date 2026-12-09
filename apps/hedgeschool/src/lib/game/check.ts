// Checks a game's moves with the engine's rules before the game is kept: the CPU module in a worker, without a
// network (describe works before one loads). Finds which moves cut an enemy edge, so that the record carries the
// cut mark (record.ts), and refuses a mark on a move that cuts nothing. Problems count edges from 1 as the record does,
// and name the edge's turn as the record numbers it (moveTurn).
import { EngineError, EngineWorker, loadManifest, moduleOf, type Manifest } from "@abstractclass/engine/client.ts";
import { setUpStart } from "#lib/engine/notation.ts";
import { errorText } from "@abstractclass/engine/errors.ts";
import { checkProblem, positionQuery } from "@abstractclass/engine/protocol.ts";
import { illegalMoveProblem, moveName } from "@abstractclass/record/check.ts";
import type { DescribeReply, GamePosition } from "#lib/engine/position.ts";
import { moveTurn, type GameRecord } from "./record.ts";

export interface Checked {
  problem: string | null; // what is wrong, or null when the game is legal
  cuts: boolean[] | null; // by move: it cuts an enemy edge (null when the site has no engine)
}

/** Checks `record`'s moves. `given`: the engine's files, when the caller has them already. Without them, the check
 *  fetches them. */
export async function checkMoves(record: GameRecord, given?: Manifest): Promise<Checked> {
  const { moves, marked } = record;
  const start = setUpStart(record.tags.Position) ?? null; // a set-up start, on the Analysis board only (import.ts)
  const manifest = given ?? await loadManifest();
  const module = manifest && moduleOf(manifest);
  if (!module) return { problem: null, cuts: null }; // no engine on this site: the review will check
  const engine = new EngineWorker();
  let positions: GamePosition[];
  try {
    await engine.init(manifest);
    if (start) {
      const problem = positionProblem((await engine.describe<DescribeReply>({ position: start, moves: [] })).reply);
      if (problem) return { problem, cuts: null };
    }
    positions = (await engine.describeGame<GamePosition>(positionQuery(start, moves))).reply.positions;
  } catch (e) {
    // The engine names an illegal move in the moves field: "move 12: why".
    const m = e instanceof EngineError && e.field === "moves" ? /^move (\d+)/.exec(e.error) : null;
    if (!m) return { problem: `The engine refused the game: ${errorText(e)}`, cuts: null };
    const i = Number(m[1]);
    return { problem: illegalMoveProblem("Edge", i, moves[i], moveTurn(record, i)), cuts: null };
  } finally {
    engine.terminate();
  }
  const cuts = positions.slice(1).map(p => p.cuts !== null);
  const wrong = marked.findIndex((m, i) => m && !cuts[i]);
  if (wrong >= 0) {
    const edge = moveName("Edge", wrong, `${moves[wrong]}x`, moveTurn(record, wrong));
    return { problem: `${edge} has the cut mark, but it cuts nothing.`, cuts };
  }
  return { problem: null, cuts };
}

/** Why no game can reach a position, with the engine's reasons (protocol 0.5's check), or null when a game can. Its
 *  first sentence stands alone, as the Import shows it alone. */
const positionProblem = (d: DescribeReply): string | null => checkProblem(d.check, "No game can reach this position");

/** What is wrong with a game's set-up start by the engine's rules, or null: the engine reads it, and a game can reach
 *  it (protocol 0.5's check, with the engine's reasons). A start that the engine cannot read gets its refusal. `rules`:
 *  a rules worker that has started, as Practice's (practice/game.svelte.ts checks a kept game's start with it). */
export async function startProblem(rules: Pick<EngineWorker, "describe">, start: string): Promise<string | null> {
  try {
    return checkProblem((await rules.describe<DescribeReply>({ position: start, moves: [] })).reply.check,
                        "no game can reach its start");
  } catch (e) {
    return errorText(e);
  }
}

/** Whether a set-up position could occur in a game (protocol 0.5's check, design 21): what is wrong, or null. A
 *  position whose form the engine refuses gets that refusal. Null when the site has no engine. */
export async function checkPosition(position: string): Promise<string | null> {
  const manifest = await loadManifest();
  if (!manifest || !moduleOf(manifest)) return null;
  const engine = new EngineWorker();
  try {
    await engine.init(manifest);
    return positionProblem((await engine.describe<DescribeReply>({ position, moves: [] })).reply);
  } catch (e) {
    return `Hedge School cannot read the position: ${errorText(e)}`;
  } finally {
    engine.terminate();
  }
}
