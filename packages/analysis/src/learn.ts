// The rules of the mode "learning from mistakes" (docs/design/35-learning-from-mistakes.md), with no page and no
// engine: the moments of a review, the verdict on a try, and the steps of the mode. The page (packages/review) shows
// the steps, and the analysis runs the try's search. No function here reads a clock: the time is an input.
//
// The review has one rule for a good turn (design 10), and this mode takes it: the labels choose the moments, and
// judgeTurn gives the verdict. An edge is judged as a turn of one move, which judgeTurn gives to judgeMove.
import { LABEL_VISITS } from "./cache.ts";
import type { Game, GameTypes, Player, PositionInfo } from "./game.ts";
import { BAD_LABELS, type Label } from "./labels.ts";
import { isSameTurn, judgeTurn, labelInTurn, samePosition, trustedLine, valuesAfter, type AfterValues, type Analysis,
         type Review, type Unit } from "./model.ts";

/** The quality labels that make a turn a moment. The sites' pages "How a review works" give them. */
export const MOMENT_LABELS: readonly Label[] = ["mistake", "blunder"];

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
  best: G["move"][]; // the engine's best turn, whole. One move where the engine's line holds no more
  position: G["position"]; // the position at `start`, and its analysis: the value that every try is judged against
  analysis: Analysis<G["move"]>;
}

/** The moments of the side `player`, in the game's order: its turns (or edges) with the label Mistake or Blunder. A turn
 *  with a pass is none: the clock ran out, so the player did not choose it. By edge, that is the pass alone: the player
 *  chose the turn's other edge, and its label judges it alone. A turn from a position with no best turn is none either:
 *  there is no solution to show. The engine's results have one, and an opening book's position can lack it. */
export function momentsOf<G extends GameTypes>(R: Review<G>, unit: Unit, player: Player): Moment<G>[] {
  const items = unit === "turn" ? R.turns
    : R.edges.map(e => ({ ...e, edges: [e], start: e.index, end: e.index + 1, best: e.best && [e.best.edge] }));
  return items.flatMap(({ player: mover, start, end, edges, label, loss, best }) => {
    const moves = edges.flatMap(e => (e.edge == null ? [] : [e.edge as G["move"]]));
    const analysis = R.data.analysis[start];
    if (mover !== player || !label || !MOMENT_LABELS.includes(label) || moves.length < edges.length || !analysis) return [];
    // A record can stop in a turn's middle. The review judges its one edge, but the try is a whole turn, and so is the
    // engine's best turn
    const wholeBest = turnDone({ unit, player }, R.data.positions[end]) ? best
      : analysis.candidates[0]?.line?.slice(0, 2) ?? best;
    if (!wholeBest) return [];
    return [{ unit, player, start, end, moves, label, loss, best: wholeBest, position: R.data.positions[start], analysis }];
  });
}

/** Whether a try is whole with the move into the position `after`: the turn's side has no more to play (the other side
 *  moves next, or the game is over). By edge, each edge is a whole try. */
export const turnDone = (moment: { unit: Unit; player: Player }, after: PositionInfo): boolean =>
  moment.unit === "edge" || after.over || after.player !== moment.player;

/** The move that the hint of the best turn's start points at, with the moves of its turn before it. `right`: the move of
 *  the game's turn that the best turn has too, 0 its first or 1 its second, where the hint goes round it. */
export interface BestStart<M> { move: M; before: M[]; right: 0 | 1 | null }

/** Where the engine's best turn starts, for the hint: its first move. Where the game's turn already has that move, the hint
 *  names the best turn's other one, because a move of the game's turn tells the player nothing (design 35, item 3). After
 *  the game's own first move, that is the first choice of the search there (`middle`). It can differ from the second move
 *  of `best`, which the solution shows: judgeTry accepts both. Another name for the first move counts, where the moment's
 *  analysis knows that the two give one position (samePosition). The game's second move is compared by its name. */
export function bestStart<G extends GameTypes>(game: Pick<Game<G>, "equal">, { moves, best, analysis }: Moment<G>,
                                               middle?: Analysis<G["move"]>): BestStart<G["move"]> {
  const [first, second] = best;
  if (moves.length > 1) {
    const other = samePosition(game, analysis, moves[0], first) ? middle?.candidates[0]?.edge ?? second : undefined;
    if (other !== undefined) return { move: other, before: moves.slice(0, 1), right: 0 };
    if (second !== undefined && game.equal(moves[1], first)) return { move: second, before: [first], right: 1 };
  }
  return { move: first, before: [], right: null };
}

/** A turn (or an edge) of `player` and what the engine sees after it, up to the end of the enemy's next turn: `line` holds
 *  the played moves and those after them, and `answer` the enemy's part. `after`: the position's analysis after the played
 *  moves, whose line counts as far as the search trusts it. `movers`: who plays each of the next `n` moves from the start.
 *  No answer where the game ends there, or the line does not reach the enemy's turn. */
export function withAnswer<M>(player: Player, played: M[], after: Analysis<M> | undefined, movers: (n: number) => Player[]): { line: M[]; answer: M[] } {
  const first = after?.candidates[0], line = [...played, ...(first ? trustedLine(first) : [])], who = movers(line.length);
  const from = who.findIndex((p, k) => k >= played.length && p !== player);
  if (from < 0) return { line: played, answer: [] };
  const back = who.indexOf(player, from), to = back < 0 ? line.length : back;
  return { line: line.slice(0, to), answer: line.slice(from, to) };
}

/** The first look at a try's search: after this many seconds, and at LABEL_VISITS or more. It only accepts. Nielsen's
 *  limit for keeping a person's attention on a task (design 35, item 4). */
export const FIRST_LOOK_SECONDS = 10;
/** The second look: at the review's depth, or after this many seconds and at LABEL_VISITS or more. It accepts or refuses.
 *  The default time limit of the position on screen (design 09). */
export const SECOND_LOOK_SECONDS = 30;
/** The seconds of the next look at a try: the second one's, once the first has been taken (`looked`). */
const nextLook = (looked: boolean): number => (looked ? SECOND_LOOK_SECONDS : FIRST_LOOK_SECONDS);
/** Whether the next look at a try is due by its search's seconds. */
export const lookDue = (seconds: number, looked: boolean): boolean => seconds >= nextLook(looked);

/** How far a try's search is on its way to the next look, from 0 to 1, for the card's progress bar: by the look's seconds
 *  and LABEL_VISITS, whichever is further from its end, or by the review's depth (`depth`), which gives the verdict
 *  sooner. */
export function lookProgress(seconds: number, visits: number, depth: number, looked: boolean): number {
  return Math.min(1, Math.max(visits / depth, Math.min(seconds / nextLook(looked), visits / LABEL_VISITS)));
}

/** A try: its moves in their order, the position after the last, and the analysis after its first move, where there is
 *  one (a turn whose moves are each the first choice of their own search is the engine's best turn). */
export interface Try<G extends GameTypes> { moves: G["move"][]; after: G["position"]; middle?: Analysis<G["move"]> }

/** What is known of the position after a try: its result so far (a search's, the store's or the opening book's), the
 *  seconds that its search has run, without the wait for a worker, and whether that search has ended.
 *
 *  No result under LABEL_VISITS gives a verdict by its values, also when its search has ended. So the caller searches
 *  until the result has LABEL_VISITS, whatever the time limit, or the card waits for ever. Three things leave a result
 *  under it: a time limit on a slow device, a stopped search (the engine off, or a search that gave way) and a shallow
 *  result of the store. A stopped search has not `ended`: it goes on later, and the seconds that it had count
 *  (analysis.svelte.ts, playTry). A search that ends by itself has its budget's visits, also where the engine spent
 *  fewer (analysis.svelte.ts, endedAt), and no review's depth is under LABEL_VISITS. */
export interface TrySearch<M> { result: Analysis<M> | undefined; seconds: number; ended: boolean }
const NO_SEARCH = { result: undefined, seconds: 0, ended: false };

/** The verdict on a try. The engine's best turn (`best`) is accepted and the game's turn (`game`) refused, each with no
 *  search. By edge at a turn's start, each move of the engine's best turn is `best`, as its label is once the turn is
 *  whole (labelInTurn). `otherMove`: such a move that is not the best one by itself, so the card does not call it that.
 *  Any other try is accepted where its label is Good or better, with the win chance that it loses. */
export type Verdict = { kind: "best"; otherMove?: true } | { kind: "game" }
  | { kind: "accepted" | "refused"; loss: number; label: Label };

// Values for a try that has none yet: judgeTurn gives the label Best by the moves alone, whatever these.
const ANY_VALUES: AfterValues = { blueWin: 0.5, blueScore: undefined };

/** The verdict on a whole try, from what is known now. Null: no verdict yet, so the position after the try needs its
 *  search, or more of it (TrySearch). `"deeper"`: the first look did not accept the try, and the search goes on to the
 *  second. The caller then gives `looked`, so that no result between the two looks accepts a try by chance. `depth`: the
 *  review's depth, in visits. A result of that depth, a search that ended, the opening book's values and the game's end
 *  judge the try at once. */
export function judgeTry<G extends GameTypes>(game: Game<G>, moment: Moment<G>, tried: Try<G>, depth: number,
                                              { result, seconds, ended }: TrySearch<G["move"]> = NO_SEARCH,
                                              looked = false): Verdict | "deeper" | null {
  const { player, moves, best, analysis } = moment;
  if (isSameTurn(game, tried.moves, moves)) return { kind: "game" };
  if (isSameTurn(game, tried.moves, best)) return { kind: "best" };
  const values = valuesAfter(tried.after, result, "lead", LABEL_VISITS);
  // `ends` is true so that the label is never Great, whose searches a try does not have
  const judged = judgeTurn(game, player, tried.moves, analysis, tried.middle, values ?? ANY_VALUES, true,
                           undefined, undefined, undefined, "lead", LABEL_VISITS);
  if (judged?.label === "best") return { kind: "best" };
  // By edge, a try that starts a turn can be the second move of the engine's best turn: with the first one after it,
  // the turn is that one. By turn, a try is whole. From a book position this waits for the result, because the book
  // judges an edge between two of its positions
  const startsTurn = !turnDone({ unit: "turn", player }, tried.after);
  const inBest = judged && startsTurn && (!!result || !analysis.book)
    && labelInTurn(game, judged.label, 0, [tried.moves[0], analysis.candidates[0]?.edge ?? null],
                   [analysis, result], LABEL_VISITS) === "best";
  if (inBest) return { kind: "best", otherMove: true };
  if (!judged || !values) return null;
  const last = tried.after.over || !!values.book || ended || (values.visits ?? 0) >= depth
    || seconds >= SECOND_LOOK_SECONDS;
  if (!last && !lookDue(seconds, looked)) return null;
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

/** A hint of a moment, by what it shows: the area map of the game's turn, or where the engine's best turn starts. */
export type Hint = "map" | "kind" | "start";

/** The mode's state for one side. The moments are fixed when the mode opens. */
export interface LearnState<G extends GameTypes> {
  moments: readonly Moment<G>[];
  at: number; // the moment on the card, by its index: the number of moments at the end
  step: LearnStep;
  outcomes: readonly (Outcome | undefined)[]; // by moment, undefined for one that is still open
  verdict: Verdict | undefined; // the last try's, while the card shows it
  looked: boolean; // the try's first look has been taken (judgeTry's `looked`)
  hints: readonly Hint[]; // the hints given at this moment, in their order
  // What the player asked the card for since the step began: a hint, whose words then take the place of the step's, or the
  // step's line on the board (the enemy's answer to a refused turn, or the game's turn after a solved moment)
  asked: "hint" | "line" | undefined;
  tries: number; // the tries with a verdict, and the hints shown, at every moment since the start
  hintsShown: number;
}

/** What happens to the mode:
 *  - `play`: the player played a move of a try, into the position `after`.
 *  - `engine`: the state of the try's search: the engine is off, the search waits for a worker, or it runs. It comes for
 *    each whole try that needs a search, not only when it changes: a new try starts at `waiting`. It is `waiting` too
 *    while the network loads and after the try's search failed (analysis.svelte.ts, tryError): the card then shows the
 *    page's own words for these.
 *  - `judged`: what judgeTry gave for this try, when it is not null. Never a late one of a try taken back or left.
 *  - `back`: the player takes the whole try back, or goes back to the mistake from another position. The board is then at
 *    the moment's start.
 *  - `leave`: the player goes to another position, also by a move after a whole try. A try with no verdict yet is then
 *    dropped.
 *  - `hint`: the next hint. The page knows which ones it has here.
 *  - `lost`: the hint given cannot come: the engine went off, or failed, while the area map was searched, or the map came
 *    and marks no fall. The hint `instead` takes its place, or none does.
 *  - `line`: the card's button for the step's line on the board shows it, or hides it again.
 *  - `solution`, `skip`, `next`, `again`: the card's buttons. `again` starts the same moments from the first. */
export type LearnEvent<G extends GameTypes> =
  { type: "play"; after: G["position"] } | { type: "engine"; now: "off" | "waiting" | "running" }
  | { type: "judged"; verdict: Verdict | "deeper" } | { type: "hint"; hint: Hint } | { type: "lost"; hint: Hint; instead: Hint | null }
  | { type: "line" | "back" | "leave" | "solution" | "skip" | "next" | "again" };

/** The moment waits for a try, and the board is at its start. */
export const OPEN: LearnStep[] = ["find", "refused", "game"];
/** A whole try waits for its verdict. */
export const TRIED: LearnStep[] = ["waiting", "evaluating", "deeper", "off"];
/** The moment is solved, or its solution shows. */
export const DONE: LearnStep[] = ["accepted", "best", "solution"];
/** The steps that know each event: the buttons of the design's table. */
const KNOWN: Record<LearnEvent<GameTypes>["type"], LearnStep[]> = {
  play: [...OPEN, "first"], engine: TRIED, judged: TRIED,
  hint: OPEN, lost: [...OPEN, "first", ...TRIED, "elsewhere"], line: ["refused", ...DONE], solution: [...OPEN, "off"], skip: [...OPEN, "off"],
  back: ["first", ...TRIED, "elsewhere"], leave: [...OPEN, "first", ...TRIED],
  next: DONE, again: ["end"],
};

/** The mode opened on a side's moments (momentsOf): at the first one, or at `none`. */
export const learnStart = <G extends GameTypes>(moments: readonly Moment<G>[]): LearnState<G> => ({
  moments, at: 0, step: moments.length ? "find" : "none", outcomes: moments.map(() => undefined), verdict: undefined,
  looked: false, hints: [], asked: undefined, tries: 0, hintsShown: 0,
});

/** The state after an event. An event that the step does not know changes nothing: the same state comes back. */
export function learnAfter<G extends GameTypes>(s: LearnState<G>, event: LearnEvent<G>): LearnState<G> {
  if (!KNOWN[event.type].includes(s.step)) return s;
  /** The step without a try. */
  const to = (step: LearnStep): LearnState<G> => ({ ...s, step, verdict: undefined, looked: false, asked: undefined });
  const outcome = (o: Outcome) => ({ outcomes: s.outcomes.map((was, k) => (k === s.at ? o : was)) });
  const onward = (): LearnState<G> =>
    ({ ...to(s.at + 1 < s.moments.length ? "find" : "end"), at: s.at + 1, hints: [] });
  switch (event.type) {
    case "play": return to(turnDone(s.moments[s.at], event.after) ? "waiting" : "first");
    case "engine": return { ...s, step: event.now !== "running" ? event.now : s.looked ? "deeper" : "evaluating" };
    case "judged": {
      const { verdict } = event;
      // The look is taken also where its answer comes once the search has stopped: the step stays `waiting` or `off`
      if (verdict === "deeper")
        return s.looked ? s : { ...s, step: s.step === "evaluating" ? "deeper" : s.step, looked: true };
      const solved = verdict.kind === "accepted" || verdict.kind === "best";
      return { ...to(verdict.kind), verdict, tries: s.tries + 1, ...(solved ? outcome("solved") : {}) };
    }
    case "hint": return s.hints.includes(event.hint) ? s
      : { ...s, hints: [...s.hints, event.hint], asked: "hint", hintsShown: s.hintsShown + 1 };
    case "lost": {
      const rest = s.hints.map(h => (h === event.hint ? event.instead : h)).filter(h => h !== null);
      return s.hints.includes(event.hint) ? { ...s, hints: [...new Set(rest)] } : s;
    }
    case "line": return { ...s, asked: s.asked === "line" ? undefined : "line" };
    case "solution": return { ...to("solution"), ...outcome("shown") };
    case "skip": return { ...onward(), ...outcome("skipped") };
    case "next": return onward();
    case "back": return to("find");
    case "leave": return to("elsewhere");
    case "again": return learnStart(s.moments);
  }
}

/** The moment on the card while it has no outcome yet, or null: solved, its solution shown, or no moment left. The page
 *  gives it to the analysis (analysis.svelte.ts, openMoment). */
export const momentOpen = <G extends GameTypes>(s: LearnState<G>): Moment<G> | null =>
  (s.outcomes[s.at] ? null : s.moments[s.at] ?? null);

/** The moments solved, with the solution shown and skipped, each counted apart. */
export function learnCounts<G extends GameTypes>(s: LearnState<G>): Record<Outcome, number> {
  const count = (o: Outcome) => s.outcomes.filter(x => x === o).length;
  return { solved: count("solved"), shown: count("shown"), skipped: count("skipped") };
}
