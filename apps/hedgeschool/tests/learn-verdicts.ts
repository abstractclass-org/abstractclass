// The verdict of learning from mistakes on the tries that the browser tests play (learn-data.ts, cyanotype-learn-data.ts),
// for the unit tests of the two sites (learnTries.test.ts in each site's src/lib/review). The review file is the one that
// the spec opens. Its moments come from the review's own code (review, momentsOf) and each verdict from judgeTry, with
// what the page gives them (packages/analysis/src/analysis.svelte.ts, `data` and `judgeTried`): the twins by position
// (withTwins), the tree's names (sameNodes) and the stored results. No engine starts. A position holds only what these
// read: who moves, the moves played, and on Cyanotype the hands, which the site gives.
import { LABEL_VISITS, readAnalysisKey } from "../../../packages/analysis/src/cache.ts";
import type { Game, GameTypes } from "../../../packages/analysis/src/game.ts";
import { judgeTry, momentsOf } from "../../../packages/analysis/src/learn.ts";
import { review, withTwins, type Analysis, type Unit } from "../../../packages/analysis/src/model.ts";
import { sameNodes } from "../../../packages/analysis/src/tree.ts";
import { moverOf } from "../../../packages/analysis/src/turns.ts";
import type { ReviewFileInput } from "./review-file.ts";

/** A verdict by its kind, or null: the try waits for the engine. */
type Kind = "best" | "game" | "accepted" | "refused" | null;
/** What a spec plays at one mistake: the review file that it opens, the moves before the mistake's turn, and each try by
 *  its name in the data, its moves and the verdict that the spec expects. `unit`: what the review judges by, a turn where
 *  the case names none. */
export interface LearnCase { spec: string; file: ReviewFileInput; start: number; unit?: Unit; tries: [name: string, turn: string[], expected: Kind][] }
/** A site's game: the moves of a record by their names, and what the game adds to the position after `moves`. */
export interface LearnSite<G extends GameTypes> {
  game: Game<G>;
  movesOf: (record: string) => string[];
  position?: (moves: string[]) => Partial<G["position"]>;
}

/** The tries of a case whose verdict is another than the spec expects, each with the best turn there. */
export function wrongTries<G extends GameTypes>({ game, movesOf, position }: LearnSite<G>, { file, start, unit = "turn", tries }: LearnCase): string[] {
  type M = G["move"];
  if (typeof file === "string") throw new Error(`${file}: a file that learnFile makes`);
  const { record, review: { visits: depth }, analyses } = JSON.parse(file.buffer.toString()) as
    { record: string; review: { visits: number }; analyses: [string, Analysis<M>][] };
  const moves = movesOf(record), results = new Map<string, Analysis<M>>(); // the deepest, by the position's moves
  for (const [key, a] of analyses) {
    const k = readAnalysisKey(key);
    if (!k.map && a.visits > (results.get(k.moves)?.visits ?? 0)) results.set(k.moves, a);
  }
  // `over` stays false: the last move of a whole game then has no label, and no case is there
  const positionAt = (n: number) => ({ player: moverOf(n).player, over: false, scores: [0, 0], count: n }) as G["position"];
  const positions = Array.from({ length: moves.length + 1 }, (_, n) => ({ ...positionAt(n), ...position?.(moves.slice(0, n)) }));
  const onLine = (path: string[]) => path.length <= moves.length && path.every((name, k) => name === moves[k]);
  const next = (path: string[]) => (onLine(path) ? moves.slice(path.length, path.length + 1) : []);
  const resultAt = (path: string[]) => {
    const a = results.get(path.join(" "));
    return a && onLine(path) ? withTwins(game, a, positions[path.length], next(path).map(game.parseMove)) : a;
  };
  const played = moves.map((name, n) => ({ player: moverOf(n).player, edge: game.parseMove(name) }) as G["played"]);
  const R = review(game, { players: { blue: "Blue", red: "Red" }, result: { blue: 0, red: 0 }, moves: played, positions,
                           analysis: positions.map((_, n) => resultAt(moves.slice(0, n))) }, "lead", LABEL_VISITS);
  const moment = momentsOf(R, unit, positions[start].player).find(m => m.start === start);
  if (!moment) return [`no mistake starts after ${start} moves`];
  /** The path of a turn from the mistake, along the tree's moves. */
  const pathOf = (turn: string[]) => sameNodes([...moves.slice(0, start), ...turn], next, (path, name) =>
    (game.afterKey && onLine(path) ? game.afterKey(game.parseMove(name), positions[path.length]) : null));
  const turnOf = (path: string[]) => path.slice(start).map(game.parseMove);
  const bestTurn = moment.best.map(m => game.moveName(m)), best = turnOf(pathOf(bestTurn));
  return tries.flatMap(([name, turn, expected]) => {
    const path = pathOf(turn), middle = resultAt(path.slice(0, -1));
    const verdict = judgeTry(game, { ...moment, best }, { moves: turnOf(path), after: positionAt(path.length), middle }, depth,
                             { result: resultAt(path), seconds: 0, ended: false });
    const kind = verdict && typeof verdict === "object" ? verdict.kind : verdict;
    return kind === expected ? [] : [`with the best turn ${bestTurn.join(" ")}, the try ${name} (${turn.join(" ")}) has the ` +
                                     `verdict ${kind ?? "none"}, and the spec expects ${expected ?? "none"}`];
  });
}
