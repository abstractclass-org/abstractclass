// A record's check by the engine's rules (design 33, item 11), before the import page or the Analysis board opens it,
// and before the player's games keep it (game/import.ts): a set-up start (its `Position` tag) must be a position that a
// game can reach (the engine's position check, protocol 0.8.0), the engine plays each move of the record
// (describe_game) from its start, in the engine's form, and each capture mark must be what its move did
// (checkCaptures). The review checks its game so too, from its analysis's moves. The board editor and a start alone
// (a link, a file, the Import) take the start's check (startChecked). The notation's reader refuses a start that it cannot
// read (startInEngineForm). Else only the engine's answer refuses a record or a position (@abstractclass/engine's
// startCheck.ts, answered): a failure of the engine throws an EngineFailed, in StampDuty's line for the failure
// (inSiteWords), which the page shows. It is no refusal of the game.
import { EngineError, neededManifest, type EngineWorker, type Manifest } from "@abstractclass/engine/client.ts";
import { errorText } from "@abstractclass/engine/errors.ts";
import { inOwnWorker } from "@abstractclass/engine/ownWorker.ts";
import { positionQuery, unreached, type PositionCheck, type Unreached } from "@abstractclass/engine/protocol.ts";
import * as shared from "@abstractclass/engine/startCheck.ts";
import { inSiteWords } from "@abstractclass/site/engineLines.ts";
import type { DescribeReply, GamePosition, HexReason } from "#lib/board/described.ts";
import { PLAYER_NAMES } from "#lib/board/position.ts";
import { checkCaptures, effectOf, type Checked } from "#lib/game/check.ts";
import { moveText } from "#lib/game/notation.ts";
import { enginePosition, moveTurn, setUpStart } from "#lib/game/position.ts";
import { startTags, type GameRecord } from "#lib/game/record.ts";
import type { BroughtLine } from "@abstractclass/analysis/broughtCheck.ts";
import { illegalMoveProblem, moveRefused } from "@abstractclass/record/check.ts";
import { refusedBox } from "@abstractclass/record/record.ts";
import { ENGINE_NAME } from "#lib/site.ts";
import { blueprints } from "./blueprints.ts";

/** Every position of a game from its start: the engine's describe_game on the moves, one more position than moves.
 *  `start` is a set-up start in the notation (position.ts), or none for the standard start. */
export type DescribeGame = (moves: string[], start?: string) => Promise<GamePosition[]>;
/** The engine's check of a set-up start in the notation, whether a game can reach it: describe's check (protocol
 *  0.8.0). It throws the engine's refusal of a start that it cannot read. */
export type CheckOf = (start: string) => Promise<PositionCheck<HexReason>>;
/** The engine's rules that the checks use: a page's rules worker, its pool's (pool.rules), or a test's engine. */
export interface Rules { describeGame: DescribeGame; checkOf: CheckOf }
/** A set-up start in the engine's form. A start that does not read, or that the engine's form cannot hold
 *  (enginePosition), is a refusal of the position, in the reader's words, as an engine that takes the start as it is
 *  written gives it. It is no failure of the engine. The reader refuses with a plain Error: another kind (a TypeError)
 *  is a fault of the site's code, which stays a failure, with its report. */
function startInEngineForm(start: string): string {
  try {
    return enginePosition(start);
  } catch (e) {
    if ((e as Error).constructor !== Error) throw e;
    throw new EngineError({ id: "", error: errorText(e), field: "position" });
  }
}

/** The rules of an engine's rules worker (a test gives its engine in Node the same two calls). The engine package takes
 *  only a 0.8.x module for Cyanotype, and 0.8.0's describe always gives the check, so a reply without one is an error,
 *  not a position that passes. */
export const rulesBy = (rules: Pick<EngineWorker, "describeGame" | "describe">): Rules => ({
  describeGame: async (moves, start) =>
    (await rules.describeGame<GamePosition>(positionQuery(start ? startInEngineForm(start) : null, moves))).reply.positions,
  checkOf: async start =>
    shared.checkGiven((await rules.describe<DescribeReply>({ position: startInEngineForm(start), moves: [] })).reply.check),
});

/** An engine's refusal as a page shows it: the engine's words without the name of the query's field, and the players'
 *  names for its numbers ("player 0's blueprints" are Blue's). */
export function engineProblem(e: unknown): string {
  const text = e instanceof EngineError ? e.error : errorText(e);
  return text.replace(/\bplayer ([01])(?='s|\b)/g, (_, p: string) => PLAYER_NAMES[Number(p)]);
}

/** A record by the engine's rules: what is wrong with it, or null (a start that the engine refuses or that no game
 *  reaches, a move that the engine refuses, which the site's words name with its number and turn as the record gives
 *  them (illegalMoveProblem), or a capture mark that the move does not confirm), and each move's capture
 *  mark, from what the engine's rules say that it did. No marks when the engine refuses the start or a move. `what`
 *  names the start in the problem's words (Unreached). An engine that fails throws (failed). */
export async function recordChecked(rules: Rules, record: GameRecord, what: Unreached = "its start"): Promise<Checked> {
  return shared.answered<Checked>(async () => {
    const start = setUpStart(record.tags.Position);
    const problem = start ? unreached(await rules.checkOf(start), what) : null;
    if (problem) return { problem, captures: [], about: "position" };
    const { positions: ps, refused: i } = await playLine(rules, record.moves, start);
    if (!ps) {
      const move = moveText(record.moves[i], record.marked[i] ?? null);
      return { problem: illegalMoveProblem("Move", i, move, moveTurn(record, i)), captures: [], about: "moves" };
    }
    return checkCaptures(record, record.moves.map((m, i) => effectOf(blueprints.played(m, ps[i], ps[i + 1]).did)));
  }, e => ({ problem: engineProblem(e), captures: [], about: refusedBox(e) })).catch(failed);
}

/** Throws an engine's failure in a check (EngineFailed) in StampDuty's line for it (inSiteWords). */
const failed = (e: unknown): never => { throw inSiteWords(e, ENGINE_NAME); };

/** The engine's files for a load of the Review tab: a review file, a shared review, or a partner's. With none,
 *  StampDuty did not start, in its line for it (neededManifest). `load`: the manifest's load, when the page asked for it
 *  before. */
export const manifestToLoad = (load?: Promise<Manifest | null>): Promise<Manifest> => neededManifest(load).catch(failed);

/** Whether an error is the engine's refusal of a move of the query's moves. */
const refusesMove = (e: unknown): boolean => e instanceof EngineError && e.field === "moves";

/** The first move of `moves` that the engine refuses, counted from 0, or null when it refuses none. The engine's
 *  refusal does not give the move's number in a field, and its message is for the engine's users, so the site does
 *  not read it: the engine plays the moves up to each move, and the shortest run that it refuses ends with that
 *  move. A run that holds a refused move is refused, so a binary search finds it: about 7 runs for 120 moves. */
async function firstRefused(rules: Rules, moves: string[], start?: string): Promise<number | null> {
  const refused = (n: number): Promise<boolean> => rules.describeGame(moves.slice(0, n), start).then(() => false, e => {
    if (!refusesMove(e)) throw e;
    return true;
  });
  let lo = 1, hi = moves.length + 1; // the shortest refused run has from lo to hi - 1 moves, or none when it is hi
  while (lo < hi) {
    const mid = (lo + hi) >> 1;
    if (await refused(mid)) hi = mid;
    else lo = mid + 1;
  }
  return lo <= moves.length ? lo - 1 : null;
}

/** Plays `moves` from `start` by the engine's rules: their positions, or the first move refused, counted from 0.
 *  Throws any other error of the engine. */
async function playLine(rules: Rules, moves: string[], start?: string):
    Promise<{ positions: GamePosition[]; refused?: undefined } | { positions?: undefined; refused: number }> {
  try {
    return { positions: await rules.describeGame(moves, start) };
  } catch (e) {
    const refused = refusesMove(e) ? await firstRefused(rules, moves, start) : null;
    if (refused === null) throw e;
    return { refused };
  }
}

/** What is wrong with the main line of a link or of an analysis file by the engine's rules, or null
 *  (@abstractclass/analysis's broughtCheck.ts): the move that they refuse, named as a record's. An engine that fails
 *  throws an EngineFailed. */
export const lineProblem = (rules: Rules, { main, start }: BroughtLine): Promise<string | null> =>
  shared.answered(async () => {
    const from = setUpStart(start), { refused: i } = await playLine(rules, main, from);
    return i === undefined ? null
      : moveRefused("Move", i, moveText(main[i], null), moveTurn({ tags: startTags(from), moves: main }, i));
  }, engineProblem);

/** What is wrong with a record by the engine's rules, or null (recordChecked). */
export const recordProblem = async (rules: Rules, record: GameRecord, what?: Unreached): Promise<string | null> =>
  (await recordChecked(rules, record, what)).problem;

/** The engine's answer on a set-up start: its refusal, or its check. */
export type StartChecked = { refused: string; check: null } | { refused: null; check: PositionCheck<HexReason> };
/** A set-up start by the engine's rules, as the board editor shows it: the engine's refusal when it cannot read the
 *  start (the hands, the frames, the board's size), else null and its check, whether a game can reach it, with the
 *  hexes of each reason. */
export async function startChecked(rules: Rules, start: string): Promise<StartChecked> {
  const { refused, reply } = await shared.startChecked(() => rules.checkOf(start), engineProblem);
  return refused === null ? { refused, check: reply } : { refused, check: null };
}

/** What is wrong with a set-up start by the engine's rules, or null: the engine reads it, and a game can reach it.
 *  `what` names the start in the problem's words: "it" for a position alone, "its start" for a link's or a file's. Only
 *  the engine's own answer refuses a start: any other failure of the engine throws (@abstractclass/engine's
 *  startCheck.ts, answeredStartProblem). */
export const answeredStartProblem = (rules: Rules, start: string, what: Unreached): Promise<string | null> =>
  shared.answeredStartProblem(async () => ({ check: await rules.checkOf(start) }), engineProblem, what);

/** A record's check (recordChecked) in a rules worker of its own (inOwnWorker), for a page with no engine pool. A site
 *  with no engine files cannot check, so this and the two checks below throw that the engine did not start, as Hedge
 *  School's checks do. An engine that fails throws (failed). */
export const checkRecord = (record: GameRecord, what?: Unreached): Promise<Checked> =>
  inOwnWorker(r => recordChecked(rulesBy(r), record, what), e => ({ problem: errorText(e), captures: [] })).catch(failed);
/** A record's check with each move's capture mark (recordChecked), in a rules worker of its own: the player's games
 *  keep the record with its marks (game/import.ts). `manifest`: the engine's files, when the caller has them. */
export const checkRecordMarks = (record: GameRecord, manifest?: Manifest): Promise<Checked> =>
  inOwnWorker(r => recordChecked(rulesBy(r), record), e => ({ problem: errorText(e), captures: [] }), manifest)
    .catch(failed);
/** A set-up start's check (answeredStartProblem) in a rules worker of its own. */
export const checkStart = (start: string): Promise<string | null> =>
  inOwnWorker(r => answeredStartProblem(rulesBy(r), start, "it"), errorText).catch(failed);
