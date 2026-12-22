// The rules of the mode "learning from mistakes" (docs/design/35-learning-from-mistakes.md), with no page and no
// engine: the moments of a review, the verdict on a try, and the steps of the mode. The page (packages/review) shows
// the steps, and the analysis runs the try's search. No function here reads a clock: the time is an input.
//
// The review has one rule for a good turn (design 10), and this mode takes it: the labels choose the moments, and
// judgeTurn gives the verdict. An edge is judged as a turn of one move, which judgeTurn gives to judgeMove.
import { LABEL_VISITS } from "./cache.ts";
import type { Game, GameTypes, Player, PositionInfo } from "./game.ts";
import { BAD_LABELS, type Label } from "./labels.ts";
import { judgeTurn, valuesAfter, type AfterValues, type Analysis, type Review, type Unit } from "./model.ts";

/** The quality labels that make a turn a moment. */
const MOMENT_LABELS: readonly (Label | null)[] = ["mistake", "blunder"];

/** A moment: a turn of the side reviewed that the player tries again, or an edge where the review judges by edge
 *  (`unit`). It leads from position `start` to position `end`, and a try starts at `start`. */
export interface Moment<G extends GameTypes> {
  unit: Unit;
  player: Player;
  start: number;
  end: number;
  moves: G["move"][]; // the game's turn, in its order
  label: Label;
  loss: number; // the win chance that the game's turn lost
  best: G["move"][] | undefined; // the engine's best turn. One move where the engine's line holds no more
  position: G["position"]; // the position at `start`, and its analysis: the value that every try is judged against
  analysis: Analysis<G["move"]>;
}

/** The moments of the side `player`, in the game's order: its turns (or edges) with the label Mistake or Blunder. A turn
 *  with a pass is none: the clock ran out, so the player did not choose it. By edge, that is the pass alone. */
export function momentsOf<G extends GameTypes>(R: Review<G>, unit: Unit, player: Player): Moment<G>[] {
  const items = unit === "turn" ? R.turns
    : R.edges.map(e => ({ ...e, edges: [e], start: e.index, end: e.index + 1, best: e.best && [e.best.edge] }));
  return items.flatMap(({ player: mover, start, end, edges, label, loss, best }) => {
    const moves = edges.flatMap(e => (e.edge == null ? [] : [e.edge as G["move"]]));
    const analysis = R.data.analysis[start];
    if (mover !== player || !label || !MOMENT_LABELS.includes(label) || moves.length < edges.length || !analysis) return [];
    return [{ unit, player, start, end, moves, label, loss, best, position: R.data.positions[start], analysis }];
  });
}

/** Whether a try is whole with the move into the position `after`: the turn's side has no more to play (the other side
 *  moves next, or the game is over). By edge, each edge is a whole try. */
export const turnDone = <G extends GameTypes>(moment: Moment<G>, after: PositionInfo): boolean =>
  moment.unit === "edge" || after.over || after.player !== moment.player;

/** Whether two turns from the position `before` are the same turn: the same moves in their order, or one key (the
 *  game's `turnKey`, where null is not known and so not the same). In a game with no such rule, the same two moves in
 *  either order. */
function isSameTurn<G extends GameTypes>(game: Game<G>, a: G["move"][], b: G["move"][],
                                         before: G["position"]): boolean {
  const same = (x: G["move"][], y: G["move"][]) => x.length === y.length && x.every((m, k) => game.equal(m, y[k]));
  if (same(a, b)) return true;
  if (!game.turnKey) return same(a, b.toReversed());
  const key = game.turnKey(a, before);
  return key !== null && key === game.turnKey(b, before);
}

/** The first look at a try's search: after this many seconds, and at LABEL_VISITS or more. It only accepts. Nielsen's
 *  limit for keeping a person's attention on a task (design 35, item 4). */
export const FIRST_LOOK_SECONDS = 10;
/** The second look: at the review's depth, or after this many seconds and at LABEL_VISITS or more. It accepts or refuses.
 *  The default time limit of the position on screen (design 09). */
export const SECOND_LOOK_SECONDS = 30;

/** A try: its moves in their order, the position after the last, and the analysis after its first move, where there is
 *  one (a turn whose moves are each the first choice of their own search is the engine's best turn). */
export interface Try<G extends GameTypes> { moves: G["move"][]; after: G["position"]; middle?: Analysis<G["move"]> }

/** What is known of the position after a try: its result so far (a search's, the store's or the opening book's), the
 *  seconds that its search has run, without the wait for a worker, and whether that search has ended. */
export interface TrySearch<M> { result: Analysis<M> | undefined; seconds: number; ended: boolean }
const NO_SEARCH = { result: undefined, seconds: 0, ended: false };

/** The verdict on a try. The engine's best turn (`best`) is accepted and the game's turn (`game`) refused, each with no
 *  search. Any other is accepted where its label is Good or better, with the win chance that it loses. */
export type Verdict = { kind: "best" | "game" } | { kind: "accepted" | "refused"; loss: number; label: Label };

// Values after a try that has none yet, for isBestTurn: judgeTurn gives the label Best by the moves alone, whatever these.
const ANY_VALUES: AfterValues = { blueWin: 0.5, blueScore: undefined };
/** Whether the try is the engine's best turn: the same turn, or a turn that judgeTurn calls Best. */
function isBestTurn<G extends GameTypes>(game: Game<G>, moment: Moment<G>, { moves, middle }: Try<G>): boolean {
  const { player, best, position, analysis } = moment;
  if (best && isSameTurn(game, moves, best, position)) return true;
  return judgeTurn(game, player, moves, analysis, middle, ANY_VALUES, true, undefined, undefined, undefined, "lead",
                   LABEL_VISITS)?.label === "best";
}

/** The verdict on a whole try, from what is known now. Null: no verdict yet, so the position after the try needs its
 *  search, or more of it. `"deeper"`: the first look did not accept the try, and the search goes on to the second. The
 *  caller then gives `looked`, so that no result between the two looks accepts a try by chance. `depth`: the review's
 *  depth, in visits. A result of that depth, a search that ended, the opening book's values and the game's end judge
 *  the try at once. */
export function judgeTry<G extends GameTypes>(game: Game<G>, moment: Moment<G>, tried: Try<G>, depth: number,
                                              { result, seconds, ended }: TrySearch<G["move"]> = NO_SEARCH,
                                              looked = false): Verdict | "deeper" | null {
  const { player, moves, position, analysis } = moment, { over } = tried.after;
  if (isSameTurn(game, tried.moves, moves, position)) return { kind: "game" };
  if (isBestTurn(game, moment, tried)) return { kind: "best" };
  const values = valuesAfter(tried.after, result, "lead", LABEL_VISITS);
  if (!values) return null;
  const last = over || !!values.book || ended || (values.visits ?? 0) >= depth || seconds >= SECOND_LOOK_SECONDS;
  if (!last && (looked || seconds < FIRST_LOOK_SECONDS)) return null;
  const judged = judgeTurn(game, player, tried.moves, analysis, tried.middle, values, over, undefined, undefined, undefined,
                           "lead", LABEL_VISITS);
  if (!judged) return null;
  const { loss, label } = judged;
  if (!BAD_LABELS.includes(label)) return { kind: "accepted", loss, label };
  return last ? { kind: "refused", loss, label } : "deeper";
}

/** The steps of the mode: the states of the design's table (item 3).
 *  - `none`: the side has no moments.
 *  - `find`: a moment waits for a try.
 *  - `first`: the try's first edge is played, and its turn goes on.
 *  - `waiting`, `evaluating`, `deeper`, `off`: the try waits for its verdict. Its search waits for a worker, runs, runs on
 *    after a first look that did not accept the try, or cannot run because the engine is off.
 *  - `refused`, `game`: the try was refused, `game` as the game's own turn. The moment waits for another try.
 *  - `accepted`, `best`: the moment is solved, `best` with the engine's best turn.
 *  - `solution`: the solution shows.
 *  - `elsewhere`: the player went to another position before the moment had an outcome.
 *  - `end`: each moment has an outcome. */
export type LearnStep = "none" | "find" | "first" | "waiting" | "evaluating" | "deeper" | "off" | "refused" | "game"
  | "accepted" | "best" | "solution" | "elsewhere" | "end";

/** How a moment ended: the player solved it, saw the solution, or skipped it. */
export type Outcome = "solved" | "shown" | "skipped";

/** The mode's state for one side. The moments are fixed when the mode opens. */
export interface LearnState<G extends GameTypes> {
  moments: readonly Moment<G>[];
  at: number; // the moment on the card, by its index: the number of moments at the end
  step: LearnStep;
  outcomes: readonly (Outcome | undefined)[]; // by moment, undefined for one that is still open
  verdict: Verdict | undefined; // the last try's, while the card shows it
  looked: boolean; // the try's first look has been taken (judgeTry's `looked`)
  hints: number; // the hints that show at this moment
  tries: number; // the tries with a verdict, and the hints shown, at every moment since the start
  hintsShown: number;
}

/** What happens to the mode:
 *  - `play`: the player played a move of a try, into the position `after`.
 *  - `engine`: the state of the try's search: the engine is off, the search waits for a worker, or it runs.
 *  - `judged`: what judgeTry gave for the try, when it is not null.
 *  - `back`: the player takes the try back, or goes back to the mistake from another position.
 *  - `leave`: the player goes to another position. A try with no verdict yet is then dropped.
 *  - `hint`: the next hint, of the `of` hints that the page has here.
 *  - `solution`, `skip`, `next`, `again`: the card's buttons. `again` starts the same moments from the first. */
export type LearnEvent<G extends GameTypes> =
  { type: "play"; after: G["position"] } | { type: "engine"; now: "off" | "waiting" | "running" }
  | { type: "judged"; verdict: Verdict | "deeper" } | { type: "hint"; of: number }
  | { type: "back" | "leave" | "solution" | "skip" | "next" | "again" };

const OPEN: LearnStep[] = ["find", "refused", "game"]; // the moment waits for a try
const TRIED: LearnStep[] = ["waiting", "evaluating", "deeper", "off"]; // a whole try waits for its verdict
/** The steps that know each event: the buttons of the design's table. */
const KNOWN: Record<LearnEvent<GameTypes>["type"], LearnStep[]> = {
  play: [...OPEN, "first"], engine: TRIED, judged: TRIED,
  hint: OPEN, solution: [...OPEN, "off"], skip: [...OPEN, "off"],
  back: ["first", ...TRIED, "elsewhere"], leave: [...OPEN, "first", ...TRIED],
  next: ["accepted", "best", "solution"], again: ["end"],
};

/** The mode opened on a side's moments (momentsOf): at the first one, or at `none`. */
export const learnStart = <G extends GameTypes>(moments: readonly Moment<G>[]): LearnState<G> => ({
  moments, at: 0, step: moments.length ? "find" : "none", outcomes: moments.map(() => undefined), verdict: undefined,
  looked: false, hints: 0, tries: 0, hintsShown: 0,
});

/** The state after an event. An event that the step does not know changes nothing: the same state comes back. */
export function learnAfter<G extends GameTypes>(s: LearnState<G>, event: LearnEvent<G>): LearnState<G> {
  if (!KNOWN[event.type].includes(s.step)) return s;
  /** The step without a try. */
  const to = (step: LearnStep): LearnState<G> => ({ ...s, step, verdict: undefined, looked: false });
  const outcome = (o: Outcome) => ({ outcomes: s.outcomes.map((was, k) => (k === s.at ? o : was)) });
  const onward = (): LearnState<G> =>
    ({ ...to(s.at + 1 < s.moments.length ? "find" : "end"), at: s.at + 1, hints: 0 });
  switch (event.type) {
    case "play": return to(turnDone(s.moments[s.at], event.after) ? "waiting" : "first");
    case "engine": return { ...s, step: event.now !== "running" ? event.now : s.looked ? "deeper" : "evaluating" };
    case "judged": {
      const { verdict } = event;
      if (verdict === "deeper") return s.step === "evaluating" ? { ...s, step: "deeper", looked: true } : s;
      const solved = verdict.kind === "accepted" || verdict.kind === "best";
      return { ...to(verdict.kind), verdict, tries: s.tries + 1, ...(solved ? outcome("solved") : {}) };
    }
    case "hint": return s.hints < event.of ? { ...s, hints: s.hints + 1, hintsShown: s.hintsShown + 1 } : s;
    case "solution": return { ...to("solution"), ...outcome("shown") };
    case "skip": return { ...onward(), ...outcome("skipped") };
    case "next": return onward();
    case "back": return to("find");
    case "leave": return to("elsewhere");
    case "again": return learnStart(s.moments);
  }
}

/** The moments solved, with the solution shown and skipped, each counted apart. */
export function learnCounts<G extends GameTypes>(s: LearnState<G>): Record<Outcome, number> {
  const count = (o: Outcome) => s.outcomes.filter(x => x === o).length;
  return { solved: count("solved"), shown: count("shown"), skipped: count("skipped") };
}
