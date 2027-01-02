// A record's check by the engine's rules (docs/design/34-tak-site.md, item 6), as Cyanotype's recordCheck.ts checks a
// Blueprints record: a set-up start (its `TPS` tag) must be a position that a game can reach (the engine's position
// check, Takumi's protocol 0.8.1), the reserve tags must be the engine's reserve of the size, the engine plays each
// move of the record (describe_game) from its start, and each flattening mark `*` must be what its move did. The marks
// `'` and `"` are read and not checked: the reader drops them. A start alone (the lab board's TPS, a link's) takes the
// start's check (startChecked). Only the engine's answer refuses a record or a position (@abstractclass/engine's
// startCheck.ts, answered): a failure of the engine throws an EngineFailed, in Takumi's line for the failure
// (inSiteWords), which the page shows. It is no refusal of the game. Mistak's own refusals stay refusals.
//
// The end of the game: when the rules end it, their result counts, as on Hedge School and Cyanotype, and the record's
// `Result` tag does not refuse the record (Checked.outcome). The shared reader already refuses a `Result` tag that
// differs from the result after the moves.
import { refusedMove } from "@abstractclass/engine/channel.ts";
import { EngineError, neededManifest, type EngineWorker, type Manifest } from "@abstractclass/engine/client.ts";
import { errorSentence, errorText } from "@abstractclass/engine/errors.ts";
import { inOwnWorker } from "@abstractclass/engine/ownWorker.ts";
import { unreached, type Unreached } from "@abstractclass/engine/protocol.ts";
import * as shared from "@abstractclass/engine/startCheck.ts";
import { inSiteWords } from "@abstractclass/site/engineLines.ts";
import type { BroughtLine } from "@abstractclass/analysis/broughtCheck.ts";
import { illegalMoveProblem, moveRefused } from "@abstractclass/record/check.ts";
import { refusedBox, type ImportBox } from "@abstractclass/record/record.ts";
import type { DescribeReply, GamePosition, Outcome, TakQuery, TakReason } from "#lib/board/described.ts";
import { markProblem, namedMove, reservesProblem, startOf, type GameRecord } from "#lib/game/record.ts";
import { setUpStart } from "#lib/game/tps.ts";
import { ENGINE_NAME } from "#lib/site.ts";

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

/** An engine's refusal as a page shows it: the engine's words, then its other reasons, each a sentence (a position
 *  that the engine cannot hold has its first reason as its words). For a refused move, `refused` gives the words that
 *  the sites share, from the move's place in the query's moves and the engine's reason. The engine gives other reasons
 *  for a position only, never for a move, so nothing follows those words. */
export function engineProblem(e: unknown, refused?: (i: number, why: string) => string): string {
  if (!(e instanceof EngineError)) return errorText(e);
  const move = refusedMove(e);
  const text = refused && move && move.at !== null ? refused(move.at, move.why) : e.error;
  const more = (e.reasons ?? []).map(r => r.text).filter(reason => reason !== e.error);
  return more.length ? [text, ...more].map(errorSentence).join(" ") : text;
}

/** A record by the engine's rules: what is wrong with it, or null, with each move's flattening and the end of the game
 *  by the rules (null while the game goes on). No flattenings and no end when the rules refuse it. */
export interface Checked {
  problem: string | null;
  flattens: boolean[];
  outcome: Outcome | null;
  about?: ImportBox; // with a problem: whether the start or the moves are wrong, where the check can tell
}
/** A record that the rules refuse. */
const refusal = (problem: string, about?: ImportBox): Checked => ({ problem, flattens: [], outcome: null, about });

/** A record's check: a start that the engine refuses or that no game reaches, a reserve tag that is not the engine's
 *  reserve, a move that the engine refuses, or a mark `*` on a move that flattens no wall. `what` names the start in
 *  the problem's words (Unreached). An engine that fails throws (failed). */
export async function recordChecked(rules: Rules, record: GameRecord, what: Unreached = "its start"): Promise<Checked> {
  return shared.answered(async () => {
    const tps = startOf(record.tags), start = setUpStart(tps), size = tps.split("/").length;
    const first = await rules.describe(takQuery(start, size, []));
    const problem = start ? unreached(first.check, what) : null;
    if (problem) return refusal(problem, "position");
    const empty = start ? await rules.describe(takQuery(undefined, size, [])) : first;
    const reserve = reservesProblem(record.tags, size, empty.reserves.white);
    if (reserve) return refusal(reserve); // a tag against the board's size, which the start can give
    const positions = await rules.describeGame(takQuery(start, size, record.moves, record.komi));
    const flattens = positions.slice(1).map(p => p.flattened === true);
    const wrong = record.marked.findIndex((marked, i) => marked && !flattens[i]);
    if (wrong >= 0) return refusal(markProblem(record, wrong), "moves");
    return { problem: null, flattens, outcome: positions[positions.length - 1].outcome };
  }, e => refusal(engineProblem(e, (i, why) => illegalMoveProblem(...namedMove(record, i), why)),
                  refusedBox(e))).catch(failed);
}

/** What is wrong with the main line of a link or of an analysis file by the engine's rules, or null
 *  (@abstractclass/analysis's broughtCheck.ts): the move that they refuse, named as a record's. The board of a link or
 *  of a file always has its start, which gives the size. An engine that fails throws an EngineFailed. */
export const lineProblem = (rules: Rules, { main, start, komi }: BroughtLine): Promise<string | null> => {
  const tags: Record<string, string> = start ? { TPS: start } : {}, tps = startOf(tags);
  return shared.answered(async () => {
    await rules.describeGame(takQuery(setUpStart(tps), tps.split("/").length, main, komi));
    return null;
  }, e => engineProblem(e, (i, why) => moveRefused(...namedMove({ tags, moves: main, marked: [] }, i), why)));
};

/** Throws an engine's failure in a check (EngineFailed) in Takumi's line for it (inSiteWords). */
const failed = (e: unknown): never => { throw inSiteWords(e, ENGINE_NAME); };

/** The engine's files for a load of the Review tab: a review file, a shared review, or a partner's. With none,
 *  Takumi did not start, in its line for it (neededManifest). `load`: the manifest's load, when the page asked for it
 *  before. */
export const manifestToLoad = (load?: Promise<Manifest | null>): Promise<Manifest> => neededManifest(load).catch(failed);

/** The engine's answer on a set-up start: its refusal, or its description with its check. */
export type StartChecked = shared.StartChecked<DescribeReply>;
/** The engine's description of a set-up start, always with its check. */
const describeStart = (rules: Rules, start: string) => async (): Promise<DescribeReply> => {
  const reply = await rules.describe({ position: start, moves: [] });
  shared.checkGiven(reply.check);
  return reply;
};
/** A start by the engine's rules, as the lab board shows it: the engine's refusal when it cannot read the start (its
 *  size, its stacks, its reserves), else its description, with the check whether a game can reach it and the squares
 *  of each reason. */
export const startChecked = (rules: Rules, start: string): Promise<StartChecked> =>
  shared.startChecked(describeStart(rules, start), engineProblem);

/** What is wrong with a set-up start by the engine's rules, or null: the engine reads it, and a game can reach it.
 *  `what` names the start in the problem's words (Unreached). Only the engine's own answer refuses a start: any other
 *  failure of the engine throws (@abstractclass/engine's startCheck.ts, answeredStartProblem). */
export const answeredStartProblem = (rules: Rules, start: string, what: Unreached): Promise<string | null> =>
  shared.answeredStartProblem(describeStart(rules, start), engineProblem, what);

/** A record's check (recordChecked) in a rules worker of its own (inOwnWorker), for a page with no engine pool. A site
 *  with no engine files cannot check, so this and checkStart throw that the engine did not start. An engine that
 *  fails throws (failed). */
export const checkRecord = (record: GameRecord, what?: Unreached): Promise<Checked> =>
  inOwnWorker(r => recordChecked(rulesBy(r), record, what), e => refusal(errorText(e))).catch(failed);

/** What is wrong with a set-up start (answeredStartProblem) by the rules of a worker of its own: the Analysis board's
 *  Import checks a position before the page loads again with it. */
export const checkStart = (start: string): Promise<string | null> =>
  inOwnWorker(r => answeredStartProblem(rulesBy(r), start, "it"), errorText).catch(failed);

/** The end of a checked game as the page shows it: the rules' result when the rules end the game, else the record's.
 *  `differs` is the record's own result when the rules give another: the page names both. */
export function endOf(record: Pick<GameRecord, "result">, outcome: Outcome | null):
  { result: string | null; byRules: Outcome | null; differs: string | null } {
  const own = record.result === "*" ? null : record.result;
  if (!outcome) return { result: own, byRules: null, differs: null };
  return { result: outcome.result, byRules: outcome, differs: own !== null && own !== outcome.result ? own : null };
}
