// The mode "learning from mistakes" on the review's page (docs/design/35-learning-from-mistakes.md): its state, what
// the player's moves and steps do to it, and what the page leaves out while a moment is not solved. The rules are the
// analysis's (learn.ts), and so is the try's search (analysis.svelte.ts, playTry). The view (ReviewView.svelte) asks
// this class what to leave out, and LearnCard.svelte shows the card. A page makes it as its component starts: its
// effects are the page's.
import { untrack } from "svelte";
import type { Game, GameTypes, Player } from "@abstractclass/analysis/game.ts";
import { learnAfter, learnStart, lookProgress, momentOpen, momentsOf, OPEN, TRIED, turnDone, type LearnEvent,
         type LearnState, type LearnStep, type Moment } from "@abstractclass/analysis/learn.ts";
import { isSameTurn, type Review, type Unit } from "@abstractclass/analysis/model.ts";
import { pathKey, sharedLength } from "@abstractclass/analysis/tree.ts";
import type { ReviewGame } from "./ReviewView.svelte";

/** What the mode reads of the view, and how it moves the board. */
export interface LearnPage<G extends GameTypes> {
  view: Pick<Game<G>, "equal" | "turnKey" | "moveName" | "parseMove">;
  review(): Review<G>;
  game(): Pick<ReviewGame<G>, "openMoment" | "playTry" | "dropTry" | "trySeconds" | "tryError" | "analysisOf" | "positionAt"> | undefined;
  unit(): Unit;
  names(): string[]; // the game's moves by their names
  path(): string[]; // the position on screen
  depth(): number; // the review's depth, in visits
  /** What the moments and their labels depend on: "Review by", "Review for", the network and the depth. A change closes
   *  the mode. */
  settings(): string;
  go(path: string[]): void; // the board goes to a position of the tree
  playLine(path: string[]): Promise<void>; // adds a line to the tree, as a click on the engine's line does, and goes there
}

/** A try is on the board, with no verdict yet. */
const TRYING: LearnStep[] = ["first", ...TRIED];

export class LearnMode<G extends GameTypes> {
  readonly #page: LearnPage<G>;
  #state = $state.raw<LearnState<G> | null>(null); // null: the mode is closed
  #try = $state.raw<string[]>([]); // the last try: its line from the game's start
  player = $state<Player>(0); // whose mistakes

  /** The moment on the card while it has no outcome. */
  readonly moment = $derived.by((): Moment<G> | null => (this.#state && momentOpen(this.#state)));
  /** The path of that moment's start. */
  readonly start = $derived.by(() => this.#page.names().slice(0, this.moment?.start ?? 0));
  readonly trying = $derived.by(() => !!this.#state && TRYING.includes(this.#state.step));
  /** Every moment with no outcome: the page leaves out the answer of each. */
  readonly #unsolved = $derived.by((): Moment<G>[] => this.#state?.moments.filter((_, k) => !this.#state!.outcomes[k]) ?? []);

  constructor(page: LearnPage<G>) {
    this.#page = page;
    $effect(() => {
      const moment = this.moment, game = page.game();
      untrack(() => game?.openMoment(moment));
    });
    $effect(() => { const game = page.game(); return () => game?.openMoment(null); }); // the view goes
    const settings = $derived(page.settings());
    $effect(() => { void settings; untrack(() => this.close()); });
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

  /** Opens the mode on a side's mistakes, as the review has them now, at the first one. */
  open(player: Player) {
    this.#leaveTry();
    this.player = player;
    this.#state = learnStart(momentsOf(this.#page.review(), this.#page.unit(), player));
    this.toMistake();
  }
  close() {
    this.#leaveTry();
    this.#state = null;
  }
  /** The board goes to the start of the moment on the card, if one is open: the try is taken back, or the player comes
   *  back from another position (moved). */
  toMistake() { if (this.moment) this.#page.go(this.start); }
  skip() { this.#leaveTry(); this.#after({ type: "skip" }); this.toMistake(); }
  next() { this.#after({ type: "next" }); this.toMistake(); }
  again() { this.#after({ type: "again" }); this.toMistake(); }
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
      // The board has the try once the rules have played it, and leaves a refused one before its positions go
      if (event.type === "play") this.#page.go(target);
      else if (event.type === "judged" && this.atStart) this.toMistake();
    });
  }

  /** The board goes to `path`, by any key, click or button: the try that it leaves ends with no verdict, and the card
   *  follows the position. A move of a try that still waits for the rules ends too: else it would take the board back
   *  to the try when they answer. The view calls it before each such step. */
  moved(path: string[]) {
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

  #after(event: LearnEvent<G>) { if (this.#state) this.#state = learnAfter(this.#state, event); }
  /** Takes back the try on the board, before the mode goes to another state: its positions leave the tree. */
  #leaveTry() { if (this.trying) this.toMistake(); }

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
   *  of them is the same turn in another order (model.ts, isSameTurn). */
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
      const moves = (turn: string[]) => turn.map(m => view.parseMove(m));
      return isSameTurn(view, moves(theirs), moves(own), R.data.positions[t.start]);
    });
  }
}
