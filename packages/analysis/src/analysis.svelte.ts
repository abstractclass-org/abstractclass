// The analysis of one game in the browser, on KaTrain's schedule (core/game.py, analyze_all_nodes and analyze_extra):
// 1. the rules first: every position from the engine's rules in one request (describe_game), so the board works
//    before the network loads;
// 2. a sweep: every position at a small budget (KaTrain: fast_visits, 25), for the game's shape;
// 3. a label stage: every position at the label budget, since labels from the sweep are mostly wrong;
// 4. the Greats' confirmations: the position after the engine's second choice, searched as deep as the position
//    after the played edge (confirmGreats);
// 5. deeper where the player looks: the position on screen, searched in slices with its results shown as they come
//    (KaTrain: max_visits, 500).
// The budgets come from the measurement of label agreement against a deep search (docs/decisions/engine.md, "Label
// agreement against search budget", and again under protocol 0.3): 256 visits is the first budget whose mistake flags
// are mostly right, and the review's Lite depth searches 512, which finds two thirds of the mistakes.
// Results are kept in the browser (cache.ts).
//
// The engine's settings (design 09) change this schedule while it runs: the engine can be off (no search starts, and
// what was found stays), the label budget can be deeper, the position on screen has its own visits and time limit,
// and another network starts the analysis again in a new pool.
//
// The game is a tree (tree.ts): the player can add variations, and a variation's positions are searched as the game's
// are, when the player looks at them. A game's variations are kept in the browser (kept.ts), as Lichess keeps its
// analysis tree (ui/analyse/src/idbTree.ts).
//
// The Analysis board (design 21) is the same analysis in its board form: its main line is the player's and changes
// (setMain), its moves have labels only where the player asks (judge), and no stage runs: the engine searches the
// position on screen and the moves evaluated.
//
// The analysis is every game's (design 29): the game (game.ts) gives the positions from the engine's fields, the moves
// played, a move's name, the rules for the player's moves and a line's steps. `G` is the game's types.
import { earlySlice, searchQuery } from "./query.ts";
import { toAnalysis } from "./reply.ts";
import { positionQuery } from "@abstractclass/engine/protocol.ts";
import { errorText } from "@abstractclass/engine/errors.ts";
import { BOARD_ID, boardAfter, boardOf, boardsJoin, branchNodes, cutLine, isReadBoard, keptNode, leastOrders, mainLine, mergeBranches,
         readKept, standingChanges, treeAfter, wholeLines, type BoardSetting, type KeptBoard, type KeptBranches, type KeptNode,
         type TreeChange } from "./kept.ts";
import { withKomi, type Game, type GameTypes, type Player } from "./game.ts";
import { deepEnough, earlierIndex, equalDepth, keepsGain, moverScore, moverWin, onlyMove, otherCandidate, reviewDataOf, sameMove, secondChoice,
         turnFrom, withTwins, type Analysis, type Candidate, type GameEnding, type ReviewData } from "./model.ts";
import { ONLY_MOVE_GAP } from "./labels.ts";
import { judgeTry, lookDue, turnDone, type LearnEvent, type Moment } from "./learn.ts";
import { isWithin, mainIndex, parentKey, pathKey, prefixKeys, sameNodes, sharedLength } from "./tree.ts";
import { STORES, dbKeep, dbRead, dbUpdate, onKept, refusedAtOpen, tabChange, tabOnly,
         type StoreFailure } from "@abstractclass/storage/db.ts";
import type { WhyNotKept } from "./games.ts";
import { keepStorage } from "@abstractclass/storage/persist.ts";
import { DEEP_VISITS, LABEL_VISITS, MAP_SLICE, MAP_VISITS, SWEEP_VISITS, analysisKey, keyMoves, cacheGetAt, cacheGetAtLeast, cachePut, mapGet, mapPut,
         warmCache } from "./cache.ts";
import { EngineError, Stopped } from "@abstractclass/engine/client.ts";
import { EngineFailed, answered } from "@abstractclass/engine/startCheck.ts";
import { nextTask } from "@abstractclass/engine/channel.ts";
import { Cancelled, type EnginePool } from "@abstractclass/engine/pool.ts";

const SLICE_VISITS = 32;
/** A search's result at its end. A search that ended by itself, not stopped, reached its budget (`visits`), also when
 *  the engine spent fewer visits: Blueprints' search of the root's views gives each view a pass and each of a few
 *  candidates a check, and spends less than its budget when its passes find few candidates (the engine repository's
 *  games/blueprints/README.md, "The search of the root's views"). Its depth is then the budget, so that the stages
 *  take it as done and do not search it again. Enclosure's searches always reach their budget. */
const endedAt = <M>(a: Analysis<M>, reply: { terminated?: boolean }, visits: number): Analysis<M> =>
  !reply.terminated && a.visits < visits ? { ...a, visits } : a;
/** Whether a task's error is no engine error: the pool dropped the task before it ran (Cancelled), or ended its worker
 *  for another pool (Stopped). */
const notRun = (e: unknown) => e instanceof Cancelled || e instanceof Stopped;
/** The catch of a search whose caller has nothing more to do: search() keeps its failure (markFailed). */
const keptBySearch = () => {};
/** The word that starts the key of another engine task's failure than a search's (GameAnalysis.failed). */
const TASK_WORD = /^(walls|map|size) /;
// The searches' results are applied together, at most this often: their results so far and their final results, with
// what a search's end changes (the stages' progress, its mark). With every worker and the GPU's 16 searches posting a
// slice, results come tens of times a second, the sweep's searches end one after another, and each change of the
// analysis runs the review again.
export const BATCH_MS = 100;
// A variation edge's evaluation, asked for in its menu, comes after the position on screen and before the rest. The
// ownership that the board shows comes just after the position on screen (askOwnership), as do its weak walls
// (askWalls), and the threat after it
// (askThreat): it gives way to the search of the player's own position. Its size's search (askSizeResult) comes after
// the threat's own, so that the threat's line shows first.
const PRIORITY = { focus: 10, ownership: 9, threat: 8, size: 7, judge: 6, label: 2, sweep: 1, mapPass: 0 };

/** The state of a position's map (GameAnalysis.mapState). */
export type MapState = "ready" | "searching" | "waiting" | "none" | "unavailable" | "unasked";
/** The state of a position's weak walls (GameAnalysis.wallState): as a map's, and `unsupported` where the engine gives
 *  none: its module is older than protocol 0.6.2, or refuses the field. */
export type WallState = MapState | "unsupported";
/** The state of a position's threat (GameAnalysis.threatState): as a map's, and `off` while the engine is off. */
export type ThreatState = MapState | "off";
/** What a pass costs the side to move (GameAnalysis.threatCost): win chance, and the lead where both have it. */
export type ThreatCost = { win: number; points: number | undefined };

/** A position in a variation: the board, the move that led to it, its analysis once searched, its place among the
 *  variations from its parent (the lower first), and whether the player asked for the move's quality. */
export interface BranchNode<G extends GameTypes> {
  position: G["position"]; move: G["played"]; analysis?: Analysis<G["move"]>; order: number; judged?: boolean;
}
/** The nodes of `tree` as the browser keeps them. */
const asKept = <G extends GameTypes>(tree: Record<string, BranchNode<G>>): KeptNode[] =>
  Object.entries(tree).map(([key, n]) => keptNode(key, n.order, n.judged));
/** Why the browser did not keep a change of the player's (GameAnalysis, whyNotKept). `kept`: the store has kept it
 *  since, with another write than the tree's own, such as the review's mark on the game (db.ts, onKept). `changes`: the
 *  changes of a game's variations that the store lacks, in their order. The tab's memory has them too, until they go with
 *  a deleted game ("deleted"). Where the game comes back, the next write makes them again (write). */
class NotKeptChange {
  why = $state.raw<WhyNotKept>()!;
  kept = $state(false);
  readonly changes: readonly TreeChange[];
  constructor(why: WhyNotKept, changes: readonly TreeChange[] = []) { this.why = why; this.changes = changes; }
}
/** The changes that the store lacks, by the note `noted` (GameAnalysis, notKept). */
const lackingChanges = (noted: NotKeptChange | null) => (noted && !noted.kept ? noted.changes : []);
/** For each tree of which the browser did not keep a change of the player's in this tab, by its id: why (GameAnalysis,
 *  whyNotKept). While the tab's memory holds a change, the site opens its pages again in the tab (@abstractclass/site's
 *  tabPage.svelte.ts), and the next analysis of the tree starts from this. The memory itself does not tell the player's
 *  changes from the page's own lines (keepBranches, `own`). A change that went with its deleted game has no entry: the
 *  next analysis does not show it. */
const whyById = new Map<string, NotKeptChange>();
// One listener for the visit, which holds no page. A change that went with its game gets that reason on the open page
onKept((store, id, lost) => {
  const change = store === STORES.branches ? whyById.get(id) : undefined;
  if (!change) return;
  if (lost) { change.why = "deleted"; whyById.delete(id); } else change.kept = true;
});
/** The reason of a write that ended with `failure` (db.ts), or null: the browser kept it. */
async function whyOf(failure: StoreFailure | null): Promise<WhyNotKept | null> {
  if (!failure) return null;
  if (await refusedAtOpen()) return failure === "full" ? "fullAtOpen" : failure;
  return failure === "full" ? "full" : "fault";
}
/** What a page gives its analysis besides the game. */
export interface AnalysisOptions {
  /** The board's form (design 21), for a board kept under another id than BOARD_ID. */
  board?: boolean;
  /** The board's main line ends where the page sets it (setMain): a line from its end is a variation, as after a
   *  game's last move. Without it, a line from the main line's end makes it longer, and the main line goes on along
   *  each position's first variation, as on Lichess's board. Hedge School's Openings: the opening book's main line. */
  fixedMain?: boolean;
  /** The board's own values of a position for its view, ahead of a search's: its area map (mapAt) and its win chance
   *  (winAt). They give no label: the moves evaluated are searched. Hedge School's Openings gives the opening book's
   *  values of each position that the book holds (its design 32), where the engine waits. */
  viewValues?: (path: string[]) => { ownership: number[]; blueWin: number } | undefined;
  /** The game's komi, Red's starting score (Hedge School's design 24): a record's `Komi` tag. Every search asks the
   *  engine at it, the stored results' keys hold it, and the positions' scores count it. 0 by default. */
  komi?: number;
  /** The browser failed to read the board kept under the same id (kept.ts, readKept), and a new board opens in its
   *  place: no change is written before that board is read (readAgain). */
  unread?: boolean;
  /** Where the board on the screen and the unread kept one cannot join (readAgain): `ask` asks the player whether the one
   *  on the screen replaces the kept one, and `reopen` opens the kept one after a "no". */
  replace?: { ask: () => Promise<boolean>; reopen: () => void };
}

export class GameAnalysis<G extends GameTypes> {
  moves: string[];
  mainNames: string[] = []; // the game's moves as the tree names them (the game's moveName), once the rules ran
  mainKeys: string[] = [""]; // the path key of each position of the game: the first i moves
  // Raw state: these arrays are replaced, never changed in place, so the page reads plain objects, not proxies.
  positions = $state.raw<G["position"][]>([]);
  played = $state.raw<G["played"][]>([]);
  analysis = $state.raw<(Analysis<G["move"]> | undefined)[]>([]);
  branches = $state.raw<Record<string, BranchNode<G>>>({}); // by path key
  // Positions outside the tree, by path key: the positions after the engine's second choice, searched to confirm a
  // Great (confirmGreats).
  outside = $state.raw<Record<string, Analysis<G["move"]>>>({});
  // The opening book's values of the game's positions that the book holds, by index (useBook): the review judges by
  // them in place of the engine's results there, and the stages search none of those positions.
  bookResults = $state.raw<(Analysis<G["move"]> | undefined)[]>([]);
  // The book's values of the variations' positions that the book holds, by path key (useBook's `lookup`). The book
  // holds positions, not lines: a variation that reaches a book position by another move order takes its values too.
  private branchBook = $state.raw<Record<string, Analysis<G["move"]>>>({});
  private bookLookup: ((position: G["position"]) => Promise<Analysis<G["move"]> | undefined>) | null = null;
  private bookAsked = new Map<string, Promise<void>>(); // the lookups, by path key
  rulesReady = $state(false);
  engineReady = $state(false);
  paused = $state(false); // the engine is off: no search starts
  labelVisits = $state(LABEL_VISITS); // the label stage's budget
  focusVisits = $state(DEEP_VISITS); // the position on screen is searched to this many visits,
  focusSeconds = $state<number | null>(null); // for at most this many seconds (null: no limit)
  // The positions whose search stopped at the time limit, by path key: the visits and the limit then. Such a position is
  // not searched again for the same settings.
  timed = $state.raw<Record<string, string>>({});
  // Why the rules refuse the game (start): the pages show it in the place of the review. Or, with rulesReady, the
  // engine's failure while the kept lines loaded (addNodes), which only a new load of the page ends.
  error = $state("");
  // The rules refused the game (the engine's error reply), and `error` is their reason. Else the engine failed as it
  // read the game (its worker did not start, or it threw): `error` is the code's message, and the pages show their
  // own line (engineLine).
  refused = $state(false);
  /** The engine's first failure as the game or the board opened: as it read the game (start), or a kept line
   *  (addNodes). The page sends it in one error report (Hedge School's design 17), so that several failed lines are one
   *  failure. Its cause is the engine's own error. Null where the rules took or refused all of it, and where the page
   *  ended the engine (Stopped), which is no failure of it. A line that the engine fails to read later changes nothing
   *  here. */
  openFailure: EngineFailed | null = null;
  // The engine's failures that still hold, with their errors, the latest last: the panel shows it (engineError).
  // - A search's failure, by its position's path key. Only the moves that wait for the position say so (judgeFailed).
  //   It clears when a new search of the position runs, or when a result of the position comes: from any search of it
  //   (also one that ran when the other failed), or from the store.
  // - Another engine task's failure, by the task's word and its key, which no position's key is (a move's name is a
  //   point's or an edge's): of a position's walls (`walls <path key>`) until its walls come, of its map
  //   (`map <path key>`) until a map comes, and of a search for the threat's size (`size <size key>`) until its result
  //   comes or the threat ends (dropThreat).
  // The deletion of a position clears its failures and those of the positions after it (deleteFrom). Another network
  // clears all.
  private failed = $state.raw(new Map<string, string>());
  focusing = $state<string | null>(null); // the path key of the position searched for the player, while it runs
  // For each position, by path key, the visits of the deepest result that the store has: a result read from it, or a
  // search's final result, whose write comes before its batch. Only such a result meets a search's budget, and the
  // review's counts read it, so that they read the same as the store. A search's results so far do not: when the search
  // stops before its end (the player moves on, its time limit, the engine off), the store never gets them.
  private stored = $state.raw<Record<string, number>>({});
  private stopFocus: (() => void) | null = null;
  private focusGeneration = 0; // a new focus makes every earlier focus search stale
  private held = $state<string | null>(null); // the path key of the position whose search the page holds (holdFocus)
  private passes = 0; // a new run of the stages, or another network, makes the earlier one stop after its sweep
  private greatSearches = new Set<string>(); // the Greats' searches queued or running (searchOnce)
  // Those that run and that the pool cannot stop yet: each call lets the pool stop one, to give way (openMoment)
  private greatStops = new Set<() => void>();
  private pauses = 0; // how many times the engine went off (searchOnce)
  // The positions whose search runs now, by path key, with each search's visits: their analysis can still change (the
  // page's gleam on a line)
  private running = $state.raw<Record<string, number[]>>({});
  // The maps added to positions without one, by path key (askOwnership, Hedge School's design 30): a position whose
  // result was stored before the ownership, and the position after a candidate, for the candidate's map. From the
  // store, or from a short search of the position alone, which the store then keeps. They never replace a result.
  private ownership = $state.raw<Record<string, number[]>>({});
  // The maps being added, by path key: each one's state (its search waits for the engine, or runs), and the task that
  // holds it. Only that task changes or ends the state. The page's own task holds its map until it ends. The engine
  // off takes the map stage's maps from it (setPaused), and another network drops them all.
  private mapWork = $state.raw<Record<string, { state: "waiting" | "searching"; task: { pass: boolean } }>>({});
  // A review snapshot (Hedge School's design 20): the search and the network file of its results, whose maps it reads from
  // the store (freeze). Its maps that the store lacks, by path key, cannot come: a review snapshot does no searches.
  private frozen: { search: string; model: string } | null = null;
  // Board: its own network, kept with its tree (kept.ts, KeptBoard's `network`): an analysis file's, or one chosen for
  // it. The page searches with it. Undefined: the browser's.
  private boardNetwork: string | undefined;
  private unstored = $state.raw(new Set<string>());
  private mapPassOn = $state(false); // the map stage runs (passMaps)
  // What the page asked for last: the maps (askOwnership) and the pass (passMaps). A call that comes before the engine
  // is ready, or while it is off, does its work once the engine is ready or on again (askAgain).
  private askedPaths: string[][] = [];
  private passWanted: { on: boolean; from: string[] } = { on: false, from: [] };
  private mapPassLeft = 0; // its tasks that have not ended
  private mapPassRun = 0; // the map stage's number: the tasks of a stopped stage, which can end later, touch no other
  private mapless = $state.raw(new Set<string>()); // the positions of a line that the engine did not search: an ended game
  private ownershipWanted = new Set<string>(); // the positions asked for last: a search queued for another one is skipped
  // The threat (askThreat, Lichess's "Show threat"): the position that the page asked for last, the path keys of that
  // position and of the position after its pass (the threat's position), and the search of the threat's position while
  // it waits or runs. Another position's threat, another Depth, the engine off and another network make the earlier
  // searches stale (dropThreat).
  private threatAsked: string[] | null = null;
  private threatKeys: { position: string; threat: string } | null = null;
  private threatWork = $state.raw<{ key: string; state: "waiting" | "searching" } | null>(null);
  private stopThreat: (() => void) | null = null;
  private threatGeneration = 0;
  // The positions after a pass, from the rules, by path key: where the pass ends the game, the engine searches none.
  // A review snapshot's threats that the store lacks cannot come.
  private passed = $state.raw<Record<string, G["position"]>>({});
  private unstoredThreats = $state.raw(new Set<string>());
  // The results that the threat's size compares (sizeResultAt), from searches with the threat's settings, by path key
  // and settings (sizeKey): the focus's and the threat's own searches, which the tree keeps only where they are the
  // deepest, and where a position's own result is deeper, the store's or a search's (askSizeResult). `done`: from the
  // store, or the search ended (its visits, or its time limit). Else the search's results so far, which go when it
  // stops (dropThreat). The searches of askSizeResult that run, each with its stop, by the same key.
  private sizeResults = $state.raw<Record<string, { analysis: Analysis<G["move"]>; done: boolean }>>({});
  private sizeSearches = new Map<string, { stop?: () => void }>();
  // Enclosure's weak walls (protocol 0.6.2, askWalls), by path key: one network evaluation of the position, on a CPU
  // worker, as the GPU module refuses the field. Kept for the page's visit only: a prototype (Hedge School's
  // design 30, "The weak walls"). The position asked for last, the searches that wait or run, the positions that
  // got none (the engine refused the position), and whether the engine gives none at all.
  private walls = $state.raw<Record<string, G["walls"]>>({});
  private wallsAsked: string[] | null = null;
  private wallWork = $state.raw<Record<string, "waiting" | "searching">>({});
  private wallless = $state.raw(new Set<string>());
  private wallsUnsupported = $state(false);
  // Learning from mistakes (Hedge School's design 35, item 4): the moment that is open (openMoment), and the player's try
  // of it (playTry): its line from the start, whether its turn is whole, and who hears of it. `searched`: the generation
  // of the search that was asked for it, so that it is asked for once.
  private moment = $state.raw<Moment<G> | null>(null);
  private trying: { path: string[]; whole: boolean; tell: (event: LearnEvent<G>) => void; searched?: number } | null = null;
  // The positions that the try added, by path key. They are not the player's before the try is accepted (claim), so
  // `branches` lacks them, and no write, link or export of the tree takes them. The screen has them from shownBranches.
  // Their analysis is outside the tree (outside), where it stays readable once they are gone.
  private tryNodes = $state.raw<Record<string, BranchNode<G>>>({});
  // For each whole try of the visit (looksKey): the seconds that its searches have run, by the worker's clock, and
  // whether the first look at it has been taken. A search that stops goes on from them, and so does the same turn tried
  // again.
  private tried = $state.raw<Record<string, { seconds: number; looked: boolean }>>({});
  private stopTrySearch: (() => void) | null = null;
  private tryGeneration = 0; // another try, its end or a stop makes the earlier search stale
  private tryCalls = 0; // another move of a try (playTry), or its end, makes a move that waits for the rules stale
  private era = 0; // another network starts a new era: results from an earlier one are dropped
  private pool: EnginePool;
  // The pool still has the old network: from dropAnalysis until usePool gives the next pool, or keepPool keeps this one
  private stalePool = false;
  // The kept tree as the store had it, less what was deleted meanwhile, while its lines load, and from then on where the
  // engine failed to read one (`failed`, with the changes up to then): its nodes, and a board's main line (addNodes).
  // `failed` too for a tree that the browser gave only after the page showed without it (readAgain).
  // A link or a file of the board then has this tree with the player's changes (nodesToKeep), and a deletion or a
  // promotion of one of its nodes is the screen's alone (changesToKeep): a new load of the page brings it back whole.
  private heldTree: { nodes: KeptNode[]; main: string[]; failed: boolean } | null = null;
  // The browser failed to read the kept tree (readKept), so the screen lacks it: a change reads it again before it
  // writes
  private unread = $state(false);
  /** The browser did not give the kept tree as the analysis started. The page then holds the room of its line for
   *  changesUnkept, so that nothing moves when that line comes or goes (@abstractclass/review/UnreadLine.svelte). */
  openedUnread = $state(false);
  // Why the browser's store lacks a change of the player's, the latest reason alone (keepBranches), or null
  private notKept = $state.raw<NotKeptChange | null>(null);
  /** The browser does not keep a change of the player's: at that change it still failed to read the kept tree. So the
   *  change is on this tab's screen alone, until a later change reads the tree and the browser keeps them all. */
  changesUnkept = $state(false);
  /** Why the browser did not keep a change of the player's, but for a tree that it still fails to read (changesUnkept),
   *  or null. The change is in the tab's memory alone (db.ts), until the store keeps a later change, which takes it
   *  along, or gets it with the game's own write (NotKeptChange, `kept`). A board belongs to no game: its own writes
   *  alone say whether its changes are kept, as one can leave them out (write, "board").
   *  A change of a deleted game is on the screen alone, until a later change finds the game there again and takes it
   *  along. The page says so (@abstractclass/review/NotKeptNote.svelte), also where it opens the tree again in the tab
   *  (start). */
  get whyNotKept(): WhyNotKept | null {
    const change = this.notKept;
    return !change || this.changesUnkept || (change.kept && !this.board) ? null : change.why;
  }
  private readonly replace: AnalysisOptions["replace"];
  // That read (readAgain), or the question of which board stays (replaceKept): one for the changes that come meanwhile
  private reading: Promise<boolean> | null = null;
  // The player's changes that no write has taken yet, in order (keepBranches): the ones before a read that still fails,
  // the ones that a "no" of the player left out (replaceKept), and the lines that the rules refused, which drop at the
  // next change
  private unkept: TreeChange[] = [];
  // The latest write of the tree: null once the browser kept it, else why not ("board": another tab's board stays)
  private writing: Promise<WhyNotKept | "board" | null> = Promise.resolve(null);
  // The path keys of the kept nodes that the engine failed to read, or that the browser gave after the page showed
  // without them (readFailure)
  private unreadLines = $state.raw<string[]>([]);
  private deletions: string[] = []; // the path keys that the player deleted in this visit, in order (deletedSince)
  private promoted: string[] = []; // the path keys of the promotions that the writes carried, the latest last (nodesToKeep)
  // The latest write of a board that replaces the kept one (replaceKept), with the reason as whyNotKept's, or null: none
  private replacing: Promise<WhyNotKept | null> | null = null;
  private changes = new Set<Promise<unknown>>(); // the tree's changes under way, with their writes (changing, takeFrom)
  private readonly game: Game<G>;
  private readonly id: string; // the game's id in the site's store, under which its variations are kept, or the board's
  private nextOrder = 0;
  readonly board: boolean; // the Analysis board's form (design 21)
  private readonly viewValues: AnalysisOptions["viewValues"] | null; // the board's own values for its view (AnalysisOptions)
  private readonly fixedMain: boolean; // the main line ends where the page sets it (AnalysisOptions)
  // The board's start in the notation: a set-up start, or the standard start of a game's size, its empty board
  // (game.ts, BoardSize). Null for the standard start of a game of one board
  readonly startPosition: string | null;
  readonly komi: number; // the game's komi, Red's starting score (AnalysisOptions)
  // The board's main-line moves that the player asked to evaluate, by path key: only these have labels. A variation node
  // keeps its own flag (judged).
  judgedMain = $state.raw<Record<string, true>>({});
  // The batch (BATCH_MS): the results that wait for it, the deepest for each position by path key (or for each of the
  // threat's sizes, sizeKey), each with what keeps it, and what runs once it has applied them.
  private batch = new Map<string, { visits: number; apply: () => void }>();
  private batchSteps: (() => void)[] = [];
  private batchTimer?: ReturnType<typeof setTimeout>;

  /** The analysis of the moves `moves` of `game`, from `startPosition` (the board's start), whose tree is kept
   *  under `id`: the game's id (the site's store), or BOARD_ID for the Analysis board, which takes the board's form. A
   *  board kept under another id takes the form by `options` (AnalysisOptions `board`). */
  constructor(game: Game<G>, pool: EnginePool, moves: string[], id: string, startPosition: string | null = null,
              options: AnalysisOptions = {}) {
    this.game = game;
    this.pool = pool;
    this.moves = moves;
    this.id = id;
    this.board = options.board ?? id === BOARD_ID;
    this.viewValues = options.viewValues ?? null;
    this.fixedMain = !!options.fixedMain;
    this.startPosition = startPosition;
    this.komi = options.komi || 0;
    this.unread = !!options.unread;
    this.replace = options.replace;
    this.analysis = Array(moves.length + 1).fill(undefined);
  }

  /** The positions that the stages search: each before a move, and the end where the game is not over (an unfinished
   *  game), so that its last move gets a label. */
  get passCount() { return this.moves.length + (this.positions.at(-1)?.over === false ? 1 : 0); }

  /** The game's positions that the sweep has searched, and the label stage: whose result in the store has their budget.
   *  The end too, where the game is not over (passCount). */
  get swept() { return this.storedCount(SWEEP_VISITS); }
  get labelled() { return this.storedCount(this.labelVisits); }
  private storedCount(visits: number) {
    return this.mainKeys.filter((k, i) => this.bookResults[i] || this.storedAt(k) >= visits).length; // the book's: done
  }

  /** Whether the review's own work can still change the analysis at `path`: a search of it runs now to the visits that
   *  it shows or more (a shallower result does not replace it, keep), or the label stage has yet to reach them. */
  pending(path: string[]): boolean {
    const shown = this.analysisOf(path)?.visits ?? 0;
    if (this.running[pathKey(path)]?.some(visits => visits >= shown)) return true;
    const i = mainIndex(path, this.mainNames);
    if (this.board || i === null || i >= this.passCount || this.paused || !this.engineReady || this.bookResults[i]) return false;
    return shown < this.labelVisits;
  }

  /** Whether the search of the position at `path` stopped at the time limit, with the focus settings as they are. */
  stoppedByTime(path: string[]) {
    return this.timed[pathKey(path)] === `${this.focusVisits} ${this.focusSeconds}`;
  }

  /** The game as the review reads it. */
  data(players: ReviewData<G>["players"], ending?: GameEnding): ReviewData<G> | null {
    if (!this.rulesReady) return null;
    // Each position's analysis with its twins by position (withTwins). A game without them keeps its own array.
    const own = this.game.afterKey ? this.analysis.map((_, i) => this.mainAnalysis(i)) : this.analysis;
    return reviewDataOf(this.game, { players, positions: this.positions, played: this.played, own, book: this.bookResults, ending },
                        (i, name) => this.analysisAfter(i, name));
  }

  /** Takes the opening book's values (model.ts, Analysis `book`) for the game's positions that the book holds, by
   *  index (undefined elsewhere): the review judges by them in place of the engine's results there (data), with the
   *  book's area maps (mapAt), and the stages do not search those positions (Hedge School's design 32). The engine
   *  still searches the position on screen there, for the analysis column (focus). The book loads in parts, so a call
   *  can come once the stages run: a position that they searched before keeps that result for the column. Only where
   *  the analysis takes the book (takesBook).
   *  `lookup` gives the book's values of any position, or undefined where the book does not hold it or its part does
   *  not load. The variations' positions take their values from it (valuesAt): "Evaluate quality" does not search those
   *  positions (judge), and the labels read the book's values there, as on the game's line. The lookup must settle:
   *  "Evaluate quality" waits for it before it searches (askBook), so a lookup that does not settle stops the search. A
   *  site's book holds each read of its files to a time limit for this (Hedge School's book.ts, Book.get). */
  useBook(results: (Analysis<G["move"]> | undefined)[],
          lookup?: (position: G["position"]) => Promise<Analysis<G["move"]> | undefined>) {
    if (!this.takesBook) return;
    this.bookResults = results;
    if (!lookup) return;
    this.bookLookup = lookup;
    for (const key of Object.keys(this.shownBranches)) void this.askBook(key);
  }

  /** Whether the analysis takes the opening book's values (useBook). Not on the board, whose analysis takes no book,
   *  nor at a komi: the book's values are the engine's at komi 0 (Hedge School's design 24). */
  get takesBook(): boolean { return !this.board && !this.komi; }

  /** The book's values that the review takes at the position at `path` (useBook): a position of the game, or of a
   *  variation once the book has answered for it. */
  private bookAt(path: string[]): Analysis<G["move"]> | undefined {
    const i = mainIndex(path, this.mainNames);
    return i === null ? this.branchBook[pathKey(path)] : this.bookResults[i];
  }

  /** The values that judge the position at `path`, the game's or a variation's: the book's where the review takes them
   *  (bookAt), else the engine's (analysisOf). The game's line reads the same in `data`. */
  valuesAt(path: string[]): Analysis<G["move"]> | undefined {
    return this.bookAt(path) ?? this.analysisOf(path);
  }

  /** Asks the book once for the values of the variation's position with path key `key` (useBook's `lookup`), and
   *  keeps them for bookAt. None where no book has come yet, where the key is no variation's, where the book does not
   *  hold the position, and where the lookup fails: the position is then searched, as without a book. */
  private askBook(key: string): Promise<void> {
    const node = this.nodeAt(key), lookup = this.bookLookup;
    if (!node || !lookup) return Promise.resolve();
    let asked = this.bookAsked.get(key);
    if (!asked) {
      asked = lookup(node.position).catch(() => undefined).then(a => {
        if (a) this.branchBook = { ...this.branchBook, [key]: a };
      });
      this.bookAsked.set(key, asked);
    }
    return asked;
  }

  /** The analysis of the position after the turn's other candidate at `path` (otherCandidate), which confirms a Great by
   *  turn. */
  otherAt(path: string[], turn: (G["move"] | null)[]): Analysis<G["move"]> | undefined {
    const other = otherCandidate(this.game, this.analysisOf(path), turn);
    return other ? this.analysisOf([...path, this.game.moveName(other.edge)]) : undefined;
  }

  /** The analysis of the position before the other player's last turn, for a move of `mover` from the position at `path`
   *  (model.ts, keepsGain and earlierIndex), on the path's line: the game's or a variation's. The book's values where the
   *  review takes them (useBook), as the labels read them (data). */
  earlierAt(path: string[], mover: Player): Analysis<G["move"]> | undefined {
    const earlier = this.earlierPath(path, mover);
    return earlier && this.valuesAt(earlier);
  }

  /** The path of the position before the other player's last turn (earlierAt), or undefined where the line has none. */
  private earlierPath(path: string[], mover: Player): string[] | undefined {
    const k = earlierIndex(j => this.moveInto(path.slice(0, j))!.player, path.length, mover,
                           this.game.turn(this.positions[0]?.count ?? 0).first);
    return k === undefined ? undefined : path.slice(0, k);
  }

  /** Describes every position (the rules, no network), and adds the game's variations kept from an earlier visit. */
  async start() {
    const read = this.board ? null : readKept<KeptBranches>(this.id); // while the rules answer
    let kept: KeptBranches | null = null;
    try {
      const described = (await this.pool.rules.describeGame<G["fields"]>(this.query([], this.moves))).reply.positions;
      const positions = described.map(d => this.positionOf(d));
      const played = this.moves.map((m, i) => this.game.played(m, described[i], described[i + 1]));
      // Before rulesReady: a change from then on finds the kept lines held (addNodes), or not read (readAgain)
      if (read) ({ kept, unread: this.unread } = await read);
      this.openedUnread = this.unread;
      // A game with no variations that has a row there was deleted in another tab, and its changes with it (db.ts, present)
      const held = this.board || kept ? tabOnly(STORES.branches, this.id) ?? tabChange(STORES.branches, this.id) : null;
      if (!held) whyById.delete(this.id); // an import of the game took the changes along, or the game is gone
      else this.notKept = whyById.get(this.id) ?? null; // since an earlier opening in the tab
      this.played = played;
      this.positions = positions;
      this.mainNames = this.played.map(m => this.game.moveName(m.edge));
      this.mainKeys = prefixKeys(this.mainNames);
      this.rulesReady = true;
    } catch (e) {
      this.error = errorText(e);
      this.refused = e instanceof EngineError;
      if (!this.refused && !(e instanceof Stopped)) this.openFailure = new EngineFailed("error", e);
      return;
    }
    if (!this.board) await this.addNodes(branchNodes(kept)); // the board's come from its page (loadBoard)
  }

  /** The variations as the screen shows them: the player's own (branches), and the positions of a try with no verdict yet
   *  (playTry). Whatever stores or sends the variations, or edits them, reads `branches`. */
  shownBranches = $derived({ ...this.branches, ...this.tryNodes });

  /** The variation node with path key `key`, the player's or a try's. */
  private nodeAt(key: string): BranchNode<G> | undefined { return this.branches[key] ?? this.tryNodes[key]; }

  /** The analysis of the position after the move `name` from the game's position `i`, with no path built: the review
   *  asks it for every position at each result. */
  private analysisAfter(i: number, name: string): Analysis<G["move"]> | undefined {
    if (name === this.mainNames[i]) return this.analysis[i + 1];
    const key = i ? `${this.mainKeys[i]} ${name}` : name;
    return this.branches[key]?.analysis ?? this.outside[key];
  }

  /** The analysis of a position anywhere in the tree, with its twins by position (twinsAt), or outside it (a Great's
   *  confirmation). */
  analysisOf(path: string[]): Analysis<G["move"]> | undefined {
    const i = mainIndex(path, this.mainNames);
    if (i !== null) return this.mainAnalysis(i);
    const key = pathKey(path), branch = this.branches[key], a = branch ? branch.analysis : this.outside[key];
    const node = this.nodeAt(key);
    return node ? this.twinsAt(key, node.position, a) : a;
  }

  /** The analysis of the game's position `i`, with its twins by position (twinsAt). */
  private mainAnalysis(i: number): Analysis<G["move"]> | undefined {
    return this.twinsAt(this.mainKeys[i], this.positions[i], this.analysis[i]);
  }

  /** The analysis `a` of the tree's position `before` with path key `key`, with the moves that give one position as
   *  twins (model.ts, withTwins): the engine's candidates, and the tree's moves from the position (treeMoves). */
  private twinsAt(key: string, before: G["position"] | undefined, a: Analysis<G["move"]> | undefined) {
    return a && before && this.game.afterKey ? withTwins(this.game, a, before, this.treeMoves.get(key)) : a;
  }

  /** The tree's moves from each position, by its path key: the game's move, then the variations' in the order they were
   *  added. Only for a game whose moves can give one position (`afterKey`): twinsAt and nodesOf read them. */
  private treeMoves = $derived.by(() => {
    const out = new Map<string, (G["move"] | null)[]>();
    if (!this.game.afterKey) return out;
    this.played.forEach((m, i) => out.set(this.mainKeys[i], [m.edge]));
    for (const [key, node] of Object.entries(this.shownBranches)) {
      const parent = parentKey(key), moves = out.get(parent);
      if (moves) moves.push(node.move.edge);
      else out.set(parent, [node.move.edge]);
    }
    return out;
  });

  /** The path `target`, with each move that gives the same position as a move of the tree from there on that move
   *  (tree.ts, sameNodes): one position is one node (Cyanotype's design 33, item 9). `target` itself for a game without
   *  `afterKey`. The moves that the path shares with the game are on the tree already, so a long game's are not read. */
  nodesOf(target: string[]): string[] {
    const afterKey = this.game.afterKey;
    if (!afterKey) return target;
    const pass = this.game.moveName(null);
    return sameNodes(target, path => (this.treeMoves.get(pathKey(path)) ?? []).map(m => this.game.moveName(m)), (path, name) => {
      const before = this.positionAt(path);
      return !before ? null : name === pass ? name : afterKey(this.game.parseMove(name), before);
    }, sharedLength(target, this.mainNames));
  }

  /** The analysis of the position after the engine's second choice at `path`, which confirms a Great (confirmGreats). */
  secondAt(path: string[]): Analysis<G["move"]> | undefined {
    const second = secondChoice(this.analysisOf(path));
    return second ? this.analysisOf([...path, this.game.moveName(second.edge)]) : undefined;
  }

  /** Confirms the Greats: where the played edge was the engine's first choice in a search to the label budget, its
   *  second choice looks at least 10% of win chance worse, and the first choice keeps what the other player's last turn gave
   *  (keepsGain, from results that the stages have already). That second value rests on few visits (the search spends them
   *  on the first choice), while En Croissant's rule compares two equal searches. So the position after the second
   *  choice is searched to the label budget, as the position after the played edge was, and the review compares the two
   *  (KaTrain's "equalize" gives every candidate the top move's visits for the same reason). For the game's edges and
   *  the variation edges evaluated on request, not where the game ends after the edge. A turn of the game asks for one more
   *  search when its first choice is one of its edges: the position after its other candidate (otherCandidate), which
   *  is the second choice unless that is the turn's other edge. The page calls it as results come: a deeper search can
   *  change a position's second choice. A move that the player asked to evaluate searches at the priority of its
   *  evaluation, the position before the other player's last turn too where the gain needs it (greatNeeds): its label waits
   *  for them (awaitsGreat). */
  confirmGreats() {
    const { targets, earlier } = this.greatNeeds;
    for (const t of targets) this.searchOnce(t.path, t.depth, t.judged ? PRIORITY.judge : PRIORITY.label, "confirm");
    for (const path of earlier) this.searchOnce(path, this.labelVisits, PRIORITY.judge, "judge");
  }

  /** Whether the move into the position with path key `key` waits for the searches that its Great asks for (greatNeeds):
   *  the position before the other player's last turn, or the confirmation of the gap. The page shows "Evaluating…" for it.
   *  Only the moves that the player asked to evaluate wait, and only where the searches will come: with the engine on,
   *  also while its network loads (they start once it is loaded), and not in a review snapshot, which searches nothing.
   *  Where the first network does not load, the page shows its line in the place of the moves (engineLines.ts,
   *  sessionLines). Another network's choice drops the results that a Great rests on (dropAnalysis): each move then
   *  waits for its own searches, not for a Great's. */
  awaitsGreat(key: string): boolean {
    return !this.paused && !this.frozen && this.greatNeeds.awaiting.has(key);
  }

  /** Whether the move into the position with path key `key` waits for a search that failed (failed): of a position
   *  that judges it (before it and after it), or of a search that its Great waits for (awaitsGreat). A failed search
   *  of another position does not count: its moves say so alone. */
  judgeFailed(key: string): boolean {
    if (!this.failed.size) return false;
    const hasFailed = (k: string) => this.failed.has(k);
    return hasFailed(parentKey(key)) || hasFailed(key)
      || (this.awaitsGreat(key) && this.greatNeeds.awaiting.get(key)!.some(hasFailed));
  }

  /** The panel's engine error: the latest failure that still holds (failed). With none, the rules' refusal of the game or
   *  the engine's failure to read its kept lines (error), which always hold, or "". */
  get engineError(): string {
    return [...this.failed.values()].at(-1) ?? this.error;
  }

  /** The failure that leaves a gap in what the page writes from the lines on the screen (the annotated record, Hedge
   *  School's design 13): the engine failed to read the game, or a kept line that the tree still lacks (an EngineFailed),
   *  or the browser did not give the kept tree (another error), also where a change has read it since (readAgain) and the
   *  screen still lacks a line of it. Else null, also where a search failed (engineError), and where the tree lacks a line
   *  because the rules refused it or the player deleted it. A new load of the page reads the lines again. */
  get readFailure(): Error | null {
    const { branches } = this;
    const lacks = (k: string) => !(k in branches) && mainIndex(k.split(" "), this.mainNames) === null;
    const gap = this.rulesReady ? this.unread || this.unreadLines.some(lacks) : !!this.error && !this.refused;
    if (!gap) return null;
    return this.error ? new EngineFailed("error", new Error(this.error)) : new Error("the browser did not give the kept variations");
  }

  /** Notes that the engine task under `key` (failed) failed with the error `text`, the latest failure, or (`text` null)
   *  that its failure no longer holds: a new search runs, or a result came. With nothing to clear, nothing changes, so
   *  that a result does not run the page again. */
  private markFailed(key: string, text: string | null) {
    if (text === null && !this.failed.has(key)) return;
    const next = new Map(this.failed);
    next.delete(key); // a failure noted again goes last
    if (text !== null) next.set(key, text);
    this.failed = next;
  }
  /** Clears the failures whose keys `gone` picks (failed). */
  private clearFailed(gone: (key: string) => boolean) {
    if ([...this.failed.keys()].some(gone)) this.failed = new Map([...this.failed].filter(([k]) => !gone(k)));
  }
  /** Clears the failures of the position with path key `key` and of the positions after it, their threats' too: the
   *  tree holds them no more (deleteFrom), so no search of them runs again. */
  private dropFailuresFrom(key: string) {
    const from = (k: string) => k === key || k.startsWith(`${key} `) || k.startsWith(`${key}|`);
    this.clearFailed(k => from(k.replace(TASK_WORD, "")));
  }

  /** The searches that the Greats ask for (confirmGreats), derived once for each change of the analysis: the page reads
   *  it twice at each result. A game position's path is built only where its first choice is the only good one.
   *  - `targets`: at each place, the position whose search confirms or refutes the gap: after the engine's second
   *    choice, or after a turn's other candidate. `judged`: the player asked for it ("Evaluate quality": a variation move, a
   *    move of the board). The review's own step counts the others only (greatChecks).
   *  - `earlier`: for a move that the player asked for, the position before the other player's last turn, where it has no
   *    result of the label budget and the move can still be Great (the first choice is the only good edge). A
   *    review's game moves ask for none: its stages search that position.
   *  - `awaiting`: the path keys of the moves that the player asked for and that wait for such a search, for the
   *    confirmation after it, or for the search before them to reach the label budget (awaitsGreat). The labels show
   *    from LABEL_VISITS on, so a move that looks like an only move in that shallower result waits: it is not Best yet.
   *    Each move keeps the path keys of the positions whose searches it waits for (judgeFailed). */
  // Each target has its depth: as deep as the position after the played move or turn, which the confirmation's
  // position is compared with (equalDepth: the player may have searched that position deeper). A move that does not
  // keep what the other player's last turn gave (keepsGain) cannot be Great, so it asks for none.
  private greatNeeds = $derived.by(() => {
    const targets: { path: string[]; depth: number; judged: boolean }[] = [];
    const earlier: string[][] = [], awaiting = new Map<string, string[]>();
    const wait = (after: string[], on: string[]) => {
      const key = pathKey(after);
      awaiting.set(key, [...(awaiting.get(key) ?? []), pathKey(on)]);
    };
    const name = (e: G["move"] | null) => this.game.moveName(e);
    const shownFrom = Math.min(LABEL_VISITS, this.labelVisits); // the least visits that show a label
    // The search that a Great asks for from `path`, for the move or turn into `after`, whose first choice is the only
    // good one in `a`: once `a` has the label budget, the position after `candidate` where `gain` keeps what the
    // other player's last turn gave, else the position before that turn, where it has no result. Whether `gain` keeps it.
    const ask = (judged: boolean, a: Analysis<G["move"]>, gain: Analysis<G["move"]>, path: string[], mover: Player,
                 candidate: Candidate<G["move"]>, after: string[]) => {
      if (this.bookAt(path) || this.bookAt(after)) return false; // no Great from or into the book's values (model.ts)
      if (a.visits < this.labelVisits) {
        if (judged) wait(after, path); // the label budget's search still runs
        return false;
      }
      const at = this.earlierPath(path, mover), before = this.earlierAt(path, mover);
      if (keepsGain(gain, before, mover, this.labelVisits)) {
        const confirm = [...path, name(candidate.edge)], depth = equalDepth(this.labelVisits, this.analysisOf(after)?.visits);
        targets.push({ path: confirm, depth, judged });
        if (judged && (this.analysisOf(confirm)?.visits ?? 0) < depth) wait(after, confirm);
        return true;
      }
      if (judged && at && !deepEnough(before, this.labelVisits) && this.searchable(at)) {
        earlier.push(at);
        wait(after, at);
      }
      return false;
    };
    // `judged`: the player asked for the move (a variation's, the board's): the analysis checks it from the visits that
    // show a label. `gain`: the search whose first choice must keep the gain. An edge's own, or for a turn's middle, the
    // turn's start.
    const check = (judged: boolean, a: Analysis<G["move"]> | undefined, before: () => string[], edge: G["move"] | null,
                   mover: Player, over: boolean, gain = a) => {
      const first = a?.candidates[0];
      if (over || !a || a.visits < (judged ? shownFrom : this.labelVisits) || !first || edge == null
          || !sameMove(this.game, a, first.edge, edge) || !onlyMove(a, mover)) return;
      const path = before();
      ask(judged, a, gain!, path, mover, secondChoice(a)!, [...path, name(edge)]);
    };
    const checkTurn = (judged: boolean, a: Analysis<G["move"]> | undefined, start: () => string[], turn: (G["move"] | null)[],
                       mover: Player) => {
      const first = a?.candidates[0];
      if (!a || a.visits < (judged ? shownFrom : this.labelVisits) || !first
          || !turn.some(e => e != null && sameMove(this.game, a, e, first.edge))) return;
      const other = otherCandidate(this.game, a, turn);
      if (!other || moverWin(first.blueWin, mover) - moverWin(other.blueWin, mover) < ONLY_MOVE_GAP) return;
      const path = start();
      if (turn.length > 1 && this.bookAt([...path, name(turn[0])])) return; // nor through them (judgeTurn)
      // A turn of two needs the search from its middle too (judgeTurn). Its second edge asks for that search only where the
      // middle's first choice keeps the gain, and the turn reads the gain at its start.
      if (ask(judged, a, a, path, mover, other, [...path, ...turn.map(name)]) && turn.length > 1) {
        const middle = [...path, name(turn[0])];
        check(judged, this.analysisOf(middle), () => middle, turn[1], mover, false, a);
      }
    };
    // The game's moves: all of a review's (its stages search their positions), the board's moves that were evaluated. A
    // turn of the board needs each of its edges evaluated, as its label does (onlyJudged).
    const asked = (i: number) => !this.board || !!this.judgedMain[this.mainKeys[i + 1]];
    for (let i = 0; i + 1 < this.played.length; i++)
      if (asked(i)) check(this.board, this.mainAnalysis(i), () => this.mainNames.slice(0, i), this.played[i].edge, this.played[i].player, false);
    for (const [key, node] of Object.entries(this.branches)) {
      if (!node.judged) continue;
      const before = key.split(" ").slice(0, -1);
      check(true, this.analysisOf(before), () => before, node.move.edge, node.move.player, !!node.position.over);
    }
    for (let i = 0; i < this.played.length; i++) {
      const turn = turnFrom<G>(this.played, i);
      if (turn && i + turn.length < this.played.length && turn.every((_, k) => asked(i + k)))
        checkTurn(this.board, this.mainAnalysis(i), () => this.mainNames.slice(0, i), turn, this.played[i].player);
    }
    // A variation's turns judged on request: each judged variation move that ends a turn, with its turn's edge before it.
    for (const [key, node] of Object.entries(this.branches)) {
      if (!node.judged || node.position.over || node.position.player === node.move.player) continue;
      const path = key.split(" "), before = this.moveInto(path.slice(0, -1));
      const twice = !!before && before.player === node.move.player, start = path.slice(0, twice ? -2 : -1);
      checkTurn(true, this.analysisOf(start), () => start, twice ? [before!.edge, node.move.edge] : [node.move.edge], node.move.player);
    }
    return { targets, earlier, awaiting };
  });

  /** The Greats' confirmations as the review's last step: how many searches the analysis asks for so far, and how many
   *  of them have a result of their depth in the store (stored). */
  get greatChecks(): { total: number; done: number } {
    const after = new Map<string, number>(); // the depth for each position, by path key
    for (const t of this.greatNeeds.targets) {
      if (t.judged) continue; // the player's evaluations are not the review's steps
      const key = pathKey(t.path);
      after.set(key, Math.max(t.depth, after.get(key) ?? 0));
    }
    const done = [...after].filter(([key, depth]) => this.storedAt(key) >= depth).length;
    return { total: after.size, done };
  }

  /** The review from the browser's store alone, with no search (an export away from the review page, design 13): each
   *  position that the stages search and each of the variations, at the label budget or deeper, or the sweep's where that
   *  is all there is, then the positions that confirm the Greats. The board reads the same: each position of its main
   *  line and of its variations, though no stage searches them. Its labels stay on the moves evaluated (design 21): the
   *  other moves take their positions' results only, which mark the hard positions (design 14). Call after start(),
   *  and loadBoard() for the board. `search` and `model` name the engine whose results to read. A position counts as
   *  searched that far (swept, labelled, the Greats' step), as the stages count it when they find
   *  the result in the store: a review opened again is complete before the engine's network loads. */
  async fromStore(search: string, model: string) {
    const take = async (path: string[]) => {
      const moves = this.keyMovesOf(path);
      const a = (await cacheGetAtLeast<Analysis<G["move"]>>(search, model, moves, this.labelVisits))
        ?? (await cacheGetAtLeast<Analysis<G["move"]>>(search, model, moves, SWEEP_VISITS));
      if (a) this.keepStored(path, a);
    };
    const paths = [...Array.from({ length: this.passCount }, (_, i) => this.mainNames.slice(0, i)), ...Object.keys(this.branches).map(k => k.split(" "))];
    await warmCache(search, model, paths.map(p => this.keyMovesOf(p)), SWEEP_VISITS); // one read of the store for them all
    await Promise.all(paths.map(take));
    // After the rest: they follow the results.
    await Promise.all(this.greatNeeds.targets.map(t => take(t.path)));
  }

  /** Keeps a result that the store has (stored): a failed search of the position no longer holds its moves (failed). */
  private keepStored(path: string[], a: Analysis<G["move"]>) {
    this.markFailed(pathKey(path), null);
    this.keep(path, a);
    this.noteStored(pathKey(path), a.visits);
  }

  /** Notes that the store has a result of `visits` for the position whose path key is `key`, when that is more than it
   *  had. */
  private noteStored(key: string, visits: number) {
    if (visits > this.storedAt(key)) this.stored = { ...this.stored, [key]: visits };
  }

  /** The visits of the deepest result that the store has for the position whose path key is `key` (stored). */
  private storedAt(key: string) { return this.stored[key] ?? 0; }

  /** Whether a search of the position at `path` to `visits` has nothing to add: the store has a result that deep, and
   *  the analysis holds it. A node that the player deleted and played again holds none: its search reads the store. */
  private searched(path: string[], visits: number) {
    return this.storedAt(pathKey(path)) >= visits && (this.analysisOf(path)?.visits ?? 0) >= visits;
  }

  /** Searches the position at `path` to `visits` for a Great (confirmGreats), once: not while the same search waits or
   *  runs, and not where it has nothing to add (searched). The key names the label budget, the priority and the era too:
   *  - Another budget drops the waiting searches (setReview), and the page asks for the Greats again in the same flush
   *    of its effects, before the drops have settled. So a search that keeps its depth is asked for again at once.
   *  - A search that the player's evaluation asks for does not wait behind the same search at the review's priority. The
   *    later of the two to start searches nothing once the first has stored its result.
   *  - A search that still runs as another network is chosen gives no result (dropAnalysis). Where that network does not
   *    load, the pool stays (keepPool), and the search does not hold back the same one of the new era.
   *  The engine off drops the waiting searches with no result (setPaused), and the page asks for the Greats as the engine
   *  comes on. A search that has not ended by then is skipped, so it asks for the Greats again at its end.
   *  It gives way to a more urgent search only while a moment of learning from mistakes is open (openMoment). A search
   *  that stops starts again from no visits: in a normal review, a player who steps through the game would stop it at
   *  each step, and it would never end. */
  private searchOnce(path: string[], visits: number, priority: number, tag: string) {
    const key = `${pathKey(path)}|${visits}|${this.labelVisits}|${priority}|${this.era}`;
    if (!this.engineReady || this.paused || this.greatSearches.has(key) || this.searched(path, visits)) return;
    this.greatSearches.add(key);
    const pauses = this.pauses;
    this.search(path, visits, priority, tag, { early: LABEL_VISITS, givesWay: true }).catch(keptBySearch).finally(() => {
      this.greatSearches.delete(key);
      if (pauses !== this.pauses) this.confirmGreats(); // the engine went off: nothing starts while it stays off
    });
  }

  /** Adds a line from the start to the tree: the positions it adds come from the rules. They are searched only when the
   *  player looks at them, so that a line played to show something costs no search. Keeps the game's variations in the
   *  browser, unless `keep` is false. Answers whether the tree holds the line: false where the player deleted a position
   *  of it meanwhile, and the page then stays where it is. Throws the engine's refusal of a move as it is (an
   *  EngineError), and a failure of the engine as an EngineFailed (startCheck.ts, answered). */
  addLine(line: string[], keep = true): Promise<boolean> {
    return this.changing(async () => {
      const claimed = this.claim(line); // a try's positions on the line are the player's from now on
      const added = await this.addPath(line);
      if (keep && (added || claimed)) await this.keepBranches({ add: this.lineNodes(line) });
      return this.known(line);
    });
  }

  /** Runs a change of the tree, or its write, which takeFrom waits for. */
  private changing<T>(change: () => Promise<T>): Promise<T> {
    const work = change(), done = () => { this.changes.delete(work); };
    this.changes.add(work);
    work.then(done, done);
    return work;
  }

  /** Takes the changes that the player made to the variations of `old`, the analysis of the same game that the page shows
   *  until this one takes its place: Review again on a review snapshot (Hedge School's design 20). This analysis read the
   *  kept variations at its start, and the old board takes changes until the page shows this one. So call it last, with
   *  nothing to wait for between its end and the change of the page's analysis. It waits for the changes under way, whose
   *  lines wait for the old rules and whose writes this analysis's next write would else cross. Then the variations are
   *  the old board's: those that the player added, without the ones deleted, in the order that the browser keeps and with
   *  their marks. Their results do not come: they are an earlier engine's. A try with no verdict is no variation
   *  (tryNodes), and stays behind. The store has each change already, so nothing is written, but where the browser failed
   *  to give the old board the kept variations (unread): it then wrote no change, and this analysis writes them. */
  async takeFrom(old: GameAnalysis<G>) {
    while (old.changes.size) await Promise.allSettled(old.changes);
    if (!this.rulesReady) return; // the page shows why, and the store has the variations
    this.openedUnread = old.openedUnread; // the line and its room stay as the page has them
    this.notKept = old.notKept;
    this.changesUnkept = old.changesUnkept;
    this.promoted = old.promoted; // empty where the old board is unread: its moves go after the kept ones, below
    if (this.unread && !old.unread) { // the browser gave the kept tree to the old board alone: this one takes it from there
      this.unread = false;
      this.heldTree = old.heldTree && { ...old.heldTree };
      this.unreadLines = old.unreadLines;
      this.error = old.error; // the engine's, where it failed at some of the lines
      this.unkept.push(...old.unkept); // the lines that the rules refused there
    }
    // The variations as the browser keeps them. The moves of an old board that never read the kept ones come after those
    const theirs = old.nodesToKeep(old.branches);
    const nodes = !old.unread ? theirs : branchNodes(mergeBranches({ version: 2, nodes: this.nodesToKeep(this.branches) },
                                                                   { version: 2, nodes: theirs }));
    const kept = new Map(nodes.map(n => [n[0], n]));
    const gone = (key: string) => !kept.has(key) && old.deletedSince(key, 0);
    const branches: Record<string, BranchNode<G>> = {}, added: string[] = [];
    for (const [key, node] of Object.entries(this.branches)) if (!gone(key)) branches[key] = node;
    for (const [key, { analysis: _, ...node }] of Object.entries(old.branches)) {
      const own = branches[key], [, order, mark] = kept.get(key)!;
      if (!own) added.push(key);
      // Another tab's mark stays too. A move played again after its deletion does not get its earlier mark back
      const judged = node.judged || !!mark || (own?.judged && !old.deletedSince(key, 0));
      branches[key] = { ...(own ?? node), order, judged };
    }
    this.branches = branches;
    this.nextOrder = Math.max(this.nextOrder, ...nodes.map(n => n[1] + 1));
    if (this.heldTree) { // the engine failed at a kept line here: the tree held is the store's, which has the changes
      this.heldTree.nodes = this.heldTree.nodes.filter(n => !gone(n[0])).map(n => kept.get(n[0]) ?? n);
      this.unreadLines = this.unreadLines.filter(k => !gone(k));
    }
    for (const key of added) void this.askBook(key);
    if (!old.unread) return;
    // The old board's own moves. A deletion there took none of the kept ones, which the player did not see
    const own = asKept(old.branches).sort((a, b) => a[1] - b[1]);
    if (own.length) void this.keepBranches({ add: own, judged: own.filter(n => n[2]).map(n => n[0]) }); // no wait: the page shows this one first
    // The player deleted each of them again. A change that the tab's memory holds since an earlier opening is still there
    else { this.notKept = whyById.get(this.id) ?? null; this.changesUnkept = false; }
  }

  /** Adds the positions of a line from the start that the tree lacks, from the rules (addLine), and answers whether it
   *  added any. It adds none where the player deleted a position of it while the rules answered: the deletion stands.
   *  `wanted`, for a try (playTry): whether the try still stands then. The positions are then the try's own (tryNodes). */
  private async addPath(line: string[], wanted?: () => boolean): Promise<boolean> {
    const path = [...line]; // a plain array, to keep in the browser
    const start = this.knownPrefix(path), k = start.length;
    if (k === path.length) return false;
    const key = pathKey(path), since = this.deletions.length;
    const { reply: { positions } } = await answered(
      () => this.pool.rules.describeGame<G["fields"]>(this.query(start, path.slice(k)), k), refusal => { throw refusal; });
    // A deletion on the line stands also where its node is there again by now: the player's same move again, or a try's
    // position (tryNodes), which leaves with the try
    if (this.deletedSince(key, since) || (wanted && !(wanted() && this.known(start)))) return false;
    const next = { ...(wanted ? this.tryNodes : this.branches) };
    for (let j = 1; j < positions.length; j++) {
      const key = pathKey(path.slice(0, k + j));
      if (key in next || key in this.branches) continue; // added meanwhile
      const kept = this.heldTree?.nodes.find(n => n[0] === key); // a kept node takes its order and its mark
      next[key] = { position: this.positionOf(positions[j]), order: kept?.[1] ?? this.nextOrder++,
                    move: this.game.played(path[k + j - 1], positions[j - 1], positions[j]), ...(kept?.[2] ? { judged: true } : {}) };
    }
    if (wanted) this.tryNodes = next; else this.branches = next;
    for (const key of prefixKeys(path).slice(k + 1)) void this.askBook(key); // the book's values there
    return true;
  }

  /** Evaluates the quality of a variation move's turn on request: every variation move of the turn (turnKeys) is judged, and
   *  the positions before and after each are searched to the label budget, so that the turn and each of its edges can
   *  be judged as the game's are (design 10). A position that has the book's values is not searched (bookAt): the labels
   *  read the book's values there, as on the game's line. A variation's moves are not judged unless asked: a line played
   *  only to show something should cost no search. */
  async judge(path: string[]) {
    const keys = this.turnKeys(path);
    if (!keys.length) return;
    const next = { ...this.branches }, main = { ...this.judgedMain };
    for (const k of keys) if (k in next) next[k] = { ...next[k], judged: true }; else main[k] = true; // the board's main line
    this.branches = next;
    this.judgedMain = main;
    for (const k of keys) void this.judgeSearches(k.split(" "));
    await this.keepBranches({ judged: keys });
  }

  /** The variation moves of the turn of the move at `path`: the move, its turn's edge before it, and, when it begins a turn
   *  of two, every next move of the same player (each makes a turn with it). The game's moves are judged already. On
   *  the board, the main line's moves are judged on request too. */
  turnKeys(path: string[]): string[] {
    const nodes = this.board ? this.treeNodes() : this.branches;
    const key = pathKey(path), node = nodes[key];
    if (!node) return [];
    const parent = path.slice(0, -1), before = this.moveInto(parent), keys = [key];
    if (before && before.player === node.move.player) {
      if (pathKey(parent) in nodes) keys.push(pathKey(parent));
    } else {
      for (const [k, n] of Object.entries(nodes)) if (parentKey(k) === key && n.move.player === node.move.player) keys.push(k);
    }
    return keys;
  }

  /** The move that leads to `path`: the game's or a variation's (none at the start). */
  private moveInto(path: string[]): G["played"] | undefined {
    if (!path.length) return undefined;
    const i = mainIndex(path, this.mainNames);
    return i !== null ? this.played[i - 1] : this.nodeAt(pathKey(path))?.move;
  }

  /** The positions that judge the move into `path`: before it and after it. */
  private judging(path: string[]) {
    return [path.slice(0, -1), path];
  }

  private async judgeSearches(path: string[]) {
    if (!this.engineReady) return; // the sweep starts them
    // A position that has the book's values needs no search: the game's, or a variation's once the book has answered for
    // it. A book that comes later drops the searches that still wait for an engine.
    const positions = this.judging(path);
    await Promise.all(positions.map(p => this.askBook(pathKey(p)))); // a game's position: none to wait for
    for (const p of positions)
      if (this.searchable(p) && !this.bookAt(p))
        this.search(p, this.labelVisits, PRIORITY.judge, "judge", { early: LABEL_VISITS, wanted: () => !this.bookAt(p) })
          .catch(keptBySearch);
  }

  /** Deletes a variation node and every position after it (Lichess's "Delete from here"). A try through it ends with no
   *  verdict (dropTry), and hears that the player left it. */
  async deleteFrom(path: string[]) {
    const key = pathKey(path), t = this.trying;
    if (t && isWithin(pathKey(t.path), key)) {
      this.dropTry();
      t.tell({ type: "leave" });
    }
    if (this.board) { // the main line too: it ends before the move, or goes on along the next line from there
      const all = this.treeNodes();
      if (!(key in all)) return;
      const deleted = this.nodesFrom(key, all);
      this.noteDeletion(key);
      const kept = Object.fromEntries(Object.entries(all).filter(([k]) => !isWithin(k, key)));
      this.reindex(kept, mainIndex(path, this.mainNames) !== null ? path.slice(0, -1) : this.mainNames);
      this.dropFailuresFrom(key);
      await this.keepBranches({ deleted });
      return;
    }
    if (!(key in this.branches)) return;
    const deleted = this.nodesFrom(key, this.branches);
    this.noteDeletion(key);
    this.branches = Object.fromEntries(Object.entries(this.branches).filter(([k]) => !isWithin(k, key)));
    this.dropFailuresFrom(key);
    await this.keepBranches({ deleted });
  }

  /** The nodes that a deletion of `key` takes away (TreeChange): those of `tree`, the tree on the screen, and those of
   *  the kept tree that still loads. */
  private nodesFrom(key: string, tree: Record<string, BranchNode<G>>): string[] {
    return [...Object.keys(tree), ...(this.heldTree?.nodes ?? []).map(n => n[0])].filter(k => isWithin(k, key));
  }

  /** The nodes of the tree on the line `path`, as the browser keeps them (TreeChange). */
  private lineNodes(path: string[]): KeptNode[] {
    const nodes = this.board ? this.treeNodes() : this.branches;
    return prefixKeys(path).filter(k => k in nodes).map(k => keptNode(k, nodes[k].order, nodes[k].judged));
  }

  /** Notes a deletion for the lines that wait for the rules (deletedSince), and takes the node and what follows it out of
   *  the kept tree that still loads. After a failure of the engine, the deletion of a kept node is the screen's alone
   *  (heldTree). */
  private noteDeletion(key: string) {
    this.deletions.push(key);
    const held = this.heldTree;
    if (!held || held.failed) return;
    held.nodes = held.nodes.filter(n => !isWithin(n[0], key));
    held.main = held.main.slice(0, prefixKeys(held.main).slice(1).filter(k => !isWithin(k, key)).length);
  }
  /** Whether the player deleted the position with path key `key`, or one before it, after the first `since` deletions. */
  private deletedSince(key: string, since: number) { return this.deletions.slice(since).some(from => isWithin(key, from)); }

  /** Promotes a variation one step (Lichess's "Promote variation", ui/lib/src/tree promoteAt): the nearest variation node on
   *  the path that is not the first of its parent's variations becomes the first. The game's own move stays before them. */
  async promote(path: string[]) {
    for (let k = path.length; k > 0; k--) {
      const node = this.branches[pathKey(path.slice(0, k))];
      if (!node) return; // on the game's line: nothing above to promote
      // On the board, a variation from the main line becomes the main line (Lichess's promotion to the main line).
      if (this.board && mainIndex(path.slice(0, k - 1), this.mainNames) !== null) { await this.setMain(path); return; }
      const parent = pathKey(path.slice(0, k - 1));
      const siblings = Object.entries(this.branches).filter(([s]) => parentKey(s) === parent);
      const first = Math.min(...siblings.map(([, n]) => n.order));
      if (node.order > first) {
        const key = pathKey(path.slice(0, k));
        this.branches = { ...this.branches, [key]: { ...node, order: first - 1 } };
        await this.keepBranches({ first: key });
        return;
      }
    }
  }

  /** The rules of a position anywhere in the tree, for the player's own moves (Enclosure's: the legal edges and the
   *  mover's nodes). */
  async rulesAt(path: string[]): Promise<G["rules"]> {
    const { reply } = await this.pool.rules.describe<G["described"]>(this.query(path));
    return this.game.rules(reply);
  }

  /** Keeps the player's change of the tree in the browser. The write carries the change, and one transaction makes it to
   *  the tree that the store has then (kept.ts, treeAfter and boardAfter), so that a change of another tab stays, and a
   *  line that another tab deleted does not come back. This tab shows the other's changes at its next load. Nothing is
   *  kept for a game deleted meanwhile (in the Review tab, in another tab), which the same transaction reads: its
   *  variations would come back with a later import of the game. Only this analysis still has the change then, and its
   *  next write takes it along where the game is there again (write). Nothing is written while the browser fails to read
   *  the kept tree: the change stays on the screen, and the next one takes it along (unkept). Where the change is the
   *  player's `own`, the page then says so (changesUnkept). It also says so where the store does not keep the write,
   *  and where the game was deleted (whyNotKept). */
  private keepBranches(change: TreeChange, own = true): Promise<void> {
    this.unkept.push(change);
    return this.changing(async () => {
      let written: TreeChange[] = [];
      if (this.unread && !(await this.once(() => this.readAgain()))) {
        if (!own) return;
        const gone = await this.gameGone();
        if (gone) this.notKept = new NotKeptChange("deleted", lackingChanges(this.notKept));
        this.changesUnkept = !gone;
        return;
      }
      // Of the changes that waited for one read, the first call writes them all
      if (this.unkept.length) {
        written = this.changesToKeep(this.unkept.splice(0));
        for (const { first, deleted = [] } of written) { // a move played again after its deletion is not promoted
          this.promoted = this.promoted.filter(k => k !== first && !deleted.includes(k));
          if (first) this.promoted.push(first);
        }
        // A game's writes go one after the other: each makes the changes that the note of the one before it has (write)
        const write = () => this.write(written);
        this.writing = this.board ? write() : this.writing.then(write, write);
      }
      const refused = await this.writing;
      // A kept write takes every change that the tab's memory held (db.ts, dbUpdate). The page's own can carry the player's
      if (refused !== "board" && (!refused || own || this.changesUnkept || this.whyNotKept)) this.noteWhy(refused, written);
    });
  }

  /** Notes why the browser did not keep `changes` of the player's (whyNotKept), or null: it lacks none. The note of a
   *  game's variations has the changes that the store lacked before too. */
  private noteWhy(why: WhyNotKept | null, changes: TreeChange[] = []) {
    const change = why && new NotKeptChange(why, this.board ? [] : [...lackingChanges(this.notKept), ...changes]);
    this.notKept = change;
    this.changesUnkept = false;
    if (change && why !== "deleted") whyById.set(this.id, change); else whyById.delete(this.id);
  }

  /** Whether the reviewed game was deleted meanwhile, in another tab. A read that fails does not tell. */
  private async gameGone(): Promise<boolean> {
    if (this.board) return false;
    const { value, unread } = await dbRead(STORES.games, this.id);
    return !unread && value === undefined;
  }

  /** Runs `job`, a read or a question that the changes which come meanwhile wait for too (reading). */
  private once(job: () => Promise<boolean>): Promise<boolean> {
    return (this.reading ??= job().finally(() => (this.reading = null)));
  }

  /** Board: its start and its komi, which another board must have to join it (kept.ts, boardsJoin), and its network. */
  private get setting(): BoardSetting {
    return { start: this.startPosition ?? undefined, komi: this.komi, network: this.boardNetwork };
  }

  /** Makes `changes` to the tree in the store. A board that another tab replaced meanwhile by one of another start or
   *  komi has no place for them: the player says which one stays (replaceKept). Where it is the board that this page read
   *  as it opened (isReadBoard), the page put this one in its place: it cannot open (kept.ts, keptBoardNotice), or it
   *  has no moves (readAgain). It then gives way with no question. Answers null when the browser kept the changes, else
   *  why not (writing): a store that refuses them leaves them to the tab's memory (db.ts), which the next write takes
   *  along. That memory goes with a deleted game. So where a game is there again, its write also makes the changes
   *  that went (NotKeptChange, `changes`). While the board that replaces the kept one is written, a change waits:
   *  that board lacks it, and where the store refuses that board, the change would find the other tab's board there
   *  still. */
  private async write(changes: TreeChange[]): Promise<WhyNotKept | "board" | null> {
    if (this.replacing) await this.replacing;
    const id = this.id, standing = standingChanges(changes);
    if (!this.board) {
      const game = [...this.mainNames];
      let there = false; // dbUpdate changes nothing where the game is gone
      // These changes after the lacking ones, where the memory has those no more. dbUpdate can run the change again,
      // which then makes the same ones
      let withLacking: typeof standing | null = null;
      const failure = await dbUpdate<KeptBranches>(STORES.branches, id, kept => {
        there = true;
        if (!kept || this.notKept?.why === "deleted")
          withLacking ??= standingChanges([...lackingChanges(this.notKept), ...changes]);
        return treeAfter(kept, (withLacking ?? standing)(kept), game);
      }, STORES.games);
      return failure || there ? whyOf(failure) : "deleted";
    }
    const own = this.setting;
    let other = false;
    const refused = await dbUpdate<KeptBoard>(STORES.branches, id, kept => {
      const joins = !kept || boardsJoin(kept, own);
      other = !joins && !isReadBoard(id, kept);
      return other ? undefined : boardAfter(joins ? kept : undefined, standing(kept), own);
    });
    void keepStorage(); // the board's analysis is the player's too
    if (!other) return whyOf(refused);
    if (await this.once(() => this.replaceKept())) return this.replacing; // not `writing`: a later change can be there
    this.unkept.push(...changes);
    return "board";
  }

  /** The changes of `changes` that the store gets. Where the screen lacks a part of the kept tree (heldTree), a deletion,
   *  a promotion or a mark of a kept node is the screen's alone, and the main line stays the kept one. */
  private changesToKeep(changes: TreeChange[]): TreeChange[] {
    const held = this.heldTree;
    if (!held) return changes;
    const kept = new Set(held.failed ? held.nodes.map(n => n[0]) : []), own = (key: string) => !kept.has(key);
    return changes.map(({ main: _, first, deleted, judged, ...change }) =>
      ({ ...change, deleted: deleted?.filter(own), judged: judged?.filter(own), ...(first && own(first) ? { first } : {}) }));
  }

  /** Reads the kept tree that the browser failed to read. From then on that tree is held with the player's changes, as
   *  after a failure of the engine (heldTree): the player never saw the kept lines, so a deletion takes none of them.
   *  Answers whether the changes can be written. A kept board of another start or komi has no place for the moves of the
   *  board on the screen, and neither has one whose read fails again: the player says which one stays (replaceKept). With
   *  no such question (a game's variations, Openings), nothing is written after a read that fails, and the next change
   *  tries again. */
  private async readAgain(): Promise<boolean> {
    const { kept, unread } = await readKept<KeptBranches | KeptBoard>(this.id), nodes = branchNodes(kept);
    const board = this.board ? kept as KeptBoard | null : null;
    if (unread || (board && nodes.length && !boardsJoin(board, this.setting))) return this.replaceKept();
    if (nodes.length) this.heldTree = { nodes, main: board?.main ?? [], failed: true };
    this.unreadLines = nodes.map(n => n[0]); // the screen still lacks them
    this.boardNetwork ??= board?.network;
    this.unread = false;
    return true;
  }

  /** Asks the player whether the board on the screen replaces the kept one, which it cannot join (AnalysisOptions,
   *  `replace`), and then writes it whole, with every change up to then. Answers whether the player replaces it. `writing`
   *  then tells the changes that waited for a read whether the browser kept the board, and `replacing` those of a write. */
  private async replaceKept(): Promise<boolean> {
    if (!this.replace) return false;
    if (!(await this.replace.ask())) {
      this.replace.reopen();
      return false;
    }
    this.unread = false;
    this.unkept = [];
    this.writing = this.replacing = this.writeWhole();
    await this.replacing;
    return true;
  }

  /** Writes the board whole in place of the kept one. Answers why the browser did not keep it, or null. */
  private async writeWhole(): Promise<WhyNotKept | null> {
    return whyOf(await dbKeep(STORES.branches, this.id, this.keptBoard()));
  }

  /** Keeps the board that a link, a file or New brought in place of the kept one (writeWhole). Answers whether the
   *  browser kept it. A change that the browser did not keep before was of the board that it replaces, so its reason goes
   *  (whyNotKept). Where the browser does not keep this board, the page says why at once, but not where a link still has
   *  the board (`linked`): the player changed nothing of it yet. */
  async keepWhole(linked: boolean): Promise<boolean> {
    const why = await this.writeWhole();
    this.noteWhy(linked ? null : why);
    return !why;
  }

  /** The nodes of `tree` for what takes this tab's tree whole: a link, a file, a board that replaces the kept one, and the
   *  next analysis (takeFrom). A change's write carries the change alone (keepBranches). While the kept tree loads
   *  (heldTree), its nodes that are still to come too. Where the engine or the browser failed to read it (`failed`), that
   *  tree as it was then, then the nodes of `tree` that it lacks, as an import adds variations to the kept ones
   *  (mergeBranches), and then the promotions that the writes carried, in their order. */
  private nodesToKeep(tree: Record<string, BranchNode<G>>): KeptNode[] {
    const nodes = asKept(tree), held = this.heldTree;
    if (!held) return nodes;
    if (!held.failed) return [...nodes, ...held.nodes.filter(([k]) => !(k in tree))];
    const all = mergeBranches({ version: 2, nodes: held.nodes }, { version: 2, nodes }) ?? undefined;
    return branchNodes(treeAfter(all, this.promoted.map(first => ({ first })), this.board ? [] : this.mainNames) ?? null);
  }

  /** Adds kept nodes to the tree: the game's from an earlier visit, or the board's, whose main line is `main`. A node
   *  that the rules refuse is dropped, and so is one whose name the site's own code cannot read. A failure of the
   *  engine refuses nothing (addLine, EngineFailed): the lines that it can read still load, the panel shows the failure
   *  (error), the page reports the first one (openFailure), the kept tree stays as it was (heldTree), and the nodes that
   *  it did not read are noted (unreadLines). The load itself writes nothing: a refused node drops from the store at the
   *  next change. No page shows the tree before its load ends, so no player changes it meanwhile: on Review again they
   *  change the old board's, whose changes come then (takeFrom). A change in that time would lose no variation all the
   *  same: its write carries the change alone, and a node deleted then stays deleted, with the lines through it. Answers
   *  the nodes that the rules refused, by path key: the first on each line, each once. */
  private async addNodes(kept: KeptNode[], main: string[] = []): Promise<string[]> {
    const nodes = wholeLines(kept, this.mainNames), keys = nodes.map(n => n[0]);
    const parents = new Set(keys.map(parentKey)), since = this.deletions.length;
    const held = { nodes, main, failed: false };
    this.heldTree = held;
    const refused: string[] = []; // the first node that the rules refused on each such line, once where lines share it
    this.nextOrder = Math.max(-1, ...nodes.map(n => n[1])) + 1; // a move of the player's comes after them
    // Each leaf's line adds the nodes before it too, with one call of the rules. Where the rules refuse a move of a line,
    // the nodes before it are added one at a time, and the rest of the line is dropped.
    /** Whether the rules refuse nothing of the line `key`, which is then in the tree, or deleted. */
    const taken = async (key: string) => {
      if (this.deletedSince(key, since)) return true;
      try {
        await this.addLine(key.split(" "), false);
        return true;
      } catch (e) {
        if (e instanceof EngineFailed) throw e;
        return false;
      }
    };
    for (const leaf of keys.filter(k => !parents.has(k))) {
      try {
        if (await taken(leaf)) continue;
        for (const k of [...keys.filter(o => leaf.startsWith(`${o} `)).sort((a, b) => a.length - b.length), leaf])
          if (k === leaf || !(await taken(k))) { if (!refused.includes(k)) refused.push(k); break; }
      } catch (e) {
        this.error = errorText(e);
        if (e instanceof EngineFailed && !(e.cause instanceof Stopped)) this.openFailure ??= e;
        if (held.failed) continue;
        const now = this.treeNodes(); // with the changes that the player made before the failure
        held.nodes = held.nodes.map(n => (now[n[0]] ? keptNode(n[0], now[n[0]].order, now[n[0]].judged) : n));
        held.failed = true;
      }
    }
    if (!held.failed) {
      this.heldTree = null;
      if (refused.length) this.unkept.push({ refused });
      return refused;
    }
    this.unreadLines = keys.filter(k => !this.known(k.split(" ")) && !this.deletedSince(k, since) && !refused.some(r => isWithin(k, r)));
    return refused;
  }

  /** Board: the tree kept in the browser, or brought by a link or a record (design 21): its nodes, then its main line.
   *  Call after start(). A node that the rules refuse is dropped, with the rest of its line, and the main line stops
   *  before it. So does the main line on screen where the engine fails (addNodes): the kept one stays (keptBoard).
   *  Answers what the rules refused, by path key: the first dropped node of each line, each once (leftOutNotice). A page
   *  checks a link's or a file's main line before it loads the board (broughtCheck.ts), so those are of its variations,
   *  but where the engine failed in that check. */
  async loadBoard(kept: KeptBoard): Promise<string[]> {
    this.boardNetwork = kept.network;
    const refused = await this.addNodes(kept.nodes, kept.main);
    const nodes = this.treeNodes();
    this.reindex(nodes, cutLine(kept.main, key => key in nodes));
    return refused;
  }

  /** Board: this tab's board whole, in the browser's form (nodesToKeep): every node, the main line's too, the main line,
   *  and the board's own network. Where the engine or the browser failed to read the kept tree (heldTree), its main line
   *  stays the board's. */
  keptBoard(): KeptBoard {
    return boardOf(this.nodesToKeep(this.treeNodes()), this.heldTree?.main ?? this.mainNames, this.setting);
  }

  /** Board: its own network, `id`, chosen in the engine settings (KeptBoard's `network`), kept with its tree, or none
   *  (null), as a network chosen that did not load leaves it (settings.ts, boardChoice). */
  async setBoardNetwork(id: string | null) {
    const network = id ?? undefined;
    if (!this.board || network === this.boardNetwork) return;
    this.boardNetwork = network;
    await this.keepBranches({ network: id });
  }

  /** Board: the engine is ready once the pool has a network (the board's sweep). No stage runs: the engine searches the
   *  position on screen (focus) and the moves evaluated, whose searches start again here (after another network, or the
   *  engine on). */
  private ready() {
    this.engineReady = true;
    for (const k of this.judgedKeys()) void this.judgeSearches(k.split(" "));
    this.askAgain(); // the maps asked for before
  }

  /** Board: the moves evaluated, by their path keys: the main line's and the variations'. */
  private judgedKeys(): string[] {
    return [...Object.keys(this.judgedMain), ...Object.entries(this.branches).filter(([, n]) => n.judged).map(([k]) => k)];
  }

  /** Board: plays a line from the start. A line that goes on from the main line's end makes it longer, as on Lichess's
   *  board, but where the page sets the main line (AnalysisOptions `fixedMain`). Another new line is a variation. Answers
   *  as addLine does. A line that the tree has is no change. `own`: the player played it, and not the page (the lines of
   *  Hedge School's opening book). */
  async playLine(path: string[], own = true): Promise<boolean> {
    if (this.known(path)) return true;
    const n = this.mainNames.length;
    const longer = !this.fixedMain && path.length > n && mainIndex(path.slice(0, n), this.mainNames) === n;
    if (!(await this.addLine(path, false))) return false;
    if (longer) this.reindex(this.treeNodes(), this.mainNames); // the main end's only child: its new line
    await this.keepBranches({ add: this.lineNodes(path), ...(longer ? { main: [...this.mainNames] } : {}) }, own);
    return this.known(path);
  }

  /** Board: Lichess's "Make main line": the line through `path` becomes the main line, and the main line from where they
   *  part becomes a variation, the first there. `own`: as playLine's. */
  async setMain(path: string[], own = true) {
    this.reindex(this.treeNodes(), path);
    await this.keepBranches({ main: [...this.mainNames] }, own);
  }

  /** Board: every node of the tree by path key, the main line's moves as nodes too, each before its siblings. */
  private treeNodes(): Record<string, BranchNode<G>> {
    const nodes: Record<string, BranchNode<G>> = { ...this.branches };
    const least = leastOrders(Object.entries(this.branches).map(([k, n]) => [k, n.order]));
    for (let i = 1; i < this.positions.length; i++) {
      const key = this.mainKeys[i], first = least.get(parentKey(key)) ?? 0;
      nodes[key] = { position: this.positions[i], move: this.played[i - 1], order: first - 1,
                     ...(this.analysis[i] ? { analysis: this.analysis[i] } : {}), ...(this.judgedMain[key] ? { judged: true } : {}) };
    }
    return nodes;
  }

  /** Board: makes `main`, a line of `nodes`, the main line, carried on along each position's first node to its end
   *  (mainLine, but where the page sets the main line, AnalysisOptions `fixedMain`), and the other nodes the
   *  variations. Every position is a node already: nothing is asked of the rules or searched. */
  private reindex(nodes: Record<string, BranchNode<G>>, main: string[]) {
    const line = this.fixedMain ? [...main] : mainLine(Object.entries(nodes).map(([k, n]) => [k, n.order] as const), main);
    const rest = { ...nodes }, positions = [this.positions[0]], played: G["played"][] = [], analysis = [this.analysis[0]];
    const judged: Record<string, true> = {}, keys = prefixKeys(line).slice(1);
    for (const key of keys) {
      const node = rest[key];
      positions.push(node.position);
      played.push(node.move);
      analysis.push(node.analysis);
      if (node.judged) judged[key] = true;
      delete rest[key];
    }
    this.moves = line;
    this.mainNames = [...line];
    this.mainKeys = ["", ...keys];
    this.positions = positions;
    this.played = played;
    this.analysis = analysis;
    this.judgedMain = judged;
    this.branches = rest;
  }

  private known(path: string[]) {
    return mainIndex(path, this.mainNames) !== null || !!this.nodeAt(pathKey(path));
  }

  /** The moves the engine gets for a path: the record's own on the game's line. Always a plain array: a path from the
   *  page can be a state proxy, which a worker message and the browser's store cannot copy. */
  private engineMoves(path: string[]): string[] {
    const i = mainIndex(path, this.mainNames);
    return i !== null ? this.moves.slice(0, i) : [...path];
  }
  /** The board's set-up start in the engine's form (Game, enginePosition), made at the first query that needs it. */
  private engineStart?: string;
  /** A query's position: the moves for a path, then `more`, from the board's set-up start when it has one, in the
   *  engine's form. */
  private query(path: string[], more: string[] = []) {
    const s = this.startPosition;
    const start = s && (this.engineStart ??= this.game.enginePosition?.(s) ?? s);
    return positionQuery(start, [...this.engineMoves(path), ...more]);
  }
  /** A search's position: the query's, at the game's komi. The rules' queries take none: the positions' scores count
   *  the komi here (positionOf). */
  private searchPosition(path: string[]) {
    return { ...this.query(path), ...(this.komi ? { komi: this.komi } : {}) };
  }
  /** A position from the engine's fields, its scores with the game's komi as a starting score (game.ts, withKomi). */
  private positionOf(fields: G["fields"]): G["position"] {
    return withKomi(this.game.position(fields), this.komi);
  }
  /** A search's query of the position at `path` (query.ts). A candidate's map comes from a short search when it is
   *  pointed at (askOwnership). */
  private searchQuery(path: string[], visits: number, slice: number | null) {
    return searchQuery(this.searchPosition(path), visits, slice);
  }
  /** The moves part of a path's stored results' key, which names the set-up start and the komi too (cache.ts,
   *  keyMoves). */
  private keyMovesOf(path: string[]): string[] {
    return keyMoves(this.startPosition, this.engineMoves(path), this.komi);
  }

  /** A position the engine can search: on the game's line before its end, or a variation node where the game goes on. */
  private searchable(path: string[]) {
    const i = mainIndex(path, this.mainNames);
    if (i !== null) return i < this.moves.length || !this.positions[i]?.over;
    const node = this.nodeAt(pathKey(path));
    return !!node && !node.position.over;
  }

  /** The sweep, then the label stage, for the positions that lack them: a position whose result in the store is that
   *  deep is skipped. Call after start() and once the pool has a network, and again to take the work up after a change
   *  (the engine on again, another label budget, another network). The variation moves evaluated on request are searched
   *  too. On the board, it makes the engine ready (ready), and no stage runs. After dropAnalysis, it does nothing until
   *  usePool gives the next pool, or keepPool keeps this one. The batch with the label stage's last result comes
   *  without its timer: the review's last step, or Review done, waits for it. */
  async sweep() {
    if (this.stalePool) return;
    if (this.board) { this.ready(); return; }
    this.engineReady = true;
    this.askAgain(); // the maps and the map stage asked for before the engine was ready, or while it was off
    const run = ++this.passes;
    for (const [key, node] of Object.entries(this.branches)) if (node.judged) void this.judgeSearches(key.split(" ")); // kept from a visit
    const n = this.passCount;
    const pass = (visits: number, priority: number, tag: string) =>
      Promise.all(Array.from({ length: n }, (_, i) =>
        this.search(this.mainNames.slice(0, i), visits, priority, tag, { early: LABEL_VISITS, wanted: () => !this.bookResults[i] })
          .catch(keptBySearch)));
    await pass(SWEEP_VISITS, PRIORITY.sweep, "sweep");
    if (run !== this.passes) return; // a later run took over, or another network
    await pass(this.labelVisits, PRIORITY.label, "label");
    // The review's last step, or Review done, waits for the batch with the label stage's last result. That batch comes
    // without its timer, though searches wait in the pool's queue (the Greats' confirmations): in a task of its own,
    // once the pool has taken its next search (search).
    await nextTask();
    if (run === this.passes) this.applyBatch();
  }

  /** Turns the engine off or on. Off: the searches stop, none starts, and what they found stays. On: the work not done
   *  starts again, and the page focuses the position on screen again. */
  setPaused(paused: boolean) {
    if (paused === this.paused) return;
    this.paused = paused;
    if (paused) {
      this.pauses++;
      // The map stage stops with its searches and lets go of its maps: the engine on starts it again (askAgain)
      if (this.mapPassOn) {
        this.endPass();
        this.mapWork = Object.fromEntries(Object.entries(this.mapWork).filter(([, work]) => !work.task.pass));
      }
      this.dropFocus();
      this.dropThreat();
      this.stopTry();
      this.pool.halt();
      void this.askTry(); // it hears that the engine is off, and a result in the store still judges it
    } else if (this.engineReady) {
      void this.sweep();
    } else void this.askTry(); // it waits for the network now
  }

  /** The label stage's budget (the review's depth). The stages run again for it, and the label searches
   *  still waiting for the old budget are dropped. */
  setReview(visits: number) {
    if (visits === this.labelVisits) return;
    this.labelVisits = visits;
    this.pool.cancel(t => t === "label" || t === "judge" || t === "confirm");
    if (this.engineReady && !this.paused) void this.sweep();
  }

  /** The search of the position on screen: to `visits`, for at most `seconds`. A change ends the running focus, and
   *  the page focuses again with the new settings. */
  setDepth(visits: number, seconds: number | null) {
    if (visits === this.focusVisits && seconds === this.focusSeconds) return;
    this.focusVisits = visits;
    this.focusSeconds = seconds;
    this.dropFocus();
    this.dropThreat();
    this.askThreat(this.threatAsked); // the threat is searched as the position on screen is
  }

  /** Drops the analysis before another network takes over: every result came from the old one. The searches and the
   *  run of the stages stop, and results that still arrive from them are dropped. The engine is not ready again until
   *  usePool() or keepPool(), and sweep(). */
  dropAnalysis() {
    this.era++;
    this.passes++;
    this.stalePool = true;
    this.dropFocus();
    this.dropThreat();
    this.stopTry();
    this.pool.halt();
    this.engineReady = false;
    if (this.failed.size) this.failed = new Map(); // the old network's failures
    // The batch ends with the era: its results are dropped, and what waits for them runs now, before the reset below.
    this.batch.clear();
    this.applyBatch();
    this.analysis = Array(this.moves.length + 1).fill(undefined);
    this.branches = Object.fromEntries(Object.entries(this.branches).map(([k, n]) => [k, { ...n, analysis: undefined }]));
    this.outside = {};
    this.ownership = {};
    this.mapless = new Set();
    this.mapWork = {};
    this.walls = {};
    this.wallWork = {};
    this.wallless = new Set();
    this.unstoredThreats = new Set();
    this.sizeResults = {};
    this.endPass();
    this.stored = {};
    this.timed = {};
    void this.askTry(); // it waits for the next network
  }

  /** Moves the work to another pool, already started (another network, after dropAnalysis). The old pool ends. */
  usePool(pool: EnginePool) {
    const old = this.pool;
    this.pool = pool;
    this.stalePool = false;
    old.terminate();
  }

  /** Takes the work up again on the pool in use, after dropAnalysis: the next pool did not load its network, so this
   *  pool's network is the analysis's again. The engine is ready again after sweep(). */
  keepPool() {
    this.stalePool = false;
  }

  /** Searches the position deeper, in slices, showing the results as they come, to the focus settings' visits or time
   *  limit (KaTrain's max_visits and max_time: whichever comes first). One position at a time. None while a moment of
   *  learning from mistakes is open (openMoment): the workers are then free for the player's tries. */
  focus(path: string[]) {
    const key = pathKey(path);
    if (!this.engineReady || this.paused || this.moment || !this.searchable(path)) return;
    if (this.focusing === key) return;
    const generation = this.dropFocus();
    if (this.focusMet(path)) return;
    const visits = this.focusVisits, seconds = this.focusSeconds, settings = `${visits} ${seconds}`;
    this.focusing = key;
    this.search(path, visits, PRIORITY.focus, "focus", {
      sliced: true, seconds, wanted: () => generation === this.focusGeneration,
      ontime: () => { this.timed = { ...this.timed, [key]: settings }; },
      onrun: stop => { this.stopFocus = stop; },
      // For the threat's size: its results so far while the threat of this position shows, and the one it ends with
      record: (a, done) => {
        if (generation === this.focusGeneration && (done || this.threatKeys?.position === key)) this.keepSizeResult(this.sizeKey(path, visits, seconds), a, done);
      },
    })
      .catch(keptBySearch)
      .finally(() => this.afterBatch(() => { if (generation === this.focusGeneration) this.focusing = null; }));
  }
  /** Holds the search of the position on screen, at `path`, or none (null). It stops if it runs, and what it found
   *  stays. No other search changes. The page asks for no focus while it holds one (EngineSession). */
  holdFocus(path: string[] | null) {
    const key = path && pathKey(path);
    if (key === this.held) return;
    this.held = key;
    if (key !== null) this.dropFocus();
  }
  /** Whether a search of the position at `path` with the focus settings has nothing to add: its result is that deep,
   *  or such a search stopped at the time limit. */
  private focusMet(path: string[]) {
    return (this.analysisOf(path)?.visits ?? 0) >= this.focusVisits || this.stoppedByTime(path);
  }

  /** Whether a moment of learning from mistakes is open (openMoment). */
  get learning(): boolean { return this.moment !== null; }

  /** Learning from mistakes (Hedge School's design 35, item 4): opens `moment` for the player's tries (playTry), or none
   *  (null): the moment is solved, its solution shows, or the mode is closed (learn.ts, momentOpen). While a moment is
   *  open, the other searches of the position on screen stay off, the focus and the threat with its size, so that the
   *  workers are free for the tries. They start again at its end. The review's own searches go on: the stages, the
   *  Greats' confirmations and the maps. A confirmation gives way to a try or a map that finds no free worker, also one
   *  that ran before the moment opened, and runs again after it (searchOnce). A try with no verdict yet ends with its
   *  moment. */
  openMoment(moment: Moment<G> | null) {
    if (moment === this.moment) return;
    this.dropTry();
    this.moment = moment;
    if (moment) {
      this.dropFocus();
      this.dropThreat();
      for (const letStop of this.greatStops) letStop();
      this.greatStops.clear();
    } else this.askThreat(this.threatAsked);
  }

  /** The player's try of the open moment so far: `path` is the line from the start, through the moment's start, to the
   *  try's last move. Each move of the try is a call, and a shorter line takes moves back. `tell` hears what learnAfter
   *  takes (learn.ts):
   *  - `play`, once the rules gave the position, which the screen then has (shownBranches). An unfinished turn asks for
   *    nothing more.
   *  - `judged`, at once where the verdict needs no search. Else `engine` first, at each change of the search's state,
   *    then `judged` at the first look where it does not accept the turn, and with the verdict.
   *  - `leave`, where the player deletes a position of its line (deleteFrom).
   *
   *  It hears nothing after the verdict, nor after the try's end (dropTry). The search is the position on screen's, with
   *  its priority, to the review's depth. The looks read the worker's own clock, which comes with each slice's result: no
   *  timer of the page takes part, and a slow engine searches on until LABEL_VISITS. A search that stops goes on later,
   *  and its seconds count (tried).
   *
   *  An accepted turn joins the player's variations (branches). Another leaves the screen, but for the positions that the
   *  player had before. Its analysis stays readable (analysisOf), for the answer to it. Throws as addLine does: the try
   *  before this move then goes on as it was. */
  async playTry(path: string[], tell: (event: LearnEvent<G>) => void) {
    if (!this.moment) return;
    const line = [...path], key = pathKey(line), call = ++this.tryCalls;
    await this.addPath(line, () => call === this.tryCalls);
    const after = this.positionAt(line);
    if (call !== this.tryCalls || !after) return;
    this.stopTry();
    this.leaveTry(line);
    const looks = this.looksKey(line), whole = turnDone(this.moment, after), earlier = this.outside[key];
    if (earlier) this.keep(line, earlier); // found when the same turn was tried before, or for a Great
    this.trying = { path: line, whole, tell };
    if (whole && !this.tried[looks]) this.tried = { ...this.tried, [looks]: { seconds: 0, looked: false } };
    tell({ type: "play", after });
    await this.askTry();
  }

  /** Ends the try with no verdict: the player took it back, or went to another position. Its search stops, and it leaves
   *  the screen. */
  dropTry() {
    this.tryCalls++;
    this.stopTry();
    this.trying = null;
    this.leaveTry();
  }

  /** The seconds that the searches of the try at `path` have run, by the worker's clock, for the card's progress bar. */
  trySeconds(path: string[]): number { return this.tried[this.looksKey(path)]?.seconds ?? 0; }

  /** The key of the looks at the open moment's try at `path` (tried). One line can be a try by turn and by edge, of two
   *  moments: the unit keeps their looks apart. */
  private looksKey(path: string[]) { return `${this.moment?.unit} ${pathKey(path)}`; }

  /** The engine's error that ended the search of the try at `path`, or "". It is there before the try hears `waiting` for
   *  it, and it goes when the search is asked for again. Another search's failure is never in it, though the panel shows
   *  that one too (engineError). */
  tryError(path: string[]): string { return this.failed.get(pathKey(path)) ?? ""; }

  /** Judges the whole try by what is known, or else asks for its search, once. The engine on again or ready asks again
   *  (askAgain). A failed search does not run again by itself: the panel and the card show its error (search,
   *  markFailed), and the try waits. */
  private async askTry() {
    const t = this.trying;
    if (!t?.whole || t.searched === this.tryGeneration) return;
    const { path, tell } = t, key = pathKey(path), looks = this.looksKey(path);
    const generation = this.stopTry(), current = () => generation === this.tryGeneration;
    if (this.judgeTried()) return;
    this.markFailed(key, null); // an earlier search's failure is not this one's
    tell({ type: "engine", now: this.paused ? "off" : "waiting" });
    if (this.tried[looks].looked) tell({ type: "judged", verdict: "deeper" }); // for the same turn tried again
    await this.askBook(key);
    if (!current() || this.judgeTried() || !this.engineReady || this.stalePool) return;
    if (!this.paused) t.searched = generation; // the engine off: the store alone is read
    let before: number | undefined; // the seconds of the searches before this one, once it runs
    try {
      await this.search(path, this.labelVisits, PRIORITY.focus, "try", {
        sliced: true, wanted: current,
        onrun: stop => {
          this.stopTrySearch = stop;
          before = this.tried[looks].seconds;
          tell({ type: "engine", now: "running" });
        },
        clock: (ms, ended) => {
          const had = this.tried[looks], seconds = Math.max(had.seconds, before! + ms / 1000);
          this.tried = { ...this.tried, [looks]: { ...had, seconds } }; // a stopped search's last slice counts too
          if (!current()) return;
          this.afterBatch(() => { if (current()) this.judgeTried(ended); });
          // A look that is due comes without the batch's timer, which runs late in a hidden tab
          if (ended || lookDue(seconds, had.looked)) void nextTask().then(() => this.applyBatch());
        },
      });
      // A result that the store had. A search that ran is judged with its last batch (clock), which is still to come here:
      // a look now would read the slice before it.
      if (current() && before === undefined) this.judgeTried();
    } catch (e) {
      if (current() && !notRun(e)) tell({ type: "engine", now: "waiting" });
    }
  }

  /** Looks at the whole try with what is known now, and tells what the look gives (judgeTry): whether the try has its
   *  verdict, and so has ended. `ended`: its search ended by itself. */
  private judgeTried(ended = false): boolean {
    const t = this.trying, moment = this.moment, after = t && this.positionAt(t.path);
    if (!t || !moment || !after) return true; // no try waits: each end of one clears `trying`
    const { path, tell } = t, looks = this.looksKey(path), had = this.tried[looks];
    const moves = path.slice(moment.start).map((_, k) => this.moveInto(path.slice(0, moment.start + k + 1))!.edge as G["move"]);
    const middle = moves.length > 1 ? this.valuesAt(path.slice(0, -1)) : undefined;
    // The engine's best turn along the tree's moves, the try's with them: the engine can give a move another name
    const best = this.nodesOf([...path.slice(0, moment.start), ...moment.best.map(m => this.game.moveName(m))])
      .slice(moment.start).map(name => this.game.parseMove(name));
    const verdict = judgeTry(this.game, { ...moment, best }, { moves, after, middle }, this.labelVisits,
                             { result: this.valuesAt(path), seconds: had.seconds, ended }, had.looked);
    if (!verdict) return false;
    if (verdict === "deeper") {
      this.tried = { ...this.tried, [looks]: { ...had, looked: true } };
      tell({ type: "judged", verdict });
      return false;
    }
    this.stopTry();
    this.trying = null;
    const accepted = verdict.kind === "accepted" || verdict.kind === "best";
    const claimed = accepted && this.claim(path);
    tell({ type: "judged", verdict }); // the page leaves a refused turn before its positions go
    if (claimed) void this.keepBranches({ add: this.lineNodes(path) });
    if (!accepted) this.leaveTry();
    return true;
  }

  /** Ends the try's search: the earlier one is stale (dropFocus). */
  private stopTry(): number {
    const generation = ++this.tryGeneration;
    this.stopTrySearch?.();
    this.stopTrySearch = null;
    this.pool.cancel(t => t === "try");
    return generation;
  }

  /** Makes the try's positions on `line` the player's own variations, with their analysis. Whether there were any. */
  private claim(line: string[]): boolean {
    const keys = prefixKeys(line).filter(key => key in this.tryNodes);
    if (!keys.length) return false;
    const branches = { ...this.branches }, left = { ...this.tryNodes };
    for (const key of keys) {
      branches[key] ??= { ...left[key], analysis: this.outside[key] };
      delete left[key];
    }
    this.branches = branches;
    this.tryNodes = left;
    return true;
  }

  /** Takes the try's positions off the screen, but for those on `line`. */
  private leaveTry(line: string[] = []) {
    const stay = new Set(prefixKeys(line)), gone = Object.keys(this.tryNodes).filter(key => !stay.has(key));
    if (!gone.length) return;
    this.tryNodes = Object.fromEntries(Object.entries(this.tryNodes).filter(([key]) => stay.has(key)));
    for (const key of gone) this.dropFailuresFrom(key);
  }

  /** A position's map (Hedge School's design 30): the book's where the review takes the book's values (useBook), else
   *  its result's ownership, or else the map added to it (askOwnership). */
  mapAt(path: string[]): number[] | undefined {
    return this.bookAt(path)?.ownership ?? this.viewValues?.(path)?.ownership ?? this.analysisOf(path)?.ownership ?? this.ownership[pathKey(path)];
  }
  /** A position's win chance from the board's own values (AnalysisOptions `viewValues`), where it has them: the view's
   *  win chance takes it ahead of a search's. */
  winAt(path: string[]): number | undefined {
    return this.viewValues?.(path)?.blueWin;
  }
  /** Whether a position gets no map: the game ends there, so the engine does not search it. A position of the tree
   *  says so itself (searchable). A position of a line says so when the engine refuses its search. */
  hasNoMap(path: string[]): boolean {
    return this.mapless.has(pathKey(path)) || (this.known(path) && !this.searchable(path));
  }

  /** Makes this the analysis of a review snapshot (Hedge School's design 20). fromStore read its results with `search` and
   *  `model`. It searches nothing. It reads the maps added to its positions from the store, with the same search and
   *  network file (askOwnership). A map that the store lacks cannot come (mapState, `unavailable`). */
  freeze(search: string, model: string) {
    this.frozen = { search, model };
  }
  /** The longest start of a path that the tree holds: the position where a line leaves the tree. */
  private knownPrefix(path: string[]): string[] {
    let k = path.length;
    while (k > 0 && !this.known(path.slice(0, k))) k--;
    return path.slice(0, k);
  }

  /** Whether the engine can take no search now: its network is not ready, it is off, or its pool is an old network's. */
  private get idle() { return !this.engineReady || this.paused || this.stalePool; }

  /** Does again what the page asked for last: its maps, the threat, the try's search and the map stage. Once the
   *  engine is ready or on again, and for a map that its task gave up. */
  private askAgain() {
    this.askOwnership(this.askedPaths);
    this.askWalls(this.wallsAsked);
    this.askThreat(this.threatAsked);
    void this.askTry();
    if (this.passWanted.on) this.passMaps(true, this.passWanted.from);
  }

  /** The state of a position's map, for the area map's legend: there (`ready`), its search runs (`searching`), it
   *  waits for the engine (`waiting`: its search waits behind the review's searches, or the position's own result is
   *  still to come), none can come (`none`: the game ends there, `unavailable`: a review snapshot's map that the store lacks),
   *  or nothing asks for it (`unasked`, and a review snapshot's map while the store is read). */
  mapState(path: string[]): MapState {
    if (this.mapAt(path)) return "ready";
    const key = pathKey(path);
    if (this.hasNoMap(path)) return "none";
    if (this.frozen) return this.unstored.has(key) ? "unavailable" : "unasked";
    if (this.mapWork[key]) return this.mapWork[key].state;
    if (this.ownSearchComes(path)) return "waiting";
    // Asked for while the engine is not ready or off: it is asked for again then (askAgain)
    return this.idle && this.ownershipWanted.has(key) ? "waiting" : "unasked";
  }

  /** Whether the short search of the position's map failed, and no map has come since: nothing searches it again by
   *  itself. */
  mapFailed(path: string[]): boolean { return this.failed.has(`map ${pathKey(path)}`); }

  /** Adds a map to these positions, which the area map shows, where they have none (mapAt): to a position of the tree
   *  whose result has none (stored before the ownership), and to a position of a line from the tree (after a
   *  candidate, or after an edge of the engine's line or of a preview). The map stored for it, or else a short search
   *  of the position alone (MAP_VISITS), after the position on screen's, whose map the store then keeps (cache.ts,
   *  mapPut). The result itself stays as it is. A position of the tree with no result, which the review's work
   *  searches (ownSearchComes), waits for that search, which asks for the ownership: a variation's position and the
   *  Analysis board's, which nothing searches until the player looks at them, get a short search. A position that the
   *  map stage holds in its queue gets the page's own search too, ahead of the stage: the stage gives way to the player. A
   *  search queued for a position that the page no longer asks for, or that has its map by then, starts and ends at
   *  once. A review snapshot reads its maps from the store alone (freeze). */
  askOwnership(paths: string[][]) {
    this.askedPaths = paths;
    this.ownershipWanted = new Set(paths.map(pathKey));
    if (this.frozen) { this.readMaps(paths, this.frozen); return; }
    if (this.idle) return;
    for (const path of paths) {
      const key = pathKey(path), work = this.mapWork[key];
      // The page's own task adds it, or a search of the map stage runs for it
      if (work && (!work.task.pass || work.state === "searching")) continue;
      if (this.mapAt(path) || this.mapless.has(key) || this.ownSearchComes(path)) continue;
      if (!this.searchable(this.known(path) ? path : this.knownPrefix(path))) continue;
      const wanted = () => this.ownershipWanted.has(key) && !this.mapAt(path) && !this.ownSearchComes(path);
      this.addMap(path, PRIORITY.ownership, "ownership", wanted, false);
    }
  }
  /** A position's weak walls (askWalls), once the engine has given them. */
  wallsAt(path: string[]): G["walls"] | undefined {
    return this.walls[pathKey(path)];
  }
  /** The state of a position's weak walls, for the board's note: as mapState, `none` where the game ends or the engine
   *  refused the position, `unavailable` in a review snapshot, which does no searches, and `unsupported` where the
   *  engine gives none. */
  wallState(path: string[]): WallState {
    const key = pathKey(path);
    if (this.walls[key]) return "ready";
    if (this.hasNoMap(path) || this.wallless.has(key)) return "none";
    if (this.frozen) return "unavailable";
    if (this.wallsUnsupported) return "unsupported";
    if (this.wallWork[key]) return this.wallWork[key];
    return this.wallsAsked && pathKey(this.wallsAsked) === key && this.idle ? "waiting" : "unasked";
  }
  /** Asks for the weak walls of the position at `path` (null: none), which the board shows (protocol 0.6.2,
   *  `includeWeakWalls`). They come from one network evaluation of the position, not from its search, so one visit
   *  gives them. Only the CPU module gives them: the search runs on a CPU worker (the pool's `cpu`), also while the GPU
   *  searches. A module before 0.6.2 ignores the field: its reply has no weak walls, and the engine then gives none
   *  (wallState, `unsupported`). Asked for while the engine is not ready or off, they are asked for again then
   *  (askAgain). One position at a time: the search that waits for another position is dropped, as the threat's
   *  (dropThreat), so that stepping through a game leaves no searches behind. */
  askWalls(path: string[] | null) {
    if (this.wallsAsked && (!path || pathKey(path) !== pathKey(this.wallsAsked))) this.pool.cancel(t => t === "walls");
    this.wallsAsked = path;
    if (!path || this.frozen || this.wallsUnsupported || this.idle) return;
    const key = pathKey(path);
    if (this.walls[key] || this.wallWork[key] || this.wallless.has(key) || this.hasNoMap(path)) return;
    if (!this.searchable(this.known(path) ? path : this.knownPrefix(path))) return;
    const era = this.era, query = this.searchPosition(path);
    const set = (state: "waiting" | "searching" | null) => {
      const rest = { ...this.wallWork };
      if (state) rest[key] = state; else delete rest[key];
      this.wallWork = rest;
    };
    set("waiting");
    let tried = false;
    void this.pool.run(PRIORITY.ownership, "walls", async engine => {
      if (era !== this.era || this.paused) return; // the engine off: asked for again once it is on
      set("searching");
      tried = true;
      const { reply } = await engine.analyse({ ...query, maxVisits: 1, includeWeakWalls: true }).done;
      if (era !== this.era) return;
      if (!reply.weakWalls) this.wallsUnsupported = true;
      // The walls get the game's type here only (GameTypes, `walls`), and nothing checks them: the engine package gives
      // them as unknown, and a game that has walls types them as its engine gives them
      else {
        this.walls = { ...this.walls, [key]: reply.weakWalls };
        this.markFailed(`walls ${key}`, null); // an earlier search's failure holds no more
      }
    }, { cpu: true })
      .catch(e => {
        if (notRun(e) || era !== this.era) { tried = false; return; }
        // A failure is a try, also one before the work ran (the pool had no CPU worker left: pool.ts, strand). Else the
        // walls would be asked for again at once, and fail again, for good.
        tried = true;
        // The engine refuses the field by its name where its backend does not give the walls (the GPU module's)
        if (e instanceof EngineError && e.field === "includeWeakWalls") this.wallsUnsupported = true;
        // An engine error, as a map's (addMap): the panel shows it until the walls come
        else if (this.known(path)) this.markFailed(`walls ${key}`, errorText(e));
        else this.wallless = new Set(this.wallless).add(key); // a position after a move not in the tree can end the game
      })
      .finally(() => {
        if (era !== this.era) return; // another network: the state is a new search's, or none
        set(null);
        // Asked for again when its task gave up without a try (the engine off), while the page still wants it
        if (!tried && this.wallsAsked && pathKey(this.wallsAsked) === key)
          queueMicrotask(() => this.askWalls(this.wallsAsked));
      });
  }
  /** Gives the position with path key `key` its map, from a map's search or the store: a failure of an earlier search
   *  of its map holds no more. */
  private keepMap(key: string, ownership: number[]) {
    this.ownership = { ...this.ownership, [key]: ownership };
    this.markFailed(`map ${key}`, null);
  }
  /** A review snapshot's maps (freeze), read from the store with the review snapshot's search and network file. The store's memory
   *  answers a read again (cache.ts, mapGet). */
  private readMaps(paths: string[][], { search, model }: { search: string; model: string }) {
    for (const path of paths) {
      const key = pathKey(path);
      if (this.mapAt(path) || this.unstored.has(key) || this.hasNoMap(path)) continue;
      void mapGet(search, model, this.keyMovesOf(path)).then(stored => stored?.ownership, () => undefined).then(ownership => {
        if (ownership) this.keepMap(key, ownership);
        else this.unstored = new Set(this.unstored).add(key);
      });
    }
  }
  /** Asks again for the maps that the page wants (askOwnership), when the position at `path` is one of them and its
   *  result has no map. askOwnership waited for that result (ownSearchComes), which was stored before the maps. */
  private mapAfterSearch(path: string[]) {
    if (this.ownershipWanted.has(pathKey(path)) && !this.mapAt(path)) this.askOwnership(this.askedPaths);
  }
  /** Whether a position that has no result yet gets one from a search of its own, with its ownership: in the tree, the
   *  position on screen's (focus), one that runs or that the page holds (holdFocus), or a pass of the review that is
   *  still to search it (pending). Off the tree, the threat's position, while its search waits or runs (askThreat). */
  private ownSearchComes(path: string[]) {
    if (this.analysisOf(path)) return false;
    const key = pathKey(path);
    if (!this.known(path)) return this.threatWork?.key === key;
    return this.focusing === key || this.held === key || this.pending(path);
  }

  /** The map stage (Hedge School's design 30): while the area map is on (`on`), once the review's stages are done, the
   *  maps of the game's positions that have none, from the position on screen (`from`) to the game's end, then back
   *  to its start, stored as the maps that askOwnership adds. At the lowest priority, in slices, so that the pool stops
   *  a search of it at once for any search for the player, and runs it again later. Off stops it. */
  passMaps(on: boolean, from: string[]) {
    this.passWanted = { on, from };
    if (!on) {
      if (!this.mapPassOn) return;
      this.endPass();
      this.pool.cancel(t => t === "mappass"); // its running search ends at its visits, or gives way to the player's
      return;
    }
    if (this.mapPassOn || this.board || this.idle) return;
    const n = this.passCount;
    if (this.labelled < n) return; // the review's stages first
    const at = Math.min(mainIndex(this.knownPrefix(from), this.mainNames) ?? 0, n - 1);
    const order = [...Array.from({ length: n - at }, (_, k) => at + k), ...Array.from({ length: at }, (_, k) => at - 1 - k)];
    const missing = order.map(i => this.mainNames.slice(0, i))
      .filter(p => !this.mapAt(p) && !this.mapless.has(pathKey(p)) && !this.mapWork[pathKey(p)]);
    if (!missing.length) return;
    const run = ++this.mapPassRun;
    this.mapPassOn = true;
    this.mapPassLeft = missing.length;
    for (const p of missing) this.addMap(p, PRIORITY.mapPass, "mappass", () => run === this.mapPassRun && !this.mapAt(p), true, () => {
      if (run === this.mapPassRun && --this.mapPassLeft <= 0) this.mapPassOn = false;
    });
  }
  /** Ends the map stage: the tasks that it still has count no more. */
  private endPass() {
    this.mapPassOn = false;
    this.mapPassRun++;
    this.mapPassLeft = 0;
  }
  /** The map stage's progress while it runs: the game's positions, and those that have their map (or can have none).
   *  Null when it does not run. */
  get mapPass(): { total: number; done: number } | null {
    if (!this.mapPassOn) return null;
    const n = this.passCount;
    const done = this.mainKeys.slice(0, n)
      .filter((k, i) => this.bookResults[i]?.ownership || this.analysis[i]?.ownership || this.ownership[k] || this.mapless.has(k));
    return { total: n, done: done.length };
  }

  /** Adds the map of the position at `path`: the store's, or a short search's, which the store then keeps. `wanted`
   *  says whether the page still wants it when its search starts. `sliced`: in slices, which the pool can stop to give
   *  way; a stopped search keeps nothing, and the pool runs it again. `ended` runs when it ends, however it ends. */
  private addMap(path: string[], priority: number, tag: string, wanted: () => boolean, sliced: boolean, ended?: () => void) {
    const key = pathKey(path), inTree = this.known(path);
    const era = this.era, pool = this.pool, query = this.searchPosition(path), keyed = this.keyMovesOf(path);
    // The map's state is this task's until another task takes it, the engine off takes it from the pass, or another
    // network drops it
    const task = { pass: tag === "mappass" }, holds = () => this.mapWork[key]?.task === task;
    const mark = (state: "waiting" | "searching") => { if (holds()) this.mapWork = { ...this.mapWork, [key]: { state, task } }; };
    const keep = (ownership: number[]) => { if (era === this.era) this.keepMap(key, ownership); };
    this.mapWork = { ...this.mapWork, [key]: { state: "waiting", task } };
    let tried = false; // the store or a search answered, or the search failed: else the map may be asked for again
    void (async () => {
      const stored = await mapGet(pool.search!, pool.model!.sha256, keyed);
      if (stored) { tried = true; keep(stored.ownership); return; }
      await pool.run(priority, tag, async (engine, onStop) => {
        if (era !== this.era || this.paused || !wanted()) return; // the engine off: asked for again once it is on
        mark("searching");
        const run = engine.analyse({ ...query, maxVisits: MAP_VISITS, includeOwnership: true,
                                     ...(sliced ? { slice: { visits: MAP_SLICE } } : {}) });
        if (sliced) onStop(run.stop);
        const { reply } = await run.done;
        if (reply.terminated) { mark("waiting"); return; } // stopped to give way: the pool runs it again
        tried = true;
        const { ownership } = toAnalysis(this.game, reply);
        if (era !== this.era || !ownership) return;
        keep(ownership);
        await mapPut(pool.search!, pool.model!.sha256, keyed, { ownership, visits: reply.rootInfo.visits, source: "short search" });
      });
    })()
      // A position after a candidate can end the game, and the engine searches no ended position: it has no map
      .catch(e => {
        if (notRun(e) || era !== this.era) return;
        tried = true;
        if (!inTree) this.mapless = new Set(this.mapless).add(key);
        // An engine error: the panel shows it until the position has a map (keepMap, or a search's result with one)
        else this.markFailed(`map ${key}`, errorText(e));
      })
      .finally(() => {
        if (holds()) {
          const rest = { ...this.mapWork };
          delete rest[key];
          this.mapWork = rest;
        }
        ended?.();
        // Every map that the page asks for comes, or is asked for again: one that its task gave up without a try (the
        // map stage stopped while it held the position, a search that the page did not want when it started, or the
        // engine off) and that the page wants now
        if (era === this.era && !tried && this.ownershipWanted.has(key) && !this.mapAt(path)) queueMicrotask(() => this.askAgain());
      });
  }

  /** The path of the position after a pass by the side to move at `path`: the threat's position. */
  private passPath(path: string[]) { return [...path, this.game.moveName(null)]; }

  /** The threat at `path` (Lichess's "Show threat"): the analysis of the position after a pass by the side to move.
   *  Its first choice's line is the other player's best turn if the player does nothing. */
  threatAt(path: string[]): Analysis<G["move"]> | undefined { return this.analysisOf(this.passPath(path)); }
  /** The position after the pass at `path`, from the rules, once askThreat has asked them. */
  passedAt(path: string[]): G["position"] | undefined { return this.passed[pathKey(this.passPath(path))]; }

  /** Searches the threat at `path` (threatAt), or none (null). The threat's position is the position after a pass,
   *  searched as the position on screen is (focus): to the focus settings' visits or time limit, in slices that show
   *  their results as they come, at a lower priority, so that it gives way to the search of the player's own position.
   *  It is a position one move from the tree, kept and read as the others are: a stored result as deep is read and not
   *  searched again (search), and the store keeps it while it keeps the position before it (Hedge School's design 20,
   *  item 8). The rules give the position after the pass first: where the pass ends the game, there is no threat and
   *  no search. Where the game's engine refuses the pass (Game.noPass), it asks neither. A review snapshot reads the
   *  threat from the store alone (readThreat). The same position asked again keeps the
   *  searches that run. The engine on again or ready asks for it again (askAgain), and so does a change of the focus
   *  settings (setDepth). None is searched while a moment of learning from mistakes is open (openMoment). The searches
   *  of its size come with it (askSizeResult). */
  askThreat(path: string[] | null) {
    const keys = path && { position: pathKey(path), threat: pathKey(this.passPath(path)) };
    if (keys?.position !== this.threatKeys?.position) this.dropThreat(); // another position's threat: the earlier is stale
    this.threatAsked = path;
    this.threatKeys = keys;
    if (!path || !keys || (this.known(path) && !this.searchable(path)) || this.refusesPass(path)) return;
    const at = this.passPath(path), key = keys.threat;
    if (this.frozen) { this.readThreat(path, this.frozen); return; }
    if (this.idle || this.moment) return;
    // A search of the threat's position, unless one waits or runs, or it has nothing to add
    const searches = this.threatWork?.key !== key && !this.focusMet(at);
    const visits = this.focusVisits, seconds = this.focusSeconds, settings = `${visits} ${seconds}`;
    const generation = this.threatGeneration, wanted = () => generation === this.threatGeneration;
    if (searches) this.threatWork = { key, state: "waiting" };
    void (async () => {
      if ((await this.describePass(at)).over || !wanted()) return;
      this.askSizeResult(path);
      this.askSizeResult(at);
      if (!searches) return;
      await this.search(at, visits, PRIORITY.threat, "threat", {
        sliced: true, seconds, wanted,
        ontime: () => { this.timed = { ...this.timed, [key]: settings }; },
        onrun: stop => { this.stopThreat = stop; this.threatWork = { key, state: "searching" }; },
        record: (a, done) => { if (wanted()) this.keepSizeResult(this.sizeKey(at, visits, seconds), a, done); },
      });
    })()
      // The search keeps its failure. The rules' failure to give the position after the pass is the threat's too: its
      // search of the position then never runs. It holds as a search's does (markFailed).
      .catch(e => { if (!notRun(e) && wanted()) this.markFailed(key, errorText(e)); })
      .finally(() => { if (searches) this.afterBatch(() => { if (wanted()) { this.threatWork = null; this.stopThreat = null; } }); });
  }
  /** Whether the game's engine refuses the position after a pass at `path` (Game.noPass: Tak's first two plies): no
   *  rules and no search are asked for it. */
  private refusesPass(path: string[]): boolean {
    const p = this.positionAt(path);
    return !!p && !!this.game.noPass?.(p);
  }
  /** The position after the pass whose path is `at`, from the rules (no network), kept for passedAt. */
  private async describePass(at: string[]): Promise<G["position"]> {
    const key = pathKey(at);
    if (!this.passed[key]) {
      const fields = (await this.pool.rules.describeGame<G["fields"]>(this.query(at), at.length)).reply.positions[0];
      this.passed = { ...this.passed, [key]: this.positionOf(fields) };
    }
    return this.passed[key];
  }
  /** A review snapshot's threat at `path` (freeze): the position after the pass from the rules, which a review snapshot has, the
   *  threat read from the store with the review snapshot's search and network file, at the depths that a review snapshot reads
   *  (cacheGetAtLeast from the sweep's, as fromStore), and the position's result as deep, which its size compares with
   *  (threatCost), where the position's own is not. A stored threat is a search to its visits: a search that its time
   *  limit stopped is not stored. */
  private readThreat(path: string[], { search, model }: { search: string; model: string }) {
    const at = this.passPath(path), key = pathKey(at);
    void this.describePass(at).catch(() => {});
    const readSizeResult = async (visits: number) => {
      const k = this.sizeKey(path, visits, null);
      if (this.analysisOf(path)?.visits === visits || this.sizeResults[k]) return;
      const a = await cacheGetAt<Analysis<G["move"]>>(search, model, this.keyMovesOf(path), visits);
      if (a) this.keepSizeResult(k, a, true);
    };
    const held = this.analysisOf(at);
    if (held) { void readSizeResult(held.visits).catch(() => {}); return; }
    if (this.unstoredThreats.has(key)) return;
    void cacheGetAtLeast<Analysis<G["move"]>>(search, model, this.keyMovesOf(at), SWEEP_VISITS).then(async a => {
      if (!a) { this.unstoredThreats = new Set(this.unstoredThreats).add(key); return; }
      this.keep(at, a);
      await readSizeResult(a.visits);
    }).catch(() => {});
  }
  /** The key of a result of the position at `path` from a search to `visits` within `seconds` (null: no time limit),
   *  among the results that the threat's size compares (sizeResults). A stored result is a search with no time limit. */
  private sizeKey(path: string[], visits: number, seconds: number | null) { return `${pathKey(path)}|${visits} ${seconds}`; }
  /** Keeps a result for the threat's size under `key` (sizeKey): the last of a search's results so far, or the one that
   *  it ended with (`done`), which no later result replaces. A failure of an earlier search for it holds no more. */
  private keepSizeResult(key: string, analysis: Analysis<G["move"]>, done: boolean) {
    if (!this.sizeResults[key]?.done) this.sizeResults = { ...this.sizeResults, [key]: { analysis, done } };
    this.markFailed(`size ${key}`, null);
  }
  /** The result of the position at `path` that the threat's size compares (threatCost), for the position before the
   *  pass and for the threat's: from a search with the threat's settings (the focus settings' visits and time limit),
   *  so that the two values are as deep, as a move's loss compares two searches of one budget (design 10). That is the
   *  position's own result where its visits are the Depth's, else the result of such a search: the focus's or the
   *  threat's own search, or the store's or a search's that askSizeResult brings where the position's own result is
   *  deeper. The tree keeps the deeper result: a search with these settings that has not reached it, or that the time
   *  limit stopped, is in sizeResults alone. A part of a search counts only while the search runs (dropThreat). */
  private sizeResultAt(path: string[]): Analysis<G["move"]> | undefined {
    const own = this.analysisOf(path);
    if (own?.visits === this.focusVisits) return own;
    return this.sizeResults[this.sizeKey(path, this.focusVisits, this.focusSeconds)]?.analysis;
  }
  /** What a pass costs the side to move at `path`, by the engine's evaluation: the position's value less the value after
   *  the pass, from that side, in win chance and in the lead, as a move's loss (design 10). Both values come
   *  from searches with the threat's settings (sizeResultAt). In a review snapshot: the stored threat, and the position's
   *  stored result as deep (readThreat). Undefined until both are there. */
  threatCost(path: string[]): ThreatCost | undefined {
    const p = this.positionAt(path)?.player;
    let base: Analysis<G["move"]> | undefined, threat: Analysis<G["move"]> | undefined;
    if (this.frozen) {
      const own = this.analysisOf(path);
      threat = this.threatAt(path);
      base = threat && (own?.visits === threat.visits ? own : this.sizeResults[this.sizeKey(path, threat.visits, null)]?.analysis);
    } else [base, threat] = [this.sizeResultAt(path), this.sizeResultAt(this.passPath(path))];
    if (!base || !threat || p === undefined) return undefined;
    return { win: moverWin(base.blueWin, p) - moverWin(threat.blueWin, p),
             points: base.lead !== undefined && threat.lead !== undefined ? moverScore(base.lead, p) - moverScore(threat.lead, p) : undefined };
  }
  /** A position of the tree: the game's, or a variation's. */
  positionAt(path: string[]): G["position"] | undefined {
    const i = mainIndex(path, this.mainNames);
    return i !== null ? this.positions[i] : this.nodeAt(pathKey(path))?.position;
  }
  /** Brings the result that the threat's size compares (sizeResultAt) for the position at `path`, the position before
   *  the pass or the threat's, where its own result is deeper than the threat's settings: the store's result at the
   *  Depth's visits, else a search to them within the time limit, in slices whose results show as they come (the
   *  batch), just below the threat's priority, so that the threat's line shows first. A search to its visits is
   *  stored, so it is never searched again. One that its time limit stopped is kept for the visit, as the focus keeps
   *  it. Only once the rules have given the position after the pass, and not where the pass ends the game. The
   *  threat's end stops it (dropThreat). */
  private askSizeResult(path: string[]) {
    const own = this.analysisOf(path), visits = this.focusVisits, seconds = this.focusSeconds;
    const key = this.sizeKey(path, visits, seconds), passed = this.threatKeys && this.passed[this.threatKeys.threat];
    if (this.frozen || this.idle || this.moment || !passed || passed.over || !own || own.visits <= visits || this.sizeResults[key]?.done
        || this.sizeSearches.has(key)) return;
    const run: { stop?: () => void } = {}, generation = this.threatGeneration, wanted = () => generation === this.threatGeneration;
    const era = this.era, pool = this.pool, keyed = this.keyMovesOf(path);
    // A result stays only while the threat wants it
    const keepResult = (analysis: Analysis<G["move"]>, done: boolean) => {
      if (era === this.era && wanted()) this.keepSizeResult(key, analysis, done);
    };
    this.sizeSearches.set(key, run);
    void (async () => {
      const stored = await cacheGetAt<Analysis<G["move"]>>(pool.search!, pool.model!.sha256, keyed, visits);
      if (stored) { keepResult(stored, true); return; }
      await pool.run(PRIORITY.size, "threat", async (engine, onStop) => {
        if (era !== this.era || this.paused || !wanted()) return;
        const search = engine.analyse(this.searchQuery(path, visits, SLICE_VISITS),
                                      r => this.toBatch(`size ${key}`, r.rootInfo.visits, () => keepResult(toAnalysis(this.game, r), false)),
                                      seconds !== null ? seconds * 1000 : undefined);
        onStop(search.stop); // the pool may stop it to give way, and runs it again later
        run.stop = search.stop;
        const t = await search.done, a = endedAt(toAnalysis(this.game, t.reply), t.reply, visits);
        if (t.reply.terminated && !t.late) return; // it gave way, or the threat ended
        keepResult(a, true);
        if (!t.reply.terminated && a.visits >= visits) await cachePut(analysisKey(pool.search!, pool.model!.sha256, keyed, visits), a);
      });
    })()
      // An engine error: the panel shows it until a result for the size comes (keepSizeResult)
      .catch(e => { if (!notRun(e) && era === this.era) this.markFailed(`size ${key}`, errorText(e)); })
      .finally(() => { if (this.sizeSearches.get(key) === run) this.sizeSearches.delete(key); });
  }
  /** The state of the threat at `path`, for the engine header: its search runs (`searching`) or waits for the engine
   *  (`waiting`: behind other searches, or until the network has loaded), its result is there (`ready`), the engine is
   *  off with no result (`off`), none can come (`none`: the game ends there or with the pass, or its engine refuses the
   *  pass there (Game.noPass), `unavailable`: a
   *  review snapshot's threat that the store lacks), or nothing asks for it (`unasked`). */
  threatState(path: string[]): ThreatState {
    const at = this.passPath(path), key = pathKey(at);
    if (this.threatWork?.key === key) return this.threatWork.state;
    if ((this.known(path) && !this.searchable(path)) || this.passed[key]?.over || this.refusesPass(path)) return "none";
    if (this.analysisOf(at)) return "ready";
    if (this.frozen) return this.unstoredThreats.has(key) ? "unavailable" : "unasked";
    if (this.paused) return "off";
    return this.idle && this.threatKeys?.position === pathKey(path) ? "waiting" : "unasked";
  }
  /** Ends the threat's searches: the earlier ones are stale. Stops them where they run, drops them where they wait, and
   *  drops the results so far that its size would compare (sizeResults) and the failures of its size's searches
   *  (failed): none of them runs again. A focus that goes on keeps its next ones. */
  private dropThreat() {
    const generation = ++this.threatGeneration;
    this.stopThreat?.();
    this.stopThreat = null;
    for (const run of this.sizeSearches.values()) run.stop?.();
    this.sizeSearches.clear();
    this.pool.cancel(t => t === "threat");
    this.threatWork = null;
    if (Object.values(this.sizeResults).some(s => !s.done))
      this.sizeResults = Object.fromEntries(Object.entries(this.sizeResults).filter(([, s]) => s.done));
    this.clearFailed(k => k.startsWith("size "));
    return generation;
  }

  /** Ends the focus: an earlier focus is stale. Stops its search if it runs, and drops it if it waits. A search still
   *  reading the cache reaches the queue only after this, so it also checks its generation before it starts. */
  private dropFocus() {
    const generation = ++this.focusGeneration;
    this.stopFocus?.();
    this.stopFocus = null;
    this.pool.cancel(t => t === "focus");
    this.focusing = null;
    return generation;
  }

  /** Each edge of a line from the position at `path`, played: what the board draws after it (the game's step:
   *  Enclosure's is the edge it cuts, and the regions and areas after it). The rules, no network. */
  async lineSteps(path: string[], line: G["move"][]): Promise<G["step"][]> {
    return (await this.linePlayed(path, line)).steps;
  }
  /** A line from the position at `path`, played: each edge's step (lineSteps), and the position after its last edge,
   *  whose numbers the caption of the line's image gives. The rules, no network. */
  async linePlayed(path: string[], line: G["move"][]): Promise<{ steps: G["step"][]; end: G["position"] }> {
    const query = this.query(path, line.map(m => this.game.moveName(m)));
    const { positions } = (await this.pool.rules.describeGame<G["fields"]>(query, path.length)).reply;
    return { steps: positions.slice(1).map(p => this.game.step(p)), end: this.positionOf(positions[positions.length - 1]) };
  }

  /** Searches the position at `path` to `visits`, or takes the result from the cache. The budget is met only by a
   *  result that the store has (stored), once the analysis holds it (searched): then no search runs. A search's final
   *  result meets it in the batch that shows that result, after its write. A search that stops before its end does
   *  not: the engine off, its time limit, or a stale focus. Nor do another search's results so far, which the store may
   *  never get.
   *  Options: `sliced` searches in slices, which show their results as they come and can stop; `seconds` is a sliced
   *  search's time limit, and `ontime` runs when it stops there. `early` shows the result at that many visits too
   *  (slices of that size, which do not stop), so that a deep label search shows a label from 256 visits on. `givesWay`
   *  searches in short slices too, shows its results as `early` says, and lets the pool stop it only once a moment of
   *  learning from mistakes is open (greatStops). `onrun` runs each time that an engine starts the search, with the
   *  search's stop. `record` gets each result that the batch shows, and whether the search ended with it (its visits, or
   *  its time limit). `clock` runs once each result is in the batch, with the milliseconds that the search has run in its
   *  worker, and whether it ended by itself. */
  private async search(path: string[], visits: number, priority: number, tag: string, options: {
    sliced?: boolean; wanted?: () => boolean; seconds?: number | null; ontime?: () => void; early?: number;
    onrun?: (stop: () => void) => void; record?: (a: Analysis<G["move"]>, done: boolean) => void;
    clock?: (ms: number, ended: boolean) => void; givesWay?: boolean;
  } = {}): Promise<void> {
    const { sliced = false, wanted = () => true, seconds = null, ontime, early, onrun, record, clock, givesWay = false } = options;
    const slice = sliced || givesWay ? SLICE_VISITS : earlySlice(visits, early);
    const era = this.era, pool = this.pool, keyed = this.keyMovesOf(path);
    const key = analysisKey(pool.search!, pool.model!.sha256, keyed, visits);
    const at = pathKey(path), met = () => this.searched(path, visits);
    if (met()) return;
    const cached = await cacheGetAtLeast<Analysis<G["move"]>>(pool.search!, pool.model!.sha256, keyed, visits);
    if (era !== this.era) return;
    if (cached) { this.keepStored(path, cached); this.mapAfterSearch(path); return; }
    if (met() || this.paused || !wanted()) return;
    // The engine takes its next search when this one ends: the result's write and its batch (shown) follow without it.
    // So the task gives `shown` back in an object: a task that gave the promise itself would wait for it.
    const ended = await pool.run(priority, tag, async (engine, onStop) => {
      if (met() || this.paused || !wanted() || era !== this.era) return;
      this.markFailed(at, null); // a new search runs: an earlier one's failure no longer holds its moves
      // The time limit counts from the search's start in the worker, not from its wait in the queue. The worker keeps
      // it, and ends the search at the end of the slice in which it passes (channel.ts, searchInSlices): a timer of the
      // page would run late in a hidden tab (decisions/product.md, "A review in a hidden tab").
      let nextShown = givesWay && early ? early : 0; // the least visits of the next result to show
      const run = engine.analyse(this.searchQuery(path, visits, slice),
                                 (r, ms) => {
                                   if (era !== this.era || r.rootInfo.visits < nextShown) return;
                                   if (nextShown) nextShown = r.rootInfo.visits + early!;
                                   this.markFailed(at, null); // a result: another search's failure holds no more
                                   this.toBatch(at, r.rootInfo.visits, () => {
                                     const a = toAnalysis(this.game, r);
                                     this.keep(path, a);
                                     record?.(a, false);
                                   });
                                   clock?.(ms, false);
                                 },
                                 sliced && seconds !== null ? seconds * 1000 : undefined);
      if (sliced || (givesWay && this.moment)) onStop(run.stop); // the pool may stop it to give way, and runs it again later
      else if (givesWay) {
        const letStop = () => onStop(run.stop), forget = () => { this.greatStops.delete(letStop); };
        this.greatStops.add(letStop);
        run.done.then(forget, forget);
      }
      onrun?.(run.stop);
      const shown = run.done.then(async t => {
        const a = endedAt(toAnalysis(this.game, t.reply), t.reply, visits), final = !t.reply.terminated && a.visits >= visits;
        if (era !== this.era) return;
        this.markFailed(at, null); // as for its results so far
        // The write first: the result and the stages' progress show only once it is stored, so that the game's mark
        // (markReviewed) comes after every result it covers. The end of the search's marks (markRunning, focus) then
        // follows in microtasks, before the batch.
        if (final) await cachePut(key, a);
        if (era !== this.era) return;
        this.toBatch(at, a.visits, () => { this.keep(path, a); record?.(a, final || !!t.late); });
        this.afterBatch(() => { if (t.late) ontime?.(); if (final) this.noteStored(at, a.visits); });
        clock?.(t.ms, final);
        // The next step waits for this batch: the review's last step for the label stage's last result, and Review done
        // for the last of all. With no search waiting in the pool's queue, an engine can be free for that step, though
        // a focus or another search still runs. So the batch then comes in a task of its own, once the pool has taken
        // its next search, if any. While a search waits, every engine is busy, and the batch keeps its timer, but for
        // the label stage's last result (sweep). That timer runs late in a hidden tab: about once a second, and later
        // once the page's timers have used up their share of the processor (decisions/product.md, "A review in a
        // hidden tab").
        void nextTask().then(() => { if (!pool.waiting) this.applyBatch(); });
      });
      this.markRunning(at, visits, shown);
      await run.done;
      return { shown };
    }).catch(e => {
      // The engine's error, for the moves that wait for the position (judgeFailed) and the panel (engineError). A
      // search dropped before it ran, or stopped with its worker, did not fail (notRun). Nor did a search of an earlier
      // network.
      if (!notRun(e) && era === this.era) this.markFailed(at, errorText(e));
      throw e;
    });
    // The batch of the last run (pool.run). A run that the pool stopped to give way shows its own result alone. A
    // failure to keep its result holds as the engine's does.
    await ended?.shown.catch(e => {
      if (era === this.era) this.markFailed(at, errorText(e));
      throw e;
    });
  }

  /** Notes the search of the position with path key `key` to `visits` as running until the batch after `search` ends:
   *  its search runs, its result's write follows, and the batch shows the result (pending). */
  private markRunning(key: string, visits: number, search: Promise<unknown>) {
    this.running = { ...this.running, [key]: [...(this.running[key] ?? []), visits] };
    const end = () => this.afterBatch(() => {
      const { [key]: all = [], ...rest } = this.running, left = all.toSpliced(all.indexOf(visits), 1);
      this.running = left.length ? { ...rest, [key]: left } : rest;
    });
    search.then(end, end);
  }

  /** Keeps a result of `visits` for the batch, under `key`: the deepest for each key, so that a search's final result is
   *  not replaced by a shallower result of another search of the position, and the latest of equal depth. `apply`
   *  keeps it, only when the batch applies it, so that a search's results so far that a later slice replaced cost
   *  nothing. */
  private toBatch(key: string, visits: number, apply: () => void) {
    if (visits >= (this.batch.get(key)?.visits ?? 0)) this.batch.set(key, { visits, apply });
    this.scheduleBatch();
  }

  /** Runs `step` in the next batch, after its results are applied: what a search's end changes shows with its result. */
  private afterBatch(step: () => void) {
    this.batchSteps.push(step);
    this.scheduleBatch();
  }

  private scheduleBatch() {
    this.batchTimer ??= setTimeout(() => this.applyBatch(), BATCH_MS);
  }

  /** Applies the batch's results, then runs what waits for them, in one task: the review runs once for all of them. */
  private applyBatch() {
    clearTimeout(this.batchTimer);
    this.batchTimer = undefined;
    const results = this.batch, steps = this.batchSteps;
    this.batch = new Map();
    this.batchSteps = [];
    for (const r of results.values()) r.apply();
    for (const step of steps) step();
  }

  /** Keeps the deeper of the analysis held and the new one. A result deeper than the threat's settings, for the
   *  position whose threat shows or for the threat's position, can come after the threat was asked for (from the
   *  store, or from the review's label stage): it asks for the result that the threat's size compares (askSizeResult).
   *  A result with a map gives the position its map: a failure of the map's own search holds no more (addMap). */
  private keep(path: string[], a: Analysis<G["move"]>) {
    if ((this.analysisOf(path)?.visits ?? 0) > a.visits) return;
    if (a.ownership) this.markFailed(`map ${pathKey(path)}`, null);
    const i = mainIndex(path, this.mainNames);
    if (i !== null) {
      const next = this.analysis.slice();
      next[i] = a;
      this.analysis = next;
    } else {
      const key = pathKey(path), node = this.branches[key];
      if (node) this.branches = { ...this.branches, [key]: { ...node, analysis: a } };
      else this.outside = { ...this.outside, [key]: a };
    }
    if (this.threatKeys && a.visits > this.focusVisits) {
      const key = pathKey(path);
      if (key === this.threatKeys.position || key === this.threatKeys.threat) this.askSizeResult(path);
    }
  }
}
