// The mode "learning from mistakes" on the review's page (docs/design/35-learning-from-mistakes.md): its state, what
// the player's moves and steps do to it, and what the page leaves out while a moment is not solved. The rules are the
// analysis's (learn.ts), and so is the try's search (analysis.svelte.ts, playTry). The view (ReviewView.svelte) asks
// this class what to leave out, and LearnCard.svelte shows the card. A page makes it as its component starts: its
// effects are the page's.
import { untrack } from "svelte";
import type { Game, GameTypes, Player } from "@abstractclass/analysis/game.ts";
import { bestStart, DONE, learnAfter, learnStart, lookProgress, momentOpen, momentsOf, OPEN, TRIED, turnDone, withAnswer,
         type Hint, type LearnEvent, type LearnState, type LearnStep, type Moment } from "@abstractclass/analysis/learn.ts";
import { isSameTurn, type Review, type Unit } from "@abstractclass/analysis/model.ts";
import { pathKey, sharedLength } from "@abstractclass/analysis/tree.ts";
import type { MoveKind } from "./game.ts";
import { learnEndParams, type LearnEnd } from "./learnEvents.ts";
import type { ReviewGame } from "./ReviewView.svelte";

/** Whether the area map of a moment's turn can be a hint: its two maps are there (`ready`), or come once the board shows
 *  it, from the page's short searches (`comes`). Else it is none: they mark no fall (`empty`), or cannot come (`none`). */
export type MapHint = "ready" | "comes" | "empty" | "none";

/** What the mode reads of the view, and how it moves the board. */
export interface LearnPage<G extends GameTypes> {
  view: Pick<Game<G>, "equal" | "moveName" | "parseMove" | "afterKey">
    & { lineMovers(position: G["position"], n: number): Player[]; kindOf?(move: G["move"], position: G["position"]): MoveKind | null };
  review(): Review<G>;
  game(): Pick<ReviewGame<G>, "openMoment" | "playTry" | "dropTry" | "trySeconds" | "tryError" | "analysisOf" | "positionAt"> | undefined;
  unit(): Unit;
  names(): string[]; // the game's moves by their names
  path(): string[]; // the position on screen
  depth(): number; // the review's depth, in visits
  /** What the moments and their labels depend on: "Review by", "Review for", the network and the depth. A change closes
   *  the mode, and so does another analysis of the game (Review again), whose results the moments did not come from. */
  settings(): string;
  mapHint(moment: Moment<G>): MapHint;
  rings: boolean; // the board can mark where a move starts (the view game's `startOf`)
  showBoard(): void; // the board comes into view, where the card is under it (a phone): the card drew on it
  go(path: string[]): void; // the board goes to a position of the tree
  playLine(path: string[]): Promise<void>; // adds a line to the tree, as a click on the engine's line does, and goes there
  ended(end: LearnEnd): void; // one time that the mode was open has ended, after one try or more (the event `learn_end`)
}

/** Whether the player played a whole try, the waits for the verdicts that needed a search, in milliseconds, and the wait
 *  of the try on the board: its milliseconds until the engine last went off, since when it goes on (performance.now, or
 *  null while the engine is off), and whether its search has run. */
interface Count { tried: boolean; waits: number[]; wait: { ms: number; since: number | null; ran: boolean } }
const noWait = (): Count["wait"] => ({ ms: 0, since: null, ran: false });
const newCount = (): Count => ({ tried: false, waits: [], wait: noWait() });

/** A try is on the board, with no verdict yet. */
const TRYING: LearnStep[] = ["first", ...TRIED];

export class LearnMode<G extends GameTypes> {
  readonly #page: LearnPage<G>;
  #state = $state.raw<LearnState<G> | null>(null); // null: the mode is closed
  #try = $state.raw<string[]>([]); // the last try: its line from the game's start
  player = $state<Player>(0); // whose mistakes
  /** What `learn_end` needs beside the state, for this time that the mode is open. Null before the mode first opens, and
   *  once the event went: what the player does then counts no more. */
  #count: Count | null = null;

  /** The moment on the card while it has no outcome. */
  readonly moment = $derived.by((): Moment<G> | null => (this.#state && momentOpen(this.#state)));
  /** The moment on the card, also once it has its outcome. */
  readonly #shown = $derived.by((): Moment<G> | null => this.#state?.moments[this.#state.at] ?? null);
  /** The path of that moment's start. */
  readonly start = $derived.by(() => this.#page.names().slice(0, this.moment?.start ?? 0));
  readonly trying = $derived.by(() => !!this.#state && TRYING.includes(this.#state.step));
  /** Every moment with no outcome: the page leaves out the answer of each. */
  readonly #unsolved = $derived.by((): Moment<G>[] => this.#state?.moments.filter((_, k) => !this.#state!.outcomes[k]) ?? []);

  constructor(page: LearnPage<G>) {
    this.#page = page;
    // First, so that no other effect opens a moment of the old results on the new analysis. A try on the board ends: the
    // new analysis lacks its positions
    const settings = $derived(page.settings());
    $effect(() => { void settings; void page.game(); untrack(() => this.close()); });
    $effect(() => {
      const moment = this.moment, game = page.game();
      untrack(() => game?.openMoment(moment));
    });
    $effect(() => { const game = page.game(); return () => game?.openMoment(null); }); // the view goes
    $effect(() => () => this.ends());
    // The map of a hint given: it cannot come any more, or it came and marks no fall, so that the card's words would not be
    // true. A map that was there stays the hint, also where the player then sets a smallest value that marks no fall.
    let had: MapHint | null = null;
    $effect(() => {
      const m = this.moment, now = m && this.#state?.hints.includes("map") ? page.mapHint(m) : null;
      const lost = now === "none" || (now === "empty" && had === "comes");
      had = now;
      if (m && lost) untrack(() => this.#after({ type: "lost", hint: "map", instead: this.#hintsOf(m)[0] ?? null }));
    });
  }

  /** The mode's state, or null while it is closed. */
  get state(): LearnState<G> | null { return this.#state; }
  /** The board is at the start of the moment on the card, which waits for a try. */
  get atStart(): boolean { return !!this.#state && OPEN.includes(this.#state.step); }
  /** The game's turn, which the board draws faintly at the start of the moment on the card. */
  get ghost(): G["move"][] { return this.atStart ? this.moment?.moves ?? [] : []; }
  /** The try's first move, by its name. */
  get first(): string { return this.#try.at(-1) ?? ""; }
  /** The engine's failure that ended the try's search, or "" (analysis.svelte.ts, tryError). */
  get error(): string { return this.trying ? this.#page.game()?.tryError(this.#try) ?? "" : ""; }
  /** How far the try's search is on its way to the next look, from 0 to 1, or null while none runs. */
  get progress(): number | null {
    const s = this.#state, game = this.#page.game();
    if (!game || (s?.step !== "evaluating" && s?.step !== "deeper")) return null;
    return lookProgress(game.trySeconds(this.#try), game.analysisOf(this.#try)?.visits ?? 0, this.#page.depth(), s.looked);
  }

  // --- The steps

  /** Opens the mode on a side's mistakes, as the review has them now, at the first one. The other side's, while it is
   *  open, end there. */
  open(player: Player) {
    this.close();
    this.player = player;
    this.#count = newCount();
    this.#state = learnStart(momentsOf(this.#page.review(), this.#page.unit(), player));
    this.toMistake();
  }
  close() {
    this.ends();
    this.#leaveTry();
    this.#state = null;
  }
  /** The board goes to the start of the moment on the card, if one is open: the try is taken back, or the player comes
   *  back from another position (moved). */
  toMistake() { if (this.moment) this.#page.go(this.start); }
  skip() { this.#leaveTry(); this.#after({ type: "skip" }); this.toMistake(); }
  next() { this.#after({ type: "next" }); this.toMistake(); }
  again() { this.#count = newCount(); this.#after({ type: "again" }); this.toMistake(); }
  /** Shows the solution: the engine's best turn, played as a variation, as a click on the engine's line plays it. */
  async solution() {
    const moment = this.moment;
    if (!moment) return;
    this.#leaveTry();
    const line = [...this.start, ...moment.best.map(m => this.#page.view.moveName(m))];
    this.#after({ type: "solution" });
    await this.#page.playLine(line);
  }

  /** Whether the player's own next move is a move of a try: the board is at the moment's start, or in the middle of the
   *  try's turn. */
  get takesMove(): boolean { return this.atStart || this.#state?.step === "first"; }
  /** Plays a move of a try. It fails as the analysis's playTry does where the rules fail: the board stays as it was. */
  async play(target: string[]) {
    await this.#page.game()?.playTry(target, event => {
      if (event.type === "play") this.#try = target;
      this.#state = this.#state && learnAfter(this.#state, event);
      this.#tally(event);
      // The board has the try once the rules have played it, and leaves a refused one before its positions go
      if (event.type === "play") this.#page.go(target);
      else if (event.type === "judged" && this.atStart) this.toMistake();
    });
  }

  /** The board goes to `path`, by any key, click or button: the try that it leaves ends with no verdict, and the card
   *  follows the position. A move of a try that still waits for the rules ends too: else it would take the board back
   *  to the try when they answer. The view calls it before each such step. */
  moved(path: string[]) {
    // The game's turn after a solved moment goes with the position
    if (!this.moment && this.drawn) this.#after({ type: "line" });
    if (!this.moment || (this.trying && pathKey(path) === pathKey(this.#try))) return;
    this.#after({ type: pathKey(path) === pathKey(this.start) ? "back" : "leave" });
    this.#page.game()?.dropTry();
  }

  /** The player goes on from a whole try with a move of their own: the try ends with no verdict. */
  leave() {
    if (!this.trying) return;
    this.#after({ type: "leave" });
    this.#page.game()?.dropTry();
  }

  #after(event: LearnEvent<G>) {
    if (this.#state) this.#state = learnAfter(this.#state, event);
    if (this.#state?.step === "end") this.ends();
  }
  /** Takes back the try on the board, before the mode goes to another state: its positions leave the tree. */
  #leaveTry() { if (this.trying) this.toMistake(); }

  // --- The count of design 35, item 6

  /** This time that the mode is open ends: its event goes, once, where the player played a whole try. The mode calls it
   *  at its last mistake's end, as it closes (its button, or a change of `settings`), as it opens again, and as the view
   *  goes. The view calls it as the page goes (`pagehide`), which ends no effect. A page that the browser brings back
   *  after that has the mode still open, with no count until it opens or starts again. */
  ends() {
    const s = this.#state, c = this.#count;
    if (!s || !c?.tried) return;
    this.#count = null;
    this.#page.ended(learnEndParams(s, this.player, c.waits));
  }
  /** Counts a whole try, and times it from the ask for its search to its verdict, with the wait for a worker or the
   *  network and without the time that the engine is off. A verdict whose search never ran (the store had its result) has
   *  no wait and leaves the average alone. */
  #tally(event: LearnEvent<G>) {
    const c = this.#count;
    if (!c) return;
    const w = c.wait, now = performance.now(), waited = w.since === null ? w.ms : w.ms + now - w.since;
    if (event.type === "play") {
      c.wait = noWait();
      c.tried ||= this.#state?.step === "waiting"; // where learnAfter puts each whole try first, also with the engine off
    } else if (event.type === "engine") {
      c.wait = { ms: waited, since: event.now === "off" ? null : now, ran: w.ran || event.now === "running" };
    } else if (event.type === "judged" && event.verdict !== "deeper" && w.ran) c.waits.push(waited);
  }

  // --- The hints, the enemy's answer and the game's turn (design 35, item 3): from the stored review or the try's own
  // result. Only a map that the review lacks is searched, as the page searches any map that the board shows.

  /** The hints that the page has for a moment, in the order that they come. */
  #hintsOf(moment: Moment<G>): Hint[] {
    const map = this.#page.mapHint(moment), kind = this.#page.view.kindOf?.(this.#bestOf(moment).move, moment.position);
    return [...(map === "ready" || map === "comes" ? ["map" as const] : []), ...(kind ? ["kind" as const] : []),
            ...(this.#page.rings ? ["start" as const] : [])];
  }
  /** The next hint of the moment on the card, or null: the page has no more. */
  readonly nextHint = $derived.by((): Hint | null => {
    const last = this.#state?.hints.at(-1), hints = this.moment ? this.#hintsOf(this.moment) : [];
    return hints[last ? hints.indexOf(last) + 1 : 0] ?? null;
  });
  hint() {
    if (!this.nextHint) return;
    this.#after({ type: "hint", hint: this.nextHint });
    this.#page.showBoard();
  }
  /** What the hints of the best turn's start are about, or null with no open moment. */
  readonly best = $derived.by(() => this.moment && this.#bestOf(this.moment));
  #bestOf(moment: Moment<G>) { return bestStart(this.#page.view, moment, this.#page.review().data.analysis[moment.start + 1]); }
  /** The board marks that place: at the moment's start, and after the try's first move only where the hint is about the
   *  turn's other one. */
  get marksBest(): boolean {
    const s = this.#state;
    return !!s?.hints.includes("start") && s.asked !== "line" && (this.atStart || (s.step === "first" && this.best?.right !== null));
  }

  /** The line of the card's button: a refused turn and the enemy's answer to it, or after a solved moment the game's turn
   *  and the answer to that. `answer`: the enemy's part. Null at a step with no such button, and at a refused turn with no
   *  answer: the game ends there, or the opening book judged it. By edge, a turn's first edge has none either: the
   *  engine's next move is the player's own there, and it can be the answer that the player looks for. */
  readonly line = $derived.by((): { start: string[]; line: G["move"][]; answer: G["move"][] } | null => {
    const m = this.#shown, step = this.#state?.step, { view, names, game } = this.#page;
    if (!m || !step || (step !== "refused" && !DONE.includes(step))) return null;
    const start = names().slice(0, m.start), refused = step === "refused", after = refused ? this.#try : names().slice(0, m.end);
    const played = refused ? after.slice(m.start).map(name => view.parseMove(name) as G["move"]) : m.moves;
    const { line, answer } = withAnswer(m.player, played, game()?.analysisOf(after), n => view.lineMovers(m.position, n));
    if (refused && (!answer.length || played.length + answer.length < line.length)) return null;
    // No answer of the next mistake, which can start before the turn's end, by edge
    const shown = [...played, ...this.cut(after, line.slice(played.length))];
    return { start, line: shown, answer: shown.slice(line.length - answer.length) };
  });
  /** Shows the line on the board, or hides it again. */
  toggleLine() {
    if (!this.line) return;
    this.#after({ type: "line" });
    if (this.drawn) this.#page.showBoard();
  }
  /** The line while the board shows it. */
  get drawn() { return this.#state?.asked === "line" ? this.line : null; }

  /** The moment whose turn the area map shows, the forecast before it against after it: as the first hint, at the moment's
   *  start and during a try, or with the game's turn on the board. */
  readonly mapOf = $derived.by((): Moment<G> | null => {
    const s = this.#state, m = this.#shown;
    if (!s || !m) return null;
    const shows = s.asked === "line" ? s.step !== "refused" && this.#hintsOf(m).includes("map")
      : s.hints.includes("map") && (this.atStart || this.trying);
    return shows ? m : null;
  });

  // --- What the page leaves out while a moment is not solved (design 35, item 3)

  /** The position whose values the page shows: the moment's start while a try has no verdict. */
  valued(path: string[]): string[] { return this.trying ? this.start : path; }

  /** Whether the position at `path` gives the answer of a moment that is not solved, by the engine's choices there: the
   *  moment's start, a position in the middle of its turn (the game's or a variation's), and the try with no
   *  verdict. */
  hides(path: string[]): boolean {
    if (this.trying && pathKey(path) === pathKey(this.#try)) return true;
    return this.#unsolved.some(m => {
      if (!this.#reaches(path, m.start)) return false;
      for (let k = m.start + 1; k <= path.length; k++) {
        const position = this.#page.game()?.positionAt(path.slice(0, k));
        if (!position || turnDone(m, position)) return false;
      }
      return true;
    });
  }
  /** Whether the game's move `index` starts a moment that is not solved: its note names no better turn, and no line of
   *  the engine shows under it. */
  hidesNote(index: number): boolean { return this.#unsolved.some(m => m.start === index); }
  /** Whether the variation move into `path` starts in the turn of a moment that is not solved: a turn found in an
   *  earlier visit is a variation. So does one that comes to the moment's start by a turn in another order. The line on
   *  screen stays, a try with it: it is read last, so that the move list's other rows do not follow each step. */
  hidesBranch(path: string[]): boolean {
    const from = sharedLength(path, this.#page.names());
    return this.#unsolved.some(m => from < m.end && path.length > m.start && this.#reaches(path, m.start))
      && sharedLength(path, this.#page.path()) < path.length;
  }
  /** Whether the variation move into `path` is a move of the try on the board: it shows no label before the verdict. */
  onTry(path: string[]): boolean {
    return this.trying && path.length > this.start.length && sharedLength(path, this.#try) === path.length;
  }
  /** An engine's line from `from`, as far as it gives no answer: a line that goes through the start of a moment that is
   *  not solved ends there. */
  cut(from: string[], line: G["move"][]): G["move"][] {
    const path = [...from, ...line.map(m => this.#page.view.moveName(m))];
    const ends = this.#unsolved.filter(m => m.start >= from.length && this.#reaches(path, m.start)).map(m => m.start - from.length);
    return ends.length ? line.slice(0, Math.min(...ends)) : line;
  }

  /** Whether the first `n` moves of `path` give the game's position after `n` moves: they are the game's own, or a turn
   *  of them is the same turn in another order (model.ts, isSameTurn), or has other names for the game's moves in their
   *  order (the game's `afterKey`), as an engine's line can. */
  #reaches(path: string[], n: number): boolean {
    if (path.length < n) return false;
    const { view, names, review } = this.#page, main = names(), shared = sharedLength(path, main);
    if (shared >= n) return true;
    const pass = view.moveName(null), R = review();
    return R.turns.every(t => {
      if (t.start >= n || t.end <= shared) return true;
      const theirs = path.slice(t.start, Math.min(t.end, n)), own = main.slice(t.start, Math.min(t.end, n));
      if (pathKey(theirs) === pathKey(own)) return true;
      if ([...theirs, ...own].includes(pass)) return false;
      const moves = (turn: string[]): G["move"][] => turn.map(m => view.parseMove(m)), [a, b] = [moves(theirs), moves(own)];
      const key = (m: G["move"], k: number) => view.afterKey?.(m, R.data.positions[t.start + k]) ?? view.moveName(m);
      return isSameTurn(view, a, b) || a.every((m, k) => key(m, k) === key(b[k], k));
    });
  }
}
