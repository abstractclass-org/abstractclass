// A record's check by the engine's rules (docs/design/34-tak-site.md, item 6), as Cyanotype's recordCheck.ts checks a
// Blueprints record: a set-up start (its `TPS` tag) must be a position that a game can reach (the engine's position
// check, Takumi's protocol 0.8.1), the reserve tags must be the engine's reserve of the size, the engine plays each
// move of the record (describe_game) from its start, and each flattening mark `*` must be what its move did. The marks
// `'` and `"` are read and not checked: the reader drops them. A start alone (the lab board's TPS, a link's) takes the
// start's check (startChecked).
//
// The end of the game: when the rules end it, their result counts, as on Hedge School and Cyanotype, and the record's
// `Result` tag does not refuse the record (Checked.outcome). The shared reader already refuses a `Result` tag that
// differs from the result after the moves.
import { EngineError, EngineWorker, loadManifest } from "@abstractclass/engine/client.ts";
import { errorSentence, errorText } from "@abstractclass/engine/errors.ts";
import { checkProblem, type PositionCheck } from "@abstractclass/engine/protocol.ts";
import type { DescribeReply, GamePosition, Outcome, TakQuery, TakReason } from "#lib/board/described.ts";
import { moveLabel, reservesProblem, startOf, type GameRecord } from "#lib/game/record.ts";
import { setUpStart } from "#lib/game/tps.ts";

/** The engine's rules that the checks use: a page's rules worker, or a test's engine in Node. */
export interface Rules {
  describe(q: TakQuery): Promise<DescribeReply>;
  /** Every position of a game from its start: one more position than moves. */
  describeGame(q: TakQuery): Promise<GamePosition[]>;
}
/** The rules of an engine's rules worker. */
export const rulesBy = (rules: Pick<EngineWorker, "describe" | "describeGame">): Rules => ({
  describe: async q => (await rules.describe<DescribeReply>(q)).reply,
  describeGame: async q => (await rules.describeGame<GamePosition>(q)).reply.positions,
});

/** The query of `moves` from a set-up start in TPS, or from the standard start of `size` when there is none. `komi` is
 *  in flats, a multiple of half a flat, as the engine takes it (Takumi's protocol, readKomi). */
export const takQuery = (start: string | undefined, size: number, moves: string[], komi = 0): TakQuery =>
  ({ ...(start ? { position: start } : { size }), moves, ...(komi ? { komi } : {}) });

/** The words before the engine's reasons when no game can reach a set-up start (checkProblem), by the words before
 *  them, as on Cyanotype: "cannot open this position: no game can reach it.". */
export type Unreached = "it" | "its start" | "their start";
const unreached = (check: PositionCheck | null | undefined, what: Unreached) =>
  checkProblem(check, `no game can reach ${what}`);

/** An engine's refusal as a page shows it: the engine's words, then its other reasons, each a sentence (a position
 *  that the engine cannot hold has its first reason as its words). A refused move names the record's move (`label`, by
 *  the move's place in the query's moves), where the engine counts the moves from 0. */
export function engineProblem(e: unknown, label?: (i: number) => string): string {
  if (!(e instanceof EngineError)) return errorText(e);
  const moved = /^move (\d+): (.*)$/s.exec(e.error);
  const text = label && e.field === "moves" && moved ? `the rules refuse move ${label(Number(moved[1]))}: ${moved[2]}`
    : e.error;
  const more = (e.reasons ?? []).map(r => r.text).filter(reason => reason !== e.error);
  return more.length ? [text, ...more].map(errorSentence).join(" ") : text;
}

/** A record by the engine's rules: what is wrong with it, or null, with each move's flattening and the end of the game
 *  by the rules (null while the game goes on). No flattenings and no end when the rules refuse it. */
export interface Checked { problem: string | null; flattens: boolean[]; outcome: Outcome | null }
/** A record that the rules refuse. */
const refusal = (problem: string): Checked => ({ problem, flattens: [], outcome: null });

/** A record's check: a start that the engine refuses or that no game reaches, a reserve tag that is not the engine's
 *  reserve, a move that the engine refuses, or a mark `*` on a move that flattens no wall. `what` names the start in
 *  the problem's words (Unreached). */
export async function recordChecked(rules: Rules, record: GameRecord, what: Unreached = "its start"): Promise<Checked> {
  try {
    const tps = startOf(record.tags), start = setUpStart(tps), size = tps.split("/").length;
    const first = await rules.describe(takQuery(start, size, []));
    const problem = start ? unreached(first.check, what) : null;
    if (problem) return refusal(problem);
    const empty = start ? await rules.describe(takQuery(undefined, size, [])) : first;
    const reserve = reservesProblem(record.tags, size, empty.reserves.white);
    if (reserve) return refusal(reserve);
    const positions = await rules.describeGame(takQuery(start, size, record.moves, record.komi));
    const flattens = positions.slice(1).map(p => p.flattened === true);
    const wrong = record.marked.findIndex((marked, i) => marked && !flattens[i]);
    if (wrong >= 0) return refusal(`move ${moveLabel(record, wrong)} has the mark *, but the move flattens no wall`);
    return { problem: null, flattens, outcome: positions[positions.length - 1].outcome };
  } catch (e) {
    return refusal(engineProblem(e, i => moveLabel(record, i)));
  }
}

/** The engine's answer on a set-up start: its refusal, or its description with its check. */
export type StartChecked = { refused: string; reply: null } | { refused: null; reply: DescribeReply };
/** A start by the engine's rules, as the lab board shows it: the engine's refusal when it cannot read the start (its
 *  size, its stacks, its reserves), else its description, with the check whether a game can reach it and the squares
 *  of each reason. */
export async function startChecked(rules: Rules, start: string): Promise<StartChecked> {
  try {
    const reply = await rules.describe({ position: start, moves: [] });
    if (!reply.check) throw new Error("the engine did not check if a game can reach the position");
    return { refused: null, reply };
  } catch (e) {
    return { refused: engineProblem(e), reply: null };
  }
}

/** What is wrong with a set-up start by the engine's rules, or null. */
export async function startProblem(rules: Rules, start: string, what: Unreached = "it"): Promise<string | null> {
  const { refused, reply } = await startChecked(rules, start);
  return refused ?? unreached(reply.check, what);
}

/** A check in a rules worker of its own, which ends after it, for a page with no engine pool (the import page), as
 *  Cyanotype's inOwnWorker. `failed` gives the check's answer when the check cannot run. A site with no engine files
 *  cannot check, so it refuses. */
async function inOwnWorker<T>(check: (rules: Rules) => Promise<T>, failed: (problem: string) => T): Promise<T> {
  let rules: EngineWorker | null = null;
  try {
    const manifest = await loadManifest();
    if (!manifest) return failed("this site has no engine files");
    rules = new EngineWorker();
    await rules.init(manifest);
    return await check(rulesBy(rules));
  } catch (e) {
    return failed(errorText(e));
  } finally {
    rules?.terminate();
  }
}

/** A record's check (recordChecked) in a rules worker of its own. */
export const checkRecord = (record: GameRecord, what?: Unreached): Promise<Checked> =>
  inOwnWorker(r => recordChecked(r, record, what), refusal);

/** What is wrong with a set-up start (startProblem) by the rules of a worker of its own: the Analysis board's Import
 *  checks a position before the page loads again with it. */
export const checkStart = (start: string): Promise<string | null> =>
  inOwnWorker(r => startProblem(r, start, "it"), problem => problem);

/** The end of a checked game as the page shows it: the rules' result when the rules end the game, else the record's.
 *  `differs` is the record's own result when the rules give another: the page names both. */
export function endOf(record: Pick<GameRecord, "result">, outcome: Outcome | null):
  { result: string | null; byRules: Outcome | null; differs: string | null } {
  const own = record.result === "*" ? null : record.result;
  if (!outcome) return { result: own, byRules: null, differs: null };
  return { result: outcome.result, byRules: outcome, differs: own !== null && own !== outcome.result ? own : null };
}
