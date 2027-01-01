// The player's games, kept in the browser (@abstractclass/storage/db.ts, the `games` store) until a server exists
// (Hedge School's design 04). A game is stored as its record's text, so an export is the record itself, and a later
// server can import it as it is. Each site gives its record's reader, a game's id from its record and the local key of
// its last review (gameStore): Hedge School's src/lib/game/store.ts and Cyanotype's. The id covers what makes the game
// (its moves, a set-up start, a komi), so the same game imported twice is one game. A game keeps the mark of its
// deepest review that ran to its end, and the review settings it came with (Hedge School's designs 09 and 13). Each
// site's import keeps a game here (keepGame). A kept game with no result takes the record of the same game brought
// again with one (save). When the browser refuses its store, the tab's memory holds the game (db.ts): the game opens
// and its review works until the tab closes, and each page that shows it says so (gameTabOnly, tabOnlyLines). The review
// also says that a full store refused a change of a game that the browser keeps (heldOfGame). A page with the
// player's variations or lines says why the browser did not keep a change of them (notKeptText). A game that the browser
// does not keep for another reason, a fault, throws why (NotKept), in the same words on each site, so that its page can
// show the line that helps (keepHelp) and report the failure. The tab's memory holds that game too (NotKept's `held`),
// and its page then opens its review.
import { createSubscriber } from "svelte/reactivity";
import { STORES, asFirstSeen, dbDelete, dbEntries, dbGet, dbUpdate, onKept, refusedAtOpen, tabChange, tabOnly,
         type StoreFailure, type TabOnly } from "@abstractclass/storage/db.ts";
import { keepStorage } from "@abstractclass/storage/persist.ts";
import { readLocal, writeLocal } from "@abstractclass/storage/local.ts";
import { modelOf, moduleOf, searchModules, type Manifest } from "@abstractclass/engine/client.ts";
import { EngineFailed } from "@abstractclass/engine/startCheck.ts";
import { makeEarlierRemovalDue } from "./cache.ts";
import { addBranches } from "./kept.ts";
import type { SharedReview } from "./share.ts";

/** For each reason that the browser did not keep a game: why, as the import's pages say it after "… could not import
 *  the game:", and the line that helps then. Each page shows the line after the failure, in place of its line that
 *  offers the paste, because the paste keeps the game in the same store. Text that a player follows: strict Simplified
 *  Technical English. */
const NOT_KEPT: Record<StoreFailure, { why: string; help: string }> = {
  full: {
    why: "This browser's storage for the site is full.",
    help: "Make space on this device, or delete the data of other sites in the browser's settings. Then try again.",
  },
  blocked: {
    why: "This browser does not let the site keep games (a private window, or blocked site data).",
    help: "Open this site in a window that is not private. Make sure that the browser's settings let the site keep "
      + "data. Then try again.",
  },
  // The page opens the store once, so it must load again before it can keep anything
  otherTab: {
    why: "Another tab of this site blocks this browser's storage for the site.",
    help: "Close the other tabs of this site. Load the page again. Then try again.",
  },
  // A load by the browser gets the newer version, which has the store
  newerTab: {
    why: "A newer version of this site is open in another tab, so this tab no longer saves.",
    help: "Load this page again. Then try again.",
  },
};

const MAKE_SPACE = "make space on this device, or delete the data of other sites in the browser's settings.";
const LET_KEEP = "open this site in a window that is not private. Make sure that the browser's settings let the site keep data.";
const CLOSE_TABS = "close the other tabs of this site. Then load the page again.";
const LOAD_REMOVES = "That load removes the games that are in this tab only.";

/** For each refusal of the browser's store: the line that tells the player how to keep games, under the line that says
 *  that the game is in this tab alone (tabOnlyLines). The help of `otherTab` and of `newerTab` asks for a load of the
 *  page, so it says what that load removes. Text that a player follows: strict Simplified Technical English. */
const KEEP_GAMES: Record<StoreFailure, string> = {
  blocked: `To keep your games, ${LET_KEEP}`,
  full: `To keep your games, ${MAKE_SPACE}`,
  otherTab: `To keep your next games, ${CLOSE_TABS} ${LOAD_REMOVES}`,
  newerTab: `To keep your next games, load this page again. ${LOAD_REMOVES}`,
};

/** Why the game `id` is in this tab alone, when the browser did not keep it (db.ts, tabOnly: a refusal or a fault),
 *  else null. */
export const gameTabOnly = (id: string): TabOnly | null => tabOnly(STORES.games, id);

/** Called in an effect, runs the effect again at each game that the store has kept since. It listens while a page shows
 *  one. */
const gamesKept = createSubscriber(update => onKept(store => { if (store === STORES.games) update(); }));
/** Why this tab alone holds a game, or a change of a game that the browser keeps (`change`), such as the result that it
 *  was brought again with. */
export interface HeldOfGame extends TabOnly { change?: boolean }
/** What this tab alone holds of the game `id`, for the review's line over it (TabOnlyLine.svelte), else null: the game
 *  (gameTabOnly), or any change of a kept game that the browser refused because its store is full. Another failure has
 *  no line: the words of a browser that blocks its storage are not true of one that keeps the game. A page that reads
 *  it in a `$derived` value or a template reads it again once the store has kept what this tab alone held of a game,
 *  such as with the review's mark, or once that is lost with a deleted game (db.ts, onKept). */
export function heldOfGame(id: string): HeldOfGame | null {
  gamesKept();
  const change = tabChange(STORES.games, id);
  if (!change) return gameTabOnly(id);
  return change.why === "full" ? { ...change, change: true } : null;
}

/** What a page says of a game in this tab alone, for the failure `why`: why the browser did not keep it, until when the
 *  player can review it, and how to keep games. `line` is the first two. `last`: the practice card's words, of the last
 *  game. The review, the practice game's end and the practice card show them
 *  (@abstractclass/review/TabOnlyLine.svelte). Text that a player follows: strict Simplified Technical English. */
export function tabOnlyLines(why: StoreFailure, last = false) {
  const until = `You can review ${last ? "your last game" : "this game"} until you close this tab or load the page again.`;
  return { why: NOT_KEPT[why].why, until, line: `${NOT_KEPT[why].why} ${until}`, help: KEEP_GAMES[why] };
}

/** Why the browser did not keep the player's changes to a tree (GameAnalysis, whyNotKept):
 *  - `full`: a full store refused the write. The store gets the changes with the next one that it keeps (db.ts).
 *  - `fault`: the write failed in another way. The next change writes them again too.
 *  - `fullAtOpen`, `otherTab` and `blocked`: the browser opened no store in this visit, because it is full, because
 *    another tab holds an older version of it open, or for another reason (blocked site data, an older private window).
 *    No change is kept until the page loads again, which loses them all.
 *  - `newerTab`: a newer version of the site has the store. The site's frame says so on every page
 *    (@abstractclass/site/NewerTabNote.svelte), so no page says it again.
 *  - `deleted`: another tab deleted the reviewed game, so its variations are not kept either. */
export type WhyNotKept = "full" | "fault" | "fullAtOpen" | "otherTab" | "newerTab" | "blocked" | "deleted";
/** What the player changed, by the page: a game's variations, the lines on Openings, or the Analysis board. */
const CHANGED = { variations: "the variations of this game", openings: "your lines on Openings", analysis: "this analysis" };
export type Changed = keyof typeof CHANGED;
/** What a page says when the browser did not keep the player's changes to `what`: why, and what the player can do, or
 *  when the changes are lost. `spaceTold`: a line on the page tells how to make space already (heldOfGame's change).
 *  @abstractclass/review/NotKeptNote.svelte shows it. Text that a player follows: strict Simplified Technical English. */
export function notKeptText(why: Exclude<WhyNotKept, "newerTab">, what: Changed, spaceTold = false): string {
  const because = (reason: string) => `The browser did not keep your latest changes to ${CHANGED[what]}, because ${reason}.`;
  switch (why) {
    case "full": return `${because("its storage is full")} `
      + (spaceTold ? "After you make space, add one more move in this tab." : `To keep them, ${MAKE_SPACE} Then add one more move in this tab.`);
    case "fault": return `${because("its storage had an error")} To try again, add one more move in this tab.`;
    case "fullAtOpen": return `${because("its storage is full")} To keep your next changes, ${MAKE_SPACE} Then load the page `
      + "again. That load removes your latest changes.";
    case "otherTab": return `${because("another tab of this site blocks the storage")} To keep your next changes, `
      + `${CLOSE_TABS} That load removes your latest changes.`;
    case "blocked": return `${because("it does not let this site keep data")} You lose them when you close this tab or load `
      + `the page again. To keep your next changes, ${LET_KEEP}`;
    case "deleted": return `${because("you deleted the game in another tab")} You lose them when you leave this page or load it `
      + "again.";
  }
}

/** Whether a page that has no store, for the reason `refused` (db.ts, refusedAtOpen), cannot tell what the browser keeps:
 *  another tab of the site has the store, and it can hold a game that this page does not find. So the game does not count
 *  as missing, and the page offers no import of it. */
export const cannotLook = (refused: StoreFailure | null) => refused === "otherTab" || refused === "newerTab";

/** What "Your games" says in the place of its line on where the games are kept, when another tab of the site has the
 *  store (`refused`: db.ts, refusedAtOpen): how to see the games. `shown`: the list shows games. A page that a newer
 *  version replaced says no reason, as the site's frame says it, and with games it needs no line (""). Null when the
 *  page has the store, or when the browser gives the site none. Text that a player follows: strict Simplified Technical
 *  English. */
export function listLine(refused: StoreFailure | null, shown: boolean): string | null {
  if (refused === "newerTab") return shown ? "" : "To see your games, load this page again.";
  if (refused !== "otherTab") return null;
  return `${NOT_KEPT.otherTab.why} To see your games, ${CLOSE_TABS}`
    + (shown ? ` ${LOAD_REMOVES}` : "");
}

/** The review's words for a game that this browser lacks, `id`. `refused`: why the page has no store
 *  (db.ts, refusedAtOpen), when it has none: a game that the tab's memory held before the page loaded again is gone, and
 *  the words say so. A store that another tab has can hold the game (cannotLook): the words then say that the page
 *  cannot look for it, and how to look again. */
function missingGame(id: string, refused: StoreFailure | null): string {
  if (refused === "otherTab") return `This page cannot look for game ${id}. ${NOT_KEPT.otherTab.why} To look for the game, ${CLOSE_TABS}`;
  if (refused === "newerTab") return `This page cannot look for game ${id}. To look for the game, load this page again.`;
  return `This browser has no game ${id}.`
    + (refused ? ` ${NOT_KEPT[refused].why} The site keeps a game only until you close its tab or load the page again.` : "");
}
/** For the review of a game that loadGame did not find, `id`: the review's words (`why`), and whether the game counts as
 *  missing (`missing`). A missing game is the event `game_missing`, and each site adds its own next step, the import or
 *  the paste. Where the page cannot look (cannotLook), the browser can have the game: no event, and no next step. */
export async function gameNotFound(id: string): Promise<{ missing: boolean; why: string }> {
  const refused = await refusedAtOpen();
  return { missing: !cannotLook(refused), why: missingGame(id, refused) };
}

/** A game that the browser did not keep: `storeFailure` says why, and the message says it to the player. `held`: the
 *  game's id when the tab's memory holds it after a fault (gameTabOnly), so that its page can open its review, else
 *  null. */
export class NotKept extends Error {
  readonly storeFailure: StoreFailure;
  readonly held: string | null;
  constructor(storeFailure: StoreFailure, held: string | null = null) {
    super(NOT_KEPT[storeFailure].why);
    this.storeFailure = storeFailure;
    this.held = held;
    this.name = "NotKept";
  }
}

/** The id of the game that the tab's memory holds after the error `e` (NotKept's `held`), else null. */
export const heldGame = (e: unknown): string | null => (e instanceof NotKept ? e.held : null);

/** After the failure `e`, which the page has counted: opens the review of the game that the tab's memory holds
 *  (heldGame), by `open`. Another failure holds no game, and opens nothing. */
export function heldThen(e: unknown, open: (id: string) => void): void {
  const held = heldGame(e);
  if (held) open(held);
}

/** The line that helps after the error `e`, when it is a NotKept error, else null (the record was refused, or another
 *  step failed): the page then shows its own next line. */
export const keepHelp = (e: unknown): string | null => (e instanceof NotKept ? NOT_KEPT[e.storeFailure].help : null);

/** Why a load of saved work failed, as the event `load_failed` names it (Hedge School's design 17): the file or the link
 *  cannot be read, or its sender did not send it (`link`). Or the engine's rules refuse its game, or the storage did not
 *  keep it (`rejected`). Or the engine failed in the game's check, which refuses nothing (`engine`). */
export type LoadFailure = "file" | "link" | "rejected" | "engine";

const marks = new WeakMap<object, "rejected" | "link">();
function mark(e: unknown, why: "rejected" | "link"): unknown {
  if (typeof e === "object" && e !== null) marks.set(e, why);
  return e;
}

/** Marks the error `e` of a load's keep of its game (a review file's, after the file was read) as the site's refusal
 *  of the game: its rules, its review's limits or its storage. An engine that failed (EngineFailed) refused nothing,
 *  and loadFailure tells it apart. Answers `e`. */
export const refusedGame = (e: unknown): unknown => mark(e, "rejected");

/** Marks the error `e` of a load whose link gave nothing to read: it names no partner site, or the partner's page did
 *  not send its review. Answers `e`. */
export const unreadLink = (e: unknown): unknown => mark(e, "link");

/** Why a load failed, by its error `e` (LoadFailure): `engine` when the engine failed in the game's check
 *  (EngineFailed), `rejected` when the storage did not keep the game (NotKept) or the site refused it (refusedGame),
 *  and `link` when the link gave nothing to read (unreadLink). Any other error counts as `other`, what a failure of the
 *  caller's step means: by default, the site cannot read the file. An import of the Analysis board takes it too, with
 *  its own `other`. */
export function loadFailure<F extends string = "file">(e: unknown, other = "file" as F):
    "engine" | "rejected" | "link" | F {
  if (e instanceof EngineFailed) return "engine";
  if (e instanceof NotKept) return "rejected";
  return marks.get(e as object) ?? other;
}

export interface StoredGame {
  version: 1;
  id: string;
  record: string; // the record's text, as imported, with the game's marks added (each site's import)
  added: string; // ISO date and time
  reviewed?: ReviewMark; // the deepest review that ran to its end with the engine named in it
  settings?: GameSettings; // the review settings it came with, when it keeps them
  partner?: KeptPartner; // the partner site it came from by a link, which takes its review back (Hedge School's design 18)
}

/** What a game keeps of the partner site it came from: the partner's name and its save page. It is the shape of
 *  @abstractclass/import/partners.ts's GamePartner, which makes it: this package does not depend on that one. */
export interface KeptPartner { name: string; save: string }

/** Sets one field of a stored game. A write that the browser refuses waits in the tab's memory, which makes the change
 *  again later (dbUpdate): it stands only while the field is as this change first found it (asFirstSeen), so that a
 *  value that another tab set meanwhile stays. */
function setField<K extends "partner" | "settings">(id: string, field: K, value: StoredGame[K]) {
  const same = asFirstSeen();
  return dbUpdate<StoredGame>(STORES.games, id, game => (game && same(game[field]) ? { ...game, [field]: value } : undefined));
}

/** Keeps the partner site that a game came from, and its save page (@abstractclass/import/partners.ts). */
export async function setGamePartner(id: string, partner: KeptPartner) {
  await setField(id, "partner", partner);
}

/** The review settings that a game keeps (Hedge School's design 13): the network and the review's visits that an
 *  imported review file or a shared link came with, so that its review is the one it came with. The browser's own
 *  settings serve every other game. */
export interface GameSettings { network: string; visits: number }

/** Keeps a game's own review settings. */
export async function setGameSettings(id: string, settings: GameSettings) {
  await setField(id, "settings", settings);
}

/** A review that ran to its end (Hedge School's design 13): the CPU module's and the network's SHA-256 (the
 *  manifest's), the network's id, and the review's depth. A game exports only when its mark names a module of the
 *  site's search, the network set now, and the review depth set now or deeper. `search` is the module's search, which
 *  keys the review's results (cache.ts): a review snapshot reads them by their keys (Hedge School's design 20). An older
 *  mark, which the site kept before marks held their search, has none. */
export interface ReviewMark { module: string; model: string; network: string; visits: number; at: string; search?: string }
/** A review to compare a mark with: its mark, and the modules whose search is its module's (client.ts, searchModules). */
export interface WantedReview extends Omit<ReviewMark, "at"> { modules: string[] }

/** The mark of a review run with `manifest`'s engine and `network` at `visits`, or null when the manifest lacks them. */
export function reviewMark(manifest: Manifest, network: string, visits: number): WantedReview | null {
  const m = moduleOf(manifest), module = m?.sha256, model = modelOf(manifest, network)?.sha256;
  return module && model
    ? { module, model, network, visits, ...(m?.search ? { search: m.search } : {}), modules: searchModules(manifest) }
    : null;
}

/** Whether `mark` covers a review with these: the same search and network, at least as deep. */
export const reviewCovers = (mark: ReviewMark | undefined, want: WantedReview | null) =>
  !!mark && !!want && want.modules.includes(mark.module) && mark.model === want.model && mark.visits >= want.visits;

/** Why a game reviewed before is reviewed again, when the site changed and the player did not: "engine" when the
 *  engine's search changed, "network" when the same network has another file, null otherwise (no review before, or the
 *  player chose another network or a deeper review). The stored results are keyed by both, so the review runs again.
 *  The page tells the player why (Hedge School's design 11). */
export function reviewAgainWhy(mark: ReviewMark | undefined, want: WantedReview | null): "engine" | "network" | null {
  if (!mark || !want || mark.network !== want.network) return null;
  if (!want.modules.includes(mark.module)) return "engine";
  return mark.model !== want.model ? "network" : null;
}

/** Whether a new mark replaces a mark of another CPU module or network file: the earlier one's results, which its
 *  review snapshot read, may then be of no use (Hedge School's design 20). */
export const replacesAnother = (before: ReviewMark | undefined, mark: Omit<ReviewMark, "at">) =>
  !!before && (before.module !== mark.module || before.model !== mark.model);

/** Marks a game's review as done. A deeper mark of the same search and network stays: it takes the search's name when
 *  it has none (an older mark), so that its review snapshot after a later release reads its keys. `settings` go to the
 *  game with the mark, and `over` says whether the review counts over the mark that the game has: a review that comes
 *  with the game (reviewFile.ts). A mark that the browser refused waits in the tab's memory (dbUpdate). It then gives
 *  way to a mark of another engine or network that another tab made meanwhile, and its settings to newer ones, as
 *  setField's do. */
export async function markReviewed(id: string, { modules, ...mark }: WantedReview,
                                   { settings, over = () => true }: { settings?: GameSettings; over?: (before?: ReviewMark) => boolean } = {}) {
  const at = new Date().toISOString(), sameMark = asFirstSeen(), sameSettings = asFirstSeen();
  let replaces = false;
  await dbUpdate<StoredGame>(STORES.games, id, stored => {
    replaces = false;
    if (!stored) return undefined;
    const before = stored.reviewed, another = replacesAnother(before, mark), asBefore = sameMark(before);
    const game = settings && sameSettings(stored.settings) ? { ...stored, settings } : stored;
    if (!over(before) || (another && !asBefore)) return undefined;
    if (before && reviewCovers(before, { ...mark, modules }))
      return !before.search && mark.search ? { ...game, reviewed: { ...before, search: mark.search } } : game;
    replaces = another;
    return { ...game, reviewed: { ...mark, at } };
  });
  if (replaces) makeEarlierRemovalDue();
}

/** What a site gives its store of games: its record's reader, which throws on a record that it cannot read, a game's
 *  id from its record, the result that its record gives (`*`, null or undefined: no result), the game's start from
 *  its record, and the local storage key that names the last game reviewed in this browser. The start is the one that
 *  the game's id and its results' keys name (cache.ts, keyMoves): a set-up start, or a game of several board sizes'
 *  empty board (game.ts, BoardSize). None (null or undefined): the standard start. */
export interface GameSite<R extends { moves: string[] }> {
  parse(text: string): R;
  id(record: R): string | Promise<string>;
  result(record: R): string | null | undefined;
  start(record: R): string | null | undefined;
  lastReviewKey: string;
}

/** A game as the store reads it: a game that a site kept before it had a list of games (Cyanotype's review kept its
 *  record and the time it came) has no version and no id, and its key gives the id. A stored field stays as stored. */
const asStored = (key: string, value: StoredGame): StoredGame =>
  ({ ...value, version: value.version ?? 1, id: value.id ?? key });

/** A stored game as gameStore's readGames gives it: the game with its key in the store (asStored), its record read,
 *  and its start (GameSite, start: null for the standard start). */
export interface ReadGame<R> { game: StoredGame; record: R; start: string | null }

/** A record that the store parsed, with its start and the id of the game that it came with (gameStore's `parsed`). */
interface Parsed<R> { id: string; record: R; start: string | null }

/** A site's store of games. */
export function gameStore<R extends { moves: string[] }>(site: GameSite<R>) {
  /** The id of the last game reviewed in this browser, or null. Storage can be blocked, so a read or a write may fail,
   *  and the Review tab then offers no last review. */
  const lastReview = (): string | null => readLocal(site.lastReviewKey);
  /** Keeps the id of the game a review opened, or forgets it (null). */
  const rememberReview = (id: string | null) => writeLocal(site.lastReviewKey, id);
  /** Stored games, each with its record read and its start (ReadGame). A game whose record or start does not read is
   *  left out: it cannot open. The list and the removal of earlier results (earlierResults.ts, ReadGames) read them
   *  so. */
  const readGames = (entries: [string, unknown][]): ReadGame<R>[] => {
    const now = new Map<string, Parsed<R>>();
    const read = entries.flatMap(([key, value]) => {
      const game = asStored(key, value as StoredGame);
      try { return [readGame(game, now)]; } catch { return []; }
    });
    parsed = now;
    return read;
  };
  /** The records that the last readGames read, parsed, by their whole text, for the page's visit: a list of 500 games
   *  took 170 ms to parse at each opening of the Review tab (abscls-8tl1.120). The key is the text, not the game's id,
   *  so that a record that another tab rewrites parses again. Only the last read's texts stay, and deleteGame takes its
   *  game's out at once, so that a deleted game's record is not held. Its callers share a record: none changes one. */
  let parsed = new Map<string, Parsed<R>>();
  /** A stored game with its record read and its start (ReadGame), from the parsed records where they hold its text.
   *  `keep` takes the parsed record (readGames). Throws on a record that does not read. */
  function readGame(game: StoredGame, keep?: Map<string, Parsed<R>>): ReadGame<R> {
    let read = parsed.get(game.record);
    if (!read) {
      const record = site.parse(game.record);
      read = { id: game.id, record, start: site.start(record) ?? null };
    }
    keep?.set(game.record, read);
    return { game, record: read.record, start: read.start };
  }
  /** Whether a record gives the game's result, as its site reads it (GameSite, result). */
  const hasResult = (record: R) => (site.result(record) ?? "*") !== "*";
  /** Whether the kept game `game` takes the record of the same game brought again, `again`: only when `again` has a
   *  result and the kept record has none (Hedge School's design 04, item 1). A kept record that does not read stays. */
  function takesRecord(game: StoredGame, again: R): boolean {
    if (!hasResult(again)) return false;
    try { return !hasResult(readGame(game).record); } catch { return false; }
  }
  /** Saves a game: its id, and why the browser did not keep it, or null. A game kept already stays as it is, unless it
   *  takes the new record (takesRecord): then its id, the time it came, its review's mark, its settings and its partner
   *  stay. A write of that record that fails is no failure to keep the game, which is kept: the tab's memory then holds
   *  the new record. A game that the browser refused is in the tab's memory (gameTabOnly), and goes to the store when
   *  it is brought again and the store takes it. One transaction reads and writes the game (dbUpdate). */
  async function save(text: string, record: R): Promise<{ id: string; failure: StoreFailure | null }> {
    const id = await site.id(record);
    const game: StoredGame = { version: 1, id, record: text, added: new Date().toISOString() };
    const held = !!gameTabOnly(id);
    let fresh = false;
    const failure = await dbUpdate<StoredGame>(STORES.games, id, existing => {
      fresh = !existing;
      if (!existing) return game;
      return takesRecord(asStored(id, existing), record) ? { ...existing, record: text } : undefined;
    });
    if (!failure && (fresh || held)) void keepStorage(); // the player now has something to lose
    return { id, failure: fresh ? failure : null };
  }
  return {
    lastReview, rememberReview, readGames,

    /** Saves a game. Returns its id, and whether the browser kept it (storage can be blocked or full). A game kept
     *  already stays as it is, or takes this record for its result (save). */
    async saveGame(text: string, record: R): Promise<{ id: string; kept: boolean }> {
      const { id, failure } = await save(text, record);
      return { id, kept: !failure };
    },

    /** Keeps an imported game, as saveGame does. Returns its id, also when the browser refused the game and the tab's
     *  memory holds it (gameTabOnly). Throws a NotKept error that says why the browser did not keep it after a fault,
     *  with the game's id when the tab's memory holds it (`held`): each site's import (game/import.ts) keeps its games
     *  here. */
    async keepGame(text: string, record: R): Promise<string> {
      const { id, failure } = await save(text, record);
      if (!failure) return id;
      const tab = gameTabOnly(id);
      if (tab && !tab.fault) return id;
      throw new NotKept(failure, tab ? id : null);
    },

    /** A stored game, as readGames reads it: its record read and its start (ReadGame). Throws on a record that does
     *  not read. */
    async loadGame(id: string): Promise<ReadGame<R> | undefined> {
      const value = await dbGet<StoredGame>(STORES.games, id);
      return value && readGame(asStored(id, value));
    },

    /** The stored games, newest first, as readGames reads them. */
    async listGames(): Promise<ReadGame<R>[]> {
      return readGames(await dbEntries<StoredGame>(STORES.games))
        .sort((a, b) => b.game.added.localeCompare(a.game.added));
    },

    /** Deletes a game, its variations, and the Review link's pointer to it, for good: the player confirmed it (Hedge
     *  School's design 11). The site's engine's analyses stay: they belong to positions, which other games can share,
     *  and an import of the same game then opens its review from them at once. An earlier engine's, which only the
     *  game's review snapshot read, go at a later start, unless another game needs them (Hedge School's design 20).
     *  The game's record goes first. Throws when the browser does not delete it, and the game then stays whole, with
     *  the changes that the tab's memory holds of it. When only its variations stay behind, the game is gone, and
     *  nothing is thrown: the tab's memory lets their changes go. */
    async deleteGame(id: string) {
      if (!(await dbDelete(STORES.games, id))) throw new Error("the browser did not delete the game");
      for (const [text, read] of parsed) if (read.id === id) parsed.delete(text);
      if (lastReview() === id) rememberReview(null);
      makeEarlierRemovalDue();
      await dbDelete(STORES.branches, id, "drop");
    },
  };
}

/** Keeps a shared review's game in this browser (`keep`: the site's import of the link's game, which returns its id),
 *  with the sender's variations beside the variations that the game may have already (mergeBranches), and the sender's
 *  network and depth with the game (`network`: this site's id of the sender's network, null when it has no such
 *  network). The review is not in the link: the review page searches again. Returns the game's id. */
export async function keepShare(shared: SharedReview, network: string | null,
                                keep: () => Promise<string>): Promise<string> {
  return keepThen(keep, async id => {
    if (shared.branches.length) await addBranches(id, { version: 2, nodes: shared.branches });
    if (network) await setGameSettings(id, { network, visits: shared.visits });
    return id;
  });
}

/** Keeps a game by `keep` (a site's keepGame), then runs `rest` with its id: what a way in keeps with the game. After
 *  a fault whose game the tab's memory holds (NotKept's `held`), `rest` runs for that game too, and the fault is
 *  thrown after it, so that the page says it and opens the game's review whole. */
export async function keepThen<T>(keep: () => Promise<string>, rest: (id: string) => Promise<T>): Promise<T> {
  let fault: NotKept | null = null, id: string;
  try {
    id = await keep();
  } catch (e) {
    if (!(e instanceof NotKept && e.held)) throw e;
    fault = e;
    id = e.held;
  }
  const result = await rest(id);
  if (fault) throw fault;
  return result;
}
