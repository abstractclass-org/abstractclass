// A practice game's flow (Hedge School's design 24): the player against the practice bot, which each site's game
// extends (Hedge School's src/lib/practice/game.svelte.ts, Cyanotype's). The flow is the same in each game: the bot
// plays its turn, timed, then the player gets the rules of their move, until the rules end the game. The player can
// take back their last turn, resign or abort. The flow keeps the stored game's fields too (Hedge School's design 25):
// the game's id, where the bot runs, each move's time and each takeback. Each site gives its game's own parts: what the
// game keeps, its start, the rules of a position, how it reads a move, its record, and how Your games and the site's
// store take it. A game's end keeps it in Your games (save), and stored() gives what goes to the site. A game that the browser refuses to keep is in the tab's memory: it has its id, and the
// page hears it (onKept) and says that the game lasts until the tab closes. A game that the browser does not keep
// after a fault is in the tab's memory too: the page hears why (onNotKept), then its id (onKept), and offers its
// review. A game that the browser cannot copy has no id, and the page offers no review.
import type { Player } from "@abstractclass/analysis/game.ts";
import { NotKept } from "@abstractclass/analysis/games.ts";
import { EngineError, type EngineWorker } from "@abstractclass/engine/client.ts";
import { errorText } from "@abstractclass/engine/errors.ts";
import { botFault, refusal, type BotFault, type PracticeBot } from "./bot.ts";
import type { BotMode } from "./botMessages.ts";
import { dropSides, gtpColor, isSetUpStart, otherInPlace, replaceCopy, takePlace, takebackCount, type KeptPractice,
         type KeptStore, type PracticeOutcome, type PracticeRules } from "./practice.ts";
import type { BlueRed, StoredPractice } from "./stored.ts";

/** Whose move it is, or the game's state when nobody moves. "playing": the player's move, or a takeback, on its way to
 *  the bot and the rules. */
export type PracticeStatus = "starting" | "human" | "playing" | "bot" | "over" | "failed";

/** Why a game stopped (status "failed"), for the site's words on the status line: its bot started in no form
 *  ("unstarted"), a command of the bot failed (BotFault), or the page failed ("page": its rules engine, which the
 *  page's games share, or the site's own code). The error's message is the code's, for the error report only. */
export type PracticeStop = "unstarted" | BotFault | "page";

/** Keeps a game in Your games by the site's `keep` (each site's keepGame, @abstractclass/analysis/games.ts). Answers
 *  what `keep` answers. When the browser did not keep the game, `tell` gets why (NotKept), and the answer is the id of
 *  the game that the tab's memory holds after a fault (NotKept's `held`), or null. Another error goes on to the
 *  caller. */
export async function keptOrTold<T>(keep: () => Promise<T>, tell: (why: NotKept) => void): Promise<T | string | null> {
  try {
    return await keep();
  } catch (e) {
    if (!(e instanceof NotKept)) throw e;
    tell(e);
    return e.held;
  }
}

/** A practice game. `K` is the game that the site keeps, `P` a position, `M` a move played, `R` the rules of the
 *  player's move, and `Side` the players' words in the stored game. */
export abstract class PracticeGame<K extends KeptPractice, P, M extends { player: Player }, R, Side extends string = BlueRed> {
  positions = $state.raw<P[]>([]); // each position from the start
  played = $state.raw<M[]>([]); // each move
  status = $state<PracticeStatus>("starting");
  error = $state("");
  stop = $state<PracticeStop | null>(null); // why the game stopped, once it has failed
  // The page's report of the error that stops the game, or of one in the save of its end (PracticePage)
  onFail: (error: unknown) => void = () => {};
  onNotKept: (why: NotKept) => void = () => {}; // the page hears why the browser did not keep the game (PracticePage)
  onKept: (id: string | null) => void = () => {}; // the page hears the id of the game kept, or null (PracticePage)
  onDone: () => void = () => {}; // the page hears that the game has ended and its save has too, kept or not (PracticePage)
  savedId = $state<string | null>(null); // the game's id in Your games, once the browser has kept it there
  rules = $state.raw<R | null>(null); // the rules of the player's move, from the player's turn
  resigned = $state(false); // the player resigned: the bot won
  thinkingSince = $state<number | null>(null); // when the bot's turn began (performance.now), while it searches
  lastTurnMs = $state<number | null>(null); // how long the bot's last turn took
  readonly kept: K;
  ending: Promise<unknown> | null = null; // the end by the rules or Resign: done once Your games has the game, or not
  unsaved = false; // the site's own code failed in the save of its end: the browser still has it as the game in progress
  private aborting: Promise<string | null> | null = null; // the Abort, once the player confirmed it
  private closed = false; // the bot is ended: no move is kept after it
  private asked: K | null = null; // the browser's copy with a move that the rules have not answered yet (addMove)
  private humanSince: number | null = null; // when the player's move began (performance.now), on the player's turn

  /** `keptStore` keeps the game in this browser, as the game in progress (practice.ts). keep(null): none. */
  constructor(kept: K, protected rulesWorker: EngineWorker, protected bot: PracticeBot,
              protected keptStore: KeptStore<K>) {
    this.kept = { ...kept, moves: [...kept.moves], builds: [...kept.builds] };
  }

  get position(): P | undefined { return this.positions.at(-1); }
  get human(): Player { return this.kept.human; }
  /** Where the bot runs (botForms.ts): null for a bot that started in no form (PracticeBot.failed). */
  get mode(): BotMode | null { return this.bot.mode; }

  /** The player to move on the latest position. Null before the game's first position. */
  abstract get mover(): Player | null;
  /** Whether the rules have ended the game on the latest position. */
  protected abstract get over(): boolean;
  /** Gives the bot the game's settings and start (setUpBot), plays the moves kept into it, and sets the positions and
   *  the moves played. */
  protected abstract prepare(): Promise<void>;
  /** What is wrong with the game's set-up start (`kept.start`) by the site's rules, or null. The page checks a start
   *  brought, not a game kept in this browser. A start that the check refuses stops the game before the bot gets
   *  anything, as the bot's refusal (refusal), with no error report: the fault is in the game kept. An engine that
   *  fails in the check refuses nothing: the check throws its failure (@abstractclass/engine's startCheck.ts,
   *  answeredStartProblem), which stops the game with a report, as any other failure does. */
  protected async startProblem(_start: string): Promise<string | null> { return null; }
  /** Sets the positions and the moves played of the moves kept, as prepare() does, from the rules alone. */
  protected abstract fromRules(): Promise<void>;
  /** A move played, by either side, the last of `moves`: asks the rules for its position, and answers what adds the
   *  move to the positions and the moves played. The flow runs that once the game has the move (addMove), so it only
   *  adds: an answer that the site cannot read fails before it, and the game does not have the move. */
  protected abstract add(moves: string[]): Promise<() => void>;
  /** The site's part of a takeback: the moves taken back, last first, are already out of the kept game. */
  protected undid(_undone: string[]): void {}
  /** The rules of the player's move on the latest position. */
  protected abstract humanRules(): Promise<R>;
  /** The record's result: the bot's win when the player resigned, the rules' result once they have ended the game, else
   *  `*`. */
  protected abstract recordResult(): string;
  /** The game's record, with the result. `kept` gives the settings and the name. */
  abstract record(kept?: K): string;
  /** Keeps a record in Your games (each site's keepGame): answers its id, or throws NotKept. */
  protected abstract keepRecord(record: string): Promise<string>;
  /** The game as the site stores it: the site's sender's storedGame (send.ts). */
  protected abstract storedGame(kept: K, record: string, result: string, outcome: PracticeOutcome,
                                browser: string | null): StoredPractice<Side> | null;

  /** The game as the site stores it (Hedge School's design 25), with the player's outcome and the browser's number (null
   *  without the visitor's consent): its record has no name. Null for a game with no move played against the bot. */
  stored(outcome: PracticeOutcome, browser: string | null): StoredPractice<Side> | null {
    return this.storedGame(this.kept, this.record({ ...this.kept, name: "" }), this.recordResult(), outcome, browser);
  }

  /** The game is over, by the rules or by Resign: it goes into Your games. */
  protected async finished(): Promise<void> { await this.save(); }
  /** An aborted game goes into Your games as unfinished (`*`) when it has moves, so that it can still be reviewed.
   *  Answers its id, or null. */
  protected async aborted(): Promise<string | null> { return this.played.length ? this.save() : null; }

  /** Keeps the game in Your games. Answers its id, also of a game that the tab's memory holds after a fault, or null when
   *  nothing holds the game: the page then offers no review. When the browser did not keep it, the page hears why
   *  (onNotKept). The page hears the answer too (onKept). */
  private async save(): Promise<string | null> {
    const record = this.record();
    const id = (this.savedId = await keptOrTold(() => this.keepRecord(record), this.onNotKept));
    this.onKept(id);
    return id;
  }
  /** The bot's move for `player`. */
  protected botMove(player: Player): Promise<string> { return this.bot.command(`genmove ${gtpColor(player)}`); }

  /** For prepare(): notes the bot's build in the kept game (a new build continues the game), then gives the bot the
   *  game's settings (`commands`). */
  protected async setUpBot(commands: Iterable<string>) {
    const info = JSON.parse(await this.bot.command(`${this.bot.game}-bot-info`)) as { build: string };
    if (this.kept.builds.at(-1) !== info.build) this.kept.builds.push(info.build);
    for (const line of commands) await this.bot.command(line);
  }

  /** The stored game's fields (Hedge School's design 25), before prepare(): a game kept before them, or resumed, gets
   *  its own id, where the bot runs now (null for a bot that started in no form), and a time for each move (unknown
   *  for the moves before this visit's). */
  private noteStored() {
    const k: KeptPractice = this.kept;
    k.id ??= crypto.randomUUID();
    k.form = this.mode;
    k.ms = Array.from(k.moves, (_, i) => k.ms?.[i] ?? null);
  }

  /** For the stored game, before undid(): the takeback, and the times of the moves that it took out. */
  private noteTakeback(undone: string[]) {
    this.kept.ms?.splice(-undone.length);
    this.kept.undone = [...(this.kept.undone ?? []), { at: this.kept.moves.length + undone.length, undone }];
  }

  /** Starts the game: its start and the moves kept (a game from an earlier visit, or a start brought), then the turn.
   *  A start that fails before prepare() has set the moves kept still sets them, from the rules alone: Abort then keeps
   *  them in Your games (aborted), and the stored game has them (Hedge School's design 25). A start or moves kept that
   *  the rules refuse send no report: the fault is in the game kept. `rules`: the sizes of a game that has several. A
   *  size's empty board is a standard start, which needs no check (startProblem). */
  async start(rules?: PracticeRules) {
    let problem: string | null = null; // why the site's check refused the start
    try {
      this.noteStored();
      const { start } = this.kept;
      if (isSetUpStart(rules, start)) problem = await this.answer(this.startProblem(start));
      if (problem) throw refusal(problem); // as the bot refuses it
      await this.answer(this.prepare());
      // A start is no move: a game that another tab played while this one's bot started keeps the place
      if (!otherInPlace(this.keptStore, this.kept)) takePlace(this.keptStore, this.kept);
      await this.next();
    } catch (e) {
      const unread = !this.played.length && this.kept.moves.length > 0; // prepare() did not set the moves kept
      // When the rules fail too, the game has no moves to keep: the report gives the first error.
      if (unread) await this.fromRules().catch(() => {});
      this.fail(e, !problem && !(unread && e instanceof EngineError)); // EngineError: the rules' refusal of those moves
    }
  }

  /** The player's move, on the player's turn. */
  async play(move: string) {
    if (this.status !== "human") return;
    this.status = "playing"; // nothing else moves until the bot has the move
    const ms = this.humanSince === null ? null : Math.round(performance.now() - this.humanSince);
    try {
      await this.answer(this.bot.command(`play ${gtpColor(this.human)} ${move}`));
      await this.addMove(move, ms);
      await this.next();
    } catch (e) {
      this.fail(e);
    }
  }

  /** The moves that a takeback undoes now: never the moves brought, the game's start, so the bot gets no `undo` past
   *  it. */
  private get takebacks(): number {
    return takebackCount(this.played.map(m => m.player), this.human, this.kept.brought);
  }

  /** Whether a takeback has something to undo now. */
  get canTakeBack(): boolean {
    return this.status === "human" && this.takebacks > 0;
  }

  /** Takes back the player's last turn, and the bot's turn after it (design 24), on the player's turn. */
  async takeback() {
    if (!this.canTakeBack) return;
    const n = this.takebacks;
    this.status = "playing"; // nothing else moves until the bot has undone the moves
    try {
      for (let k = 0; k < n; k++) await this.answer(this.bot.command("undo"));
      const undone = this.kept.moves.splice(-n).reverse();
      this.noteTakeback(undone);
      this.undid(undone);
      this.kept.takebacks = (this.kept.takebacks ?? 0) + 1;
      this.positions = this.positions.slice(0, -n);
      this.played = this.played.slice(0, -n);
      takePlace(this.keptStore, this.kept);
      await this.next();
    } catch (e) {
      this.fail(e);
    }
  }

  /** The player resigns, at any time: the bot wins. A search in progress ends with the bot's worker. Not once the game
   *  has ended: an Abort leaves the status as it is while the game is saved. */
  async resign() {
    if (this.closed || (this.status !== "human" && this.status !== "playing" && this.status !== "bot")) return;
    this.resigned = true;
    await this.finish();
  }

  /** The game ends without a result, at any time: it is no longer the game in progress. Answers the id of the game that
   *  the site keeps, or null. Abort confirmed again during a slow save waits for that save. */
  abort(): Promise<string | null> { return (this.aborting ??= this.endWith(() => this.aborted())); }

  /** Ends the bot, then runs the site's part of the game's end (`save`), and answers what that answers. The game is then
   *  no longer the game in progress. An error of the site's own code in `save` goes to the page's report from here, as
   *  fail() reports nothing of a game that has ended, and the answer is null. The browser then still keeps the game in
   *  progress, as nothing else holds it, and the page's next game sets it aside first (`unsaved`). */
  private async endWith<T>(save: () => Promise<T>): Promise<T | null> {
    this.end();
    this.dropAsked();
    try {
      const saved = await save();
      this.clearKept();
      return saved;
    } catch (e) {
      this.unsaved = true;
      this.onFail(e);
      return null;
    } finally {
      this.onDone();
    }
  }

  /** The game that ended is no longer the game in progress, and has no side copy. Its save can take long: a game that
   *  took its place meanwhile, a new one or another tab's, stays. */
  private clearKept() {
    replaceCopy(this.keptStore, this.kept, null);
    dropSides(this.keptStore, this.kept);
  }

  /** Ends the bot's worker. */
  end() {
    this.closed = true;
    this.bot.terminate();
  }

  /** The game is over: no longer the game in progress (the next visit starts a new one). */
  private async finish() {
    this.status = "over";
    this.rules = null;
    this.thinkingSince = null;
    this.ending = this.endWith(() => this.finished());
    await this.ending;
  }

  /** Takes the turn up: the bot plays its turn, timed, then the game ends or the player gets the rules of their move. */
  private async next() {
    if (this.mover !== null && this.mover !== this.human && !this.over) {
      this.status = "bot";
      const since = (this.thinkingSince = performance.now());
      for (let p = this.mover; !this.over && p !== null && p !== this.human; p = this.mover) {
        const t0 = performance.now(), move = await this.answer(this.botMove(p));
        await this.addMove(move, Math.round(performance.now() - t0));
      }
      this.lastTurnMs = performance.now() - since;
      this.thinkingSince = null;
      // The bot's turns and their time, for the average that the game's end counts (design 17)
      this.kept.botTurns = (this.kept.botTurns ?? 0) + 1;
      this.kept.botMs = (this.kept.botMs ?? 0) + this.lastTurnMs;
      takePlace(this.keptStore, this.kept);
    }
    if (this.over) return this.finish();
    this.rules = await this.answer(this.humanRules());
    this.status = "human";
    this.humanSince = performance.now();
  }

  /** Each answer of the bot or the rules that the flow waits for. The game can end meanwhile (Resign, Abort, or the
   *  page left), and the answer is then too late: it throws, so that the flow stops there and leaves the ended game's
   *  status, its moves, its rules and the browser's copy as they are. The page hears nothing of it (fail). */
  private async answer<T>(answer: Promise<T>): Promise<T> {
    const got = await answer;
    if (this.closed) throw new Error("the game has ended");
    return got;
  }

  /** A move played, with its time for the stored game. The browser's copy has it first, so that a load of the page
   *  during the rules' answer goes on from it. The game has it with that answer, as the board does. A game that ends
   *  before the answer ends without the move, in its record and in its stored game (dropAsked). */
  private async addMove(move: string, ms: number | null) {
    const { kept } = this, moves = [...kept.moves, move], times = [...(kept.ms ?? []), ms];
    this.asked = { ...kept, moves, ms: times };
    takePlace(this.keptStore, this.asked);
    const show = await this.answer(this.add(moves));
    this.asked = null;
    kept.moves = moves;
    kept.ms = times;
    show();
  }

  /** The game's end, before the site's part: the browser's copy loses the move that the rules did not answer (addMove),
   *  so that it is the game that ended (isCopyOf). */
  private dropAsked() {
    if (this.asked) replaceCopy(this.keptStore, this.asked, this.kept);
    this.asked = null;
  }

  /** The game stops on an error, and the page reports it once, unless `report` is false. Not once it has ended: then
   *  the bot's worker ended on purpose, and its search with it. Not once it has failed: a later error comes from the
   *  first. */
  protected fail(e: unknown, report = true) {
    if (this.closed || this.status === "failed") return;
    this.status = "failed";
    this.thinkingSince = null;
    this.error = errorText(e);
    this.stop = this.mode === null ? "unstarted" : (botFault(e) ?? "page");
    if (report) this.onFail(e);
  }
}
