// Practice's page (Hedge School's design 24), what both sites' /practice share: what the page shows (the settings
// card or the game), the engine's rules, the bot's start and the game's, a new game from the card, the steps through
// the game's positions and their keys, the bot's thinking time, Abort and Resign with their question, the question when
// a start comes while a game is in progress, the player's notes by position, and the game's events (design 17). Each
// site gives its game, its storage, its networks' names, its engine settings and its analytics (PracticeSite), and the
// page's text, board and score. Make it as the page's component starts: it starts effects.
import { onDestroy, tick, untrack } from "svelte";
import type { Player } from "@abstractclass/analysis/game.ts";
import type { GameResult } from "@abstractclass/analysis/result.ts";
import type { EngineSettings } from "@abstractclass/analysis/settings.ts";
import { EngineError, EngineWorker, type Manifest } from "@abstractclass/engine/client.ts";
import { errorSentence } from "@abstractclass/engine/errors.ts";
import type { BoardNote } from "@abstractclass/review/notes.ts";
import type { EventParams } from "@abstractclass/site/analytics.svelte.ts";
import type { Again } from "@abstractclass/site/engineLines.ts";
import { intoViewSmoothly } from "@abstractclass/site/pageScroll.ts";
import { openLinked } from "@abstractclass/site/tabPage.svelte.ts";
import { PracticeBot } from "./bot.ts";
import { startBot } from "./botForms.ts";
import type { BotMode } from "./botMessages.ts";
import { NotKept, gameTabOnly } from "@abstractclass/analysis/games.ts";
import { STORES, onKept, type TabOnly } from "@abstractclass/storage/db.ts";
import { holdRun, whenLeft } from "./gameLock.ts";
import { keptOrTold, type PracticeGame, type PracticeStatus, type PracticeStop } from "./game.svelte.ts";
import { WARNS_OF_LOSS, isCopyOf, komiRule, newPractice, nextStart, practiceFrom, practiceOutcome, replaceCopy, runOf,
         type Brought, type KeptPractice, type KeptStore, type PracticeChoices, type PracticeFrom, type PracticeOutcome,
         type PracticeRules, type Unmade } from "./practice.ts";
import { practiceEvents } from "./practiceEvents.ts";

/** A site's practice game, as the page uses it. A position has the game's own result where the scores do not decide its
 *  end (PositionInfo.result). */
type Game<K extends KeptPractice> =
  PracticeGame<K, { scores: readonly [number, number]; result?: GameResult }, { player: Player }, unknown, string>;

/** What a site gives its Practice page. */
export interface PracticeSite<K extends KeptPractice, G extends Game<K>> {
  game: string; // the game's name in the bot's commands (startBot)
  choices: { load(): PracticeChoices; save(choices: PracticeChoices): void }; // the player's choices (choicesStore)
  // The game in progress (keptStore), with what a game with board sizes or its own komi gives (PracticeRules)
  kept: KeptStore<K> & { rules?: PracticeRules };
  networkName(id: string): string; // a network's name in the events (practiceEvents)
  boardSize?(kept: K): string; // a game's board size in the events, in a game with several
  offers?(network: string): boolean; // whether the site still has a kept game's network. None: it has each one
  engine(): EngineSettings; // the engine settings, for the bot's form
  // The site's game, which writes the game in progress to `store`: the site's `kept`, which the page gives, so that
  // both use one store
  create(kept: K, rules: EngineWorker, bot: PracticeBot, store: KeptStore<K>): G;
  track(name: string, params?: EventParams): void;
  trackOnce(key: string, name: string, params?: EventParams): void;
  engineError(error: unknown, kind: "practice"): void; // the event engine_error and the error report
  ended?(game: G, outcome: PracticeOutcome): void; // the site's part of a game's end, after its event
  // The game in progress, when another game replaces it, into Your games: a game that the browser does not keep
  // throws why (NotKept), which the page says (notKept). Answers the game's id in Your games, or null for a game with no
  // moves, which the page never gives, and for one that the site cannot read, which the page says (unmade).
  setAside?(kept: K, rules: EngineWorker): Promise<string | null>;
  settings?(): void; // the site's part as the page goes back to the settings card
  forward?(move: G["played"][number]): void; // a step forward, through `move`
}

/** The longest wait for the last game's save before the next game starts (lastSaved), and the wait for a game set aside
 *  before the card says so (setAside), in milliseconds. A second is Nielsen's limit for a person's flow of thought, under
 *  which a wait needs no sign (design 24, items 9 and 10). */
const SAVE_WAIT_MS = 1000;

/** The most games that one press sets aside, one after the other (setAside): the game in progress, and what another tab
 *  put in its place meanwhile. A tab that writes during each wait cannot hold this one for longer. */
const ASIDE_MOST = 3;

/** Seconds, as the side column gives the bot's time: one decimal under 10. */
export const seconds = (ms: number) => `${(ms / 1000).toFixed(ms < 10_000 ? 1 : 0)} s`;

/** What the status line tells, in one order on both sites: a game that stopped says why first (a game that fails as it
 *  starts has no position yet), then the bot's start, the game's end by Resign or by the rules, and whose move it is.
 *  It is the game's status (PracticeStatus), with "resigned" for a game that the player ended by Resign, and for a
 *  game that stopped, why it stopped (PracticeStop): the site's own words then, as the error's message is the code's,
 *  for the error report only. "playing" is the player's move on its way to the bot and the rules. Each site gives the
 *  words, and a stop's from stoppedLine (practice.ts), with its bot's name. */
export type PracticeLine = Exclude<PracticeStatus, "failed"> | "resigned" | PracticeStop;

/** A start that came in the page's address, read by the site: a record, or a position alone (`what`). `problem`: what
 *  the engine's rules refuse in it, in the site's words, or null. An engine that fails throws. */
export interface Bringing {
  what: "record" | "position";
  brought: Brought;
  problem: (rules: EngineWorker) => Promise<string | null>;
}

export class PracticePage<K extends KeptPractice, G extends Game<K>> {
  // What the page shows: nothing until the script knows whether a game is in progress (the prerendered page cannot
  // know), then the settings card or the game.
  phase = $state<"loading" | "settings" | "game">("loading");
  choices = $state<PracticeChoices>() as PracticeChoices;
  game = $state<G | null>(null);
  // The latest game that the page started, from its bot's start: its players' names, for the skeleton, and the game
  // that a fault of a save must be about (notKept)
  starting = $state.raw<K | null>(null);
  // The engine's rules did not start: only the site's line for it shows (engineLine's "unstarted"), and the error goes
  // into the report.
  failed = $state(false);
  // What the player opens again then (engineLine): the link, for a start that came in the address. The start has left
  // the address, and the browser keeps none, so a new load shows Practice without it.
  again = $state<Again>("page");
  // The page could not make the last game, set it aside or save its end (tellUnmade): the settings card says so
  // (UNMADE_LINES), and the game's end for a save, until a new game starts. `game`: the game that the line is about, by
  // the time it started.
  private unmadeGame = $state.raw<{ game: string; why: Unmade } | null>(null);
  unmade = $derived(this.unmadeGame?.why ?? null);
  // The site no longer has the network of the game in progress, whose bot cannot start: the page let the game go, and
  // the settings card says so until a new game starts.
  dropped = $state(false);
  ready = $state(false); // the rules are loaded: a game can start
  confirming = $state<"abort" | "resign" | null>(null); // Abort or Resign, waiting for its confirmation
  abortedId = $state<string | null>(null); // the last game was aborted, and the site keeps it under this id
  // Why the browser did not keep the last game in Your games, until the next game: at the game's end (GameEnd), and on
  // the settings card after Abort or a game set aside (PracticeNotice). When nothing holds the game (tabOnly is null),
  // the game offers no review.
  notKept = $state.raw<NotKept | null>(null);
  // Why the browser did not keep the last game, which this tab alone holds (games.ts, gameTabOnly: a refusal, or a
  // fault), until the next game: at the game's end (GameEnd) and on the settings card (PracticeNotice). The game's
  // review works in this tab.
  tabOnly = $state.raw<TabOnly | null>(null);
  private tabOnlyId: string | null = null; // the game that it is about, by its id in Your games
  // The next game's start, from the Analysis board's Play: a set-up start (null: the standard start), and a record's
  // moves from it.
  brought = $state.raw<Brought | null>(null);
  replacing = $state(false); // the question before a start brought sets the game in progress aside
  // Why the page refused a start brought (refuse): on the settings card, or beside the game in progress, which goes
  // on. It stays until a new game starts or the page goes back to the settings card.
  notice = $state("");
  notesAt = $state<Record<number, BoardNote[]>>({}); // the player's notes on the board, by position (design 07)
  // The position on the board: the game's latest (null), or an earlier one, to look back. Moves are made only at the
  // latest, as in a game on Lichess.
  viewAt = $state<number | null>(null);
  last = $derived(this.game ? this.game.positions.length - 1 : 0);
  shown = $derived(this.viewAt === null ? this.last : Math.min(this.viewAt, this.last));
  atLatest = $derived(this.shown === this.last);
  taking = $derived(this.game?.status === "human" && this.atLatest); // the board takes the player's move
  /** What the status line tells (PracticeLine). */
  line = $derived.by((): PracticeLine => {
    const g = this.game;
    if (g?.status === "failed") return g.stop ?? "page";
    if (!g || g.status === "starting") return "starting";
    if (g.status === "over") return g.resigned ? "resigned" : "over";
    return g.status;
  });
  stopped = $derived(this.game?.status === "failed"); // the game stopped: the line is red
  private now = $state(0); // the clock of the bot's thinking time, while it searches (performance.now)
  /** The bot's thinking time on its turn so far, as "2.3 s", while it searches. Else empty. */
  thinking = $derived.by(() => {
    const since = this.game?.thinkingSince;
    return since == null ? "" : seconds(Math.max(0, this.now - since));
  });
  /** The game's sizes and its komi's rule, for the page and its components: the kept game's store gives them. */
  readonly gameRules: PracticeRules | undefined;
  /** The komi's rule at the next game's start, for the settings card (PracticeCard). */
  komiRule = $derived.by(() => komiRule(this.gameRules, nextStart(this.choices, this.brought, this.gameRules)));
  private manifest: Manifest | null = null;
  private rules: EngineWorker | null = null;
  private endSent: G | null = null;
  private endFailed: G | null = null; // the game whose end sent its error report (reportEnd)
  // The page waits for a game to go into Your games (lastSaved, setAside): a side pressed meanwhile starts no game
  private settingAside = false;
  saving = $state(false); // a game set aside has taken over a second (SAVE_WAIT_MS): the card says so, its sides off
  private left = false; // the visitor left the page for another of the site: no engine and no game starts on it then
  private lines: HTMLElement | null = null; // the settings card's lines on the last game, while they show (linesAt)
  // Frees the lock of the game under way (gameLock.ts), as the visitor leaves the page. A game that has ended frees its
  // own, once its save has ended too (play, onDone)
  private free: (() => void) | null = null;
  private tried = new Set<string>(); // the side copies that this visit has tried to save (saveLeft), each as it was then
  private site: PracticeSite<K, G>;
  private events: ReturnType<typeof practiceEvents<K>>;

  constructor(site: PracticeSite<K, G>) {
    this.site = site;
    this.gameRules = site.kept.rules;
    this.events = practiceEvents(site.networkName, site.boardSize);
    this.choices = site.choices.load();
    $effect(() => {
      if (this.game?.thinkingSince == null) return;
      this.now = performance.now();
      const tick = setInterval(() => (this.now = performance.now()), 250);
      return () => clearInterval(tick);
    });
    // A game's end, once, by the rules, Resign or Abort. The engine's error goes from the game (play: onFail). The
    // rules can end the game while the question on Abort or Resign is open: it closes, as nothing is left to end.
    $effect(() => {
      const g = this.game;
      if (g?.status !== "over") return;
      untrack(() => {
        this.confirming = null;
        const { scores, result } = g.position!;
        this.trackEnd(g, practiceOutcome(scores, g.human, g.resigned, result));
      });
    });
    const stop = onKept(this.keptSince);
    onDestroy(() => { stop(); this.left = true; this.game?.end(); this.rules?.terminate(); this.free?.(); });
  }

  /** The page's start, as it mounts: the game in progress or the settings card, then the engine's rules, which check
   *  the start that came in the address (`bringing`, null for none). Only the engine's answer refuses it: an engine
   *  that fails in the check stops the page, as any failure of its engine does. A site that sets `brought` before
   *  shows the start brought at once, and a refusal takes it away. The page resumes a kept game only when it found one
   *  as it mounted and nothing is brought: a game that another tab starts while the engine loads does not replace the
   *  settings card. A game found that another tab ends meanwhile gives way to the card, and the question on a start
   *  brought does not ask about it. */
  async mount(manifest: () => Promise<Manifest>, bringing: Bringing | null) {
    this.again = bringing ? "link" : "page";
    let found = this.site.kept.load();
    if (found && this.site.offers && !this.site.offers(found.bot.network)) {
      this.site.kept.keep(null);
      this.dropped = true;
      found = null;
    }
    if (found?.moves.length && this.brought) this.replacing = true; // the player chooses: the game in progress, or the start
    this.phase = found && !bringing ? "game" : "settings";
    try {
      this.manifest = await manifest();
      if (this.left) return;
      const w = (this.rules = new EngineWorker()); // before its start: a page that goes meanwhile ends it
      await w.init(this.manifest);
      if (bringing) {
        const problem = await bringing.problem(w);
        if (problem) this.refuse(bringing.what, errorSentence(problem));
        else this.brought = bringing.brought;
      }
      this.ready = true;
      void this.saveLeft();
      if (!found || this.game) return;
      const kept = this.site.kept.load(); // the game found, unless another tab ended it
      // The player chooses between the game in progress and the start brought. A start brought that the rules refused
      // leaves the game in progress, which goes on.
      if (this.brought) this.replacing = !!(found.moves.length && kept?.moves.length);
      else if (kept) await this.play(kept, "resumed");
      else this.phase = "settings";
    } catch (e) {
      if (this.left) return; // the page ended its engine as it went, which is no failure (design 17)
      this.failed = true;
      this.replacing = false; // no answer can start a game: the question would cover the line that says so
      this.site.engineError(e, "practice");
    }
  }

  /** For `hashchange`: on the page that stopped (`failed`), a link with a start opened in this tab loads the page again
   *  for it. A page that works keeps its game. */
  linked = () => { if (this.failed) openLinked(); };

  /** Starts the bot for a game, and the game: a new one, one from a start brought, or one kept from an earlier visit
   *  (`from`, for design 17's `practice_start`). It takes the place of the game in progress at once, as this tab's game
   *  (KeptPractice's `run`). */
  async play(kept: K, from: PracticeFrom) {
    kept.run = crypto.randomUUID();
    this.site.kept.keep(kept);
    if (!this.manifest || !this.rules) return;
    const free = (this.free = holdRun(kept.run));
    this.phase = "game";
    this.starting = kept;
    this.abortedId = null;
    this.notKept = null;
    this.tabOnly = null;
    this.viewAt = null;
    this.notesAt = {};
    // A bot that starts in no form fails the game's start with its error: the game stops as on a later failure, with
    // the error report and Abort. The status line gives the site's own words for it (PracticeLine, "unstarted").
    const bot = await startBot(this.site.game, this.manifest, kept.bot.network, this.site.engine(), kept.seed)
      .catch((e: unknown) => PracticeBot.failed(this.site.game, e));
    if (this.left) return bot.terminate(); // the page went while its bot started
    try {
      const g = (this.game = this.site.create(kept, this.rules, bot, this.site.kept));
      g.onFail = e => {
        if (!g.unsaved) return this.site.engineError(e, "practice");
        this.reportEnd(g, e);
        if (g.savedId) return; // the game is in Your games: the fault came after its save
        // The next game sets this one aside first, when the browser still has it with moves (setAside)
        const now = this.site.kept.load();
        if (this.starting === kept && now?.moves.length && isCopyOf(now, g.kept)) this.tellUnmade(kept, "unsaved");
        else this.asideLate(g.kept);
      };
      g.onDone = free;
      // A save that ends once another game has started tells nothing: its fault is not that game's
      g.onNotKept = why => { if (this.starting === kept) this.tellNotKept(why); };
      g.onKept = id => { if (this.starting === kept) this.tellKept(id); };
      await g.start(this.gameRules); // it reports its own errors (onFail)
      if (g.status !== "failed" && g.mode)
        this.site.track("practice_start", { ...this.params(g, g.mode), practice_from: from });
      if (g.status !== "failed" && kept.komi) this.used("practice komi"); // design 17's feature: a game with a komi
    } catch (e) { // the page could not make the game: the settings card, for a new game (UNMADE_LINES)
      bot.terminate();
      free();
      this.toSettings();
      this.tellUnmade(kept, "unmade");
      this.site.engineError(e, "practice");
      if (from !== "resumed") await this.showLines(); // a side pressed, and not a game that the page resumes by itself
    }
  }

  /** Refuses a start brought (`notice`): `what` names it, and `reason` says why, in the site's words. No question on it
   *  stays, and the next game has the standard start. */
  refuse(what: Bringing["what"], reason: string) {
    this.brought = null;
    this.replacing = false;
    this.notice = `Practice cannot start from this ${what}: ${reason}`;
  }

  /** A new game with the settings chosen and the side picked, from the standard start or the start brought. Each new
   *  game starts here, once the last game's end is saved (lastSaved). It takes the place of the game in progress, which
   *  is set aside first (setAside). A side that starts no game brings the line that says why into view (showLines). */
  async newGame(side: "blue" | "red" | "random") {
    if (this.settingAside) return;
    void this.saveLeft(); // a side copy stays through the new game, so no press waits for it
    this.choices.side = side;
    const saving = this.endSent?.ending;
    if (saving && !(await this.lastSaved(saving))) return this.showLines();
    if (!(await this.setAside())) return this.showLines();
    this.unmadeGame = null;
    this.dropped = false;
    this.notice = "";
    const chosen = $state.snapshot(this.choices);
    this.site.choices.save(chosen);
    const kept = newPractice(chosen, this.brought, Math.random, this.gameRules) as K;
    const from = practiceFrom(this.brought, this.gameRules);
    this.brought = null;
    void this.play(kept, from);
  }

  /** Waits until the last game's end is saved (`saving`): its New game button shows before that. It waits for
   *  SAVE_WAIT_MS at most, as another tab can hold the browser's store for longer. The next game then starts during the
   *  save, and takes the last game's place: a side copy has that game until its save ends, so that the tab can close. The
   *  page no longer tells a fault of the save (play): the last game's review does, when this tab holds the game. After a
   *  fault of the site's own code, asideLate keeps that game. Answers whether the next game can start. It cannot once the
   *  visitor has left the page, or when the browser did not keep the last game and the card says so only now: a next game
   *  would take that line away unread. The side pressed again then starts it. */
  private async lastSaved(saving: Promise<unknown>): Promise<boolean> {
    const told = this.notKept ?? this.tabOnly, last = this.endSent?.kept;
    this.settingAside = true;
    let timer: ReturnType<typeof setTimeout> | undefined;
    const limit = new Promise<boolean>(r => { timer = setTimeout(() => r(true), SAVE_WAIT_MS); });
    const late = await Promise.race([saving.then(() => false), limit]);
    clearTimeout(timer);
    if (late && last?.moves.length) this.site.kept.sides.put(last);
    this.settingAside = false;
    return !this.left && (this.notKept ?? this.tabOnly) === told;
  }

  /** Sets the game that the browser keeps in progress aside, so that another can take its place: one with moves goes
   *  into Your games, unfinished. It can be another tab's. Another tab can also start a game during the wait, or play
   *  the same one on: the page looks again after each wait, and sets that game aside too, up to ASIDE_MOST games. After
   *  them, a game with moves that is there still stays in progress, and no next game starts: the side pressed again
   *  tries again. Between the last look and the next game's write there is no wait of this tab. Answers whether the
   *  next game can start. It cannot once the visitor has left the page, or when the card has first to tell the player
   *  what became of a game (asideOne): the side pressed again then starts the next game. The wait has no limit, as the
   *  game must be in Your games before another takes its place. After SAVE_WAIT_MS the card says that the page saves it
   *  (`saving`). */
  private async setAside(): Promise<boolean> {
    const rules = this.rules, aside = this.site.setAside;
    let kept = this.toSetAside();
    if (!kept || !aside) return true;
    if (!rules) return false;
    this.settingAside = true;
    this.notKept = null;
    this.tabOnly = null;
    const sign = setTimeout(() => { this.saving = true; }, SAVE_WAIT_MS);
    try {
      for (let n = 0; n < ASIDE_MOST; n++) {
        if (!(await this.asideOne(kept, aside, rules))) return false;
        const now = this.toSetAside();
        // Nothing with moves, or the same game still, which the page could not set aside and the card said can go
        if (!now || isCopyOf(now, kept)) return true;
        kept = now;
      }
      return false;
    } finally {
      clearTimeout(sign);
      this.saving = false;
      this.settingAside = false;
    }
  }

  /** The game in progress that has to go into Your games before another takes its place: one with moves. Not the last
   *  game, whose end is still on its way there (PracticeGame's finish). Another tab that had the same game can have
   *  played it on since, or taken a move back: it is then set aside as any other. So is a game whose save failed in the
   *  site's own code (PracticeGame's `unsaved`): nothing else holds it. */
  private toSetAside(): K | null {
    const kept = this.site.kept.load(), ended = this.endSent;
    if (!kept?.moves.length || (ended && !ended.unsaved && isCopyOf(kept, ended.kept))) return null;
    return kept;
  }

  /** Sets one game aside by `aside`, for setAside. The browser then has no game in progress, unless another tab put its
   *  own there or played this one on. Answers whether another game can take its place. It cannot when the card has first
   *  to tell the player what became of the game:
   *  - The browser did not keep it in Your games, and this tab holds it: the card says why.
   *  - It could not be set aside (the engine cannot read it, the page failed, or nothing could hold it): it stays in
   *    progress, and the card says why, and that a new game can lose it (tellUnmade). The next game then replaces it.
   *  A tab can still play the game on, and it can then be set aside again: it gets a new run each time, the id under
   *  which the site stores it (send.ts, storedGame). */
  private async asideOne(kept: K, aside: NonNullable<PracticeSite<K, G>["setAside"]>,
                         rules: EngineWorker): Promise<boolean> {
    try {
      const id = await keptOrTold(() => aside({ ...kept, run: crypto.randomUUID() }, rules), this.tellNotKept);
      if (this.left) return false;
      // Nothing holds it: the browser refused it and this tab cannot copy it, or the site cannot read it
      if (!id) return this.tellUnmade(kept, this.notKept ? "unkept" : "unread");
      this.unmadeGame = null;
      this.tellKept(id);
      replaceCopy(this.site.kept, kept, null);
      return !this.notKept && !this.tabOnly;
    } catch (e) {
      if (this.left) return false; // the page ended its engine as it went, which is no failure (design 17)
      const unread = e instanceof EngineError; // the rules' refusal: a fault of the game kept, which sends no report
      const told = this.tellUnmade(kept, unread ? "unread" : "fault");
      if (!told && !unread) this.site.engineError(e, "practice");
      return told;
    }
  }

  /** Sets the last game aside from the page's memory: the site's code failed in the save of its end when the browser no
   *  longer had it, as the next game or another tab's had its place (play). It goes into Your games as unfinished,
   *  without its result. The page tells nothing of it, and no press waits for it. It can meet the same fault again, which
   *  has its report already (reportEnd): the game's side copy then stays for the next load. */
  private asideLate(kept: K) {
    if (!kept.moves.length || !this.rules) return;
    this.site.setAside?.(kept, this.rules).then(id => { if (id) this.dropSide(kept, id); }, () => {});
  }

  /** Puts each side copy that a closed tab left into Your games, unfinished, as a game set aside: when the rules have
   *  loaded, and before each new game. A copy of a game that a tab still plays stays (whenLeft). In a browser with no Web
   *  Locks it goes too, once at each length, as the copy goes with it. The page says nothing of it, and nothing waits for
   *  it. A copy that does not get into Your games stays for the next load: the browser refused it, the page failed, or
   *  the rules or the site cannot read it. No new game replaces a side copy, so the card's line on such a game
   *  (UNMADE_LINES, `unread`), which says that a new game loses it, would not be true. */
  private async saveLeft() {
    const rules = this.rules, aside = this.site.setAside;
    if (!rules || !aside) return;
    await Promise.all(this.site.kept.sides.all().map(runOf).map(run => whenLeft(run, async () => {
      const kept = this.side(run), as = JSON.stringify(kept); // as it is under the lock
      if (this.left || !kept || this.tried.has(as)) return;
      this.tried.add(as);
      try {
        const id = await aside(kept, rules);
        if (id) this.dropSide(kept, id);
      } catch (e) {
        if (!this.left && !(e instanceof EngineError || e instanceof NotKept)) this.site.engineError(e, "practice");
      }
    }).catch(() => {}))); // a tab still plays the game, or the browser refused the lock: the copy stays
  }

  /** The side copy of the game `run`, as it is now. */
  private side(run: string) { return this.site.kept.sides.all().find(k => runOf(k) === run); }

  /** The side copy of `kept` goes, once Your games has it as the game `id`: not when this tab alone holds that game, nor
   *  when its tab has played it on since. */
  private dropSide(kept: K, id: string) {
    const run = runOf(kept), now = this.side(run);
    if (now && isCopyOf(now, kept) && !gameTabOnly(id)) this.site.kept.sides.drop(run);
  }

  /** The page cannot make the game `kept`, set it aside or save its end: the card says so (unmade). Answers whether the
   *  card had said already that a new game can lose this game, and not another (WARNS_OF_LOSS): a new game can then
   *  replace it. */
  private tellUnmade(kept: K, why: Unmade): boolean {
    const last = this.unmadeGame;
    this.unmadeGame = { game: kept.started, why };
    return last?.game === kept.started && WARNS_OF_LOSS[last.why];
  }

  /** An attachment for the settings card's lines on the last game (PracticeNotice): the element that showLines scrolls to. */
  linesAt = (element: HTMLElement) => {
    this.lines = element;
    return () => { if (this.lines === element) this.lines = null; };
  };

  /** Brings the card's lines on the last game into view, once they show: a side pressed, or the answer to play from a
   *  start brought, started no game. The side buttons are at the card's foot and the lines at its top, out of view on a
   *  phone, and a player who misses them presses again, which can replace the last game. With no line, or once the
   *  visitor has left, it does nothing. */
  private async showLines() {
    await tick();
    if (this.lines) intoViewSmoothly(this.lines);
  }

  /** Back to the settings card, for the next game. */
  toSettings() {
    this.game?.end();
    this.game = null;
    this.confirming = null;
    this.notice = "";
    this.site.settings?.();
    this.phase = "settings";
  }

  /** Abort or Resign, once the player confirms it. */
  async confirm() {
    const g = this.game, what = this.confirming;
    this.confirming = null;
    if (!g || !what) return;
    if (what === "resign") return g.resign();
    this.trackEnd(g, "aborted");
    const id = await g.abort();
    if (this.game !== g) return; // Abort confirmed twice, during a slow save: the first took the player to the card
    this.toSettings();
    this.abortedId = id;
  }

  /** The answer to the question on a start brought: play from it (the game in progress is set aside), or go on with
   *  the game in progress. It answers once the rules are loaded. */
  async answer(fromBrought: boolean) {
    if (!this.replacing) return; // answered already: a double press
    this.replacing = false;
    if (fromBrought) {
      if (!(await this.setAside())) await this.showLines();
      return;
    }
    const kept = this.site.kept.load();
    if (!kept) return; // a game that another tab ended leaves the start brought
    this.brought = null;
    await this.play(kept, "resumed");
  }

  /** The browser did not keep the last game in Your games: the page says why (notKept). */
  private tellNotKept = (why: NotKept) => { this.notKept = why; };
  /** The last game's id in Your games, or null: the page says when this tab alone holds it (tabOnly). A game set aside
   *  that the browser keeps leaves what the page says of the last game, whose save can end during that wait. */
  private tellKept = (id: string | null) => {
    const why = id && gameTabOnly(id);
    if (why) [this.tabOnly, this.tabOnlyId] = [why, id];
  };
  /** The browser has kept since the game `id` that this tab alone held, so the page's lines on it go. A save of a side
   *  copy (saveLeft) can do that: Your games has one game for the same moves from the same start, whoever played them.
   *  The two lines can be of two games: the last one's save can end while the page sets another aside. */
  private keptSince = (store: string, id: string, lost: boolean) => {
    if (lost || store !== STORES.games) return;
    if (this.tabOnlyId === id) this.tabOnly = this.tabOnlyId = null;
    if (this.notKept?.held === id) this.notKept = null;
  };

  /** A takeback, from the latest position: the board shows it after. */
  takeback() {
    this.used("practice takeback");
    this.viewAt = null;
    void this.game?.takeback();
  }

  /** A step to the position `to`, kept from the start to the latest. */
  step(to: number) {
    const g = this.game;
    if (!g || this.last < 0) return;
    const k = Math.max(0, Math.min(this.last, to));
    if (k === this.shown) return;
    const into = k > this.shown ? g.played[k - 1] : null; // the move stepped through, forward
    if (k < this.shown) this.used("practice look back");
    this.viewAt = k === this.last ? null : k;
    if (into) this.site.forward?.(into);
  }

  /** The page's keys, as the review's: the arrows, Home and End, and j and k, step through the positions. Escape
   *  closes the question, and what the page has open (`open`), with `close`. */
  keydown(ev: KeyboardEvent, open = false, close = () => {}) {
    if (ev.defaultPrevented || ev.ctrlKey || ev.metaKey || ev.altKey || !this.game) return;
    const target = ev.target instanceof Element ? ev.target : null;
    if (target?.closest('input, textarea, [role="dialog"], [role="radiogroup"], [role="menu"]')) return;
    if (ev.key === "Escape" && (this.confirming || open)) { this.confirming = null; close(); }
    else if (ev.key === "ArrowLeft" || ev.key === "k") this.step(this.shown - 1);
    else if (ev.key === "ArrowRight" || ev.key === "j") this.step(this.shown + 1);
    else if (ev.key === "ArrowUp" || ev.key === "Home") this.step(0);
    else if (ev.key === "ArrowDown" || ev.key === "End") this.step(this.last);
    else return;
    ev.preventDefault();
  }

  /** The player's notes on the shown position, as the board gives them: a note drawn is a feature used. */
  note(notes: BoardNote[]) {
    if (notes.length > (this.notesAt[this.shown]?.length ?? 0)) this.used("note drawn");
    this.notesAt[this.shown] = notes;
  }

  /** A feature's first use in a game (design 17). */
  used(name: string) {
    if (this.game) this.site.trackOnce(`${this.game.kept.started} ${name}`, "feature", { feature_name: name });
  }

  /** A game's settings, with each event about it: counts and settings, never a move or the player's name. `form` is
   *  where the bot runs. */
  private params(g: G, form: BotMode) { return this.events.practiceParams(g.kept, form, navigator.hardwareConcurrency); }

  /** A game's end, once: its event, then the site's part. A game whose bot started in no form sent no practice_start,
   *  and sends no practice_end either (Hedge School's design 17). The site's part still keeps its moves (its
   *  design 25). An error of the code here goes into the report, and the game ends all the same. */
  private trackEnd(g: G, outcome: PracticeOutcome) {
    if (this.endSent === g) return;
    this.endSent = g;
    this.free = null;
    try {
      if (g.mode) {
        const params = this.events.practiceEndParams(g.kept, g.mode, navigator.hardwareConcurrency, outcome, g.played.length);
        this.site.track("practice_end", params);
      }
      this.site.ended?.(g, outcome);
    } catch (e) {
      this.reportEnd(g, e);
    }
  }

  /** The error report of a game's end, one for each game: the stored game and the game in Your games come from the same
   *  record, so one fault of the site's code can fail both. */
  private reportEnd(g: G, e: unknown) {
    if (this.endFailed === g) return;
    this.endFailed = g;
    this.site.engineError(e, "practice");
  }
}
