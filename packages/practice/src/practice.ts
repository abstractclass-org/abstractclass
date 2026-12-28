// Practice (Hedge School's design 24): a game against an engine's practice bot in the player's browser, for a game
// whose bot speaks KataGo's GTP. What each site's practice shares: the bot's settings (the visits for each move, the
// variety and the komi), the player's choices and the game in progress, kept in the browser, the GTP commands that set
// the bot, the takeback's reach, the result and the player's outcome. Each site gives its own storage keys, its
// networks, its bot's half-life and its record (Hedge School's src/lib/practice/hedgefund.ts).
import type { BoardSize, Player } from "@abstractclass/analysis/game.ts";
import { inSteps } from "@abstractclass/analysis/settings.ts";
import { gtpText } from "@abstractclass/engine/gtp.ts";
import type { GameResult } from "@abstractclass/analysis/result.ts";
import { resultOfScores } from "@abstractclass/review/game.ts";
import { localKeys, readLocal, readLocalJson, writeLocal } from "@abstractclass/storage/local.ts";
import type { PracticeStop } from "./game.svelte.ts";

/** The visits for each bot move: any whole number from 1 to 8,192 (design 24). The slider's stops are the doublings. */
export const MAX_VISITS = 8192;
export const VISIT_STOPS = Array.from({ length: Math.log2(MAX_VISITS) + 1 }, (_, k) => 2 ** k);
export const DEFAULT_VISITS = 64;
/** Whether the bot takes this number of visits. */
export const visitsTaken = (visits: unknown): visits is number => inSteps(VISIT_STOPS, visits);
/** The slider's stop for a number of visits that the bot takes: the doubling at or below it. */
export const visitsStop = (visits: number) => 31 - Math.clz32(visits);

/** Variety, the move temperature (KataGo's chosen-move temperature): at the game's start, halved every half-life of
 *  moves (the site's own), down to the floor. Low is KataGo's default. Medium and High are Hedge School's (design 24). */
export const VARIETY = {
  low: { early: 0.5, floor: 0.1 },
  medium: { early: 0.8, floor: 0.3 },
  high: { early: 1.0, floor: 0.6 },
} as const;
export type Variety = keyof typeof VARIETY;
export const VARIETY_NAME: Record<Variety, string> = { low: "Low", medium: "Medium", high: "High" };
/** What each variety does, for the settings card. */
export const VARIETY_HELP: Record<Variety, string> = {
  low: "Plays its best move almost always.",
  medium: "Plays other good moves more often, most of all early in the game.",
  high: "Often plays a move other than its best.",
};

/** The komi (Hedge School's design 24): a starting score, as the engine counts it. The card sets it from the player's
 *  side, any whole number of points from −3,000 to 3,000, its slider by steps of 50. One range for both games: their
 *  self-play trains komi out to ±3,000, and people's margins are of the same size in both. */
export const MAX_KOMI = 3000;
export const KOMI_STEP = 50;
/** How a game's komi works on the card and in the choices (Hedge School's design 24, "Where it is"). None given:
 *  HEAD_START, Enclosure's and Blueprints'. */
export interface KomiRule {
  largest: number; // the largest komi, either way
  grain: number; // each komi is a whole number of it: 1, or 0.5 for a komi in halves
  step: number; // the slider's step
  // Whose points the card sets: the player's head start, on whichever side the player is, or the second player's, as
  // the engine counts them
  whose: "player" | "second";
  what: string; // what a komi is, before `help` on the card
  help(komi: number, bot: string): string; // what this komi does. `bot`: the bot's name, at a sentence's start
  ends(bot: string): [string, string]; // the words at the slider's two ends: below 0, and above
  typed: string; // what to type, before the range: "Type a whole number"
}
/** Whether the card takes this komi. */
export const komiTaken = (komi: unknown, rule: KomiRule = HEAD_START): komi is number =>
  typeof komi === "number" && Number.isInteger(komi / rule.grain) && Math.abs(komi) <= rule.largest;
/** A komi turned from the card's side to the engine's, or back: the engine's komi is Red's starting score, so the
 *  player's head start is it for Red, and its negative for Blue. A komi of the second player's is the engine's. */
export const komiSide = (komi: number, human: Player, rule: KomiRule = HEAD_START) =>
  (human === 1 || rule.whose === "second" ? komi : -komi) || 0;
/** What a komi does, from the player's side (`points` ahead: below 0, the bot's head start). */
export function komiHelp(points: number, bot = "The bot"): string {
  const ahead = (n: number) => `${Math.abs(n).toLocaleString("en")} ${Math.abs(n) === 1 ? "point" : "points"} ahead`;
  return points > 0 ? `You start ${ahead(points)}.` : points < 0 ? `${bot} starts ${ahead(points)}.`
    : "Neither side starts ahead, as in a game online.";
}
/** The komi of a game that gives no rule of its own: the player's head start in whole points. */
export const HEAD_START: KomiRule = {
  largest: MAX_KOMI, grain: 1, step: KOMI_STEP, whose: "player", what: "Points that one side has before the first move.",
  help: komiHelp, ends: bot => [`${bot} ahead`, "You ahead"], typed: "Type a whole number",
};

/** What Practice needs of a game with several board sizes, or with a komi of its own. None given: the game has one
 *  board, whose standard start is written as no start, and the komi is HEAD_START. */
export interface PracticeRules {
  sizes?: readonly BoardSize[]; // the sizes that the card offers, the one that it has first in front
  komi?(start: string | null): KomiRule; // the komi's rule at a start, as a size has its own range
}
/** The komi's rule at a start (null: the standard start). */
export const komiRule = (rules: PracticeRules | undefined, start: string | null): KomiRule => rules?.komi?.(start) ?? HEAD_START;
/** A game's komi in words, as the card gives it: "You start 300 points ahead." Empty at komi 0. */
export function komiLine(k: Pick<KeptPractice, "komi" | "human" | "start">, bot = "The bot", rules?: PracticeRules): string {
  const rule = komiRule(rules, k.start ?? null);
  return k.komi ? rule.help(komiSide(k.komi, k.human, rule), bot) : "";
}
/** The size whose empty board is this start: a standard start, though the game writes it. None: a set-up start, or no
 *  start written. */
export const sizeOfStart = (rules: PracticeRules | undefined, start: string | null | undefined): BoardSize | undefined =>
  rules?.sizes?.find(size => size.start === start);
/** Whether a start is a set-up start: one is written, and it is no size's empty board. */
export const isSetUpStart = (rules: PracticeRules | undefined, start: string | null | undefined): start is string =>
  !!start && !sizeOfStart(rules, start);

/** The bot's settings for a game, fixed for it. */
export interface BotSettings { network: string; visits: number; variety: Variety }

/** The player's choices on the Practice page, kept in this browser for the next game: the bot's settings, the komi from
 *  the player's side (the points that the player starts ahead; KomiRule), the side, the player's name for the record,
 *  and the board's size by its name, in a game with sizes. */
export interface PracticeChoices {
  bot: BotSettings; komi: number; side: "blue" | "red" | "random"; name: string; size?: string;
}

/** The player's choices, kept under a site's key. `network` is the site's first network, and `offers` says whether the
 *  site still offers a kept one: a choice of a network that it no longer offers takes the first. A size that the game
 *  (`rules`) does not have takes the first too, and a komi outside its size's range takes 0. */
export function choicesStore(key: string, network: string, offers: (id: string | undefined) => boolean, rules?: PracticeRules) {
  const sized = (size: BoardSize | undefined) => (size ? { size: size.name } : {});
  const defaults = (): PracticeChoices =>
    ({ bot: { network, visits: DEFAULT_VISITS, variety: "low" }, komi: 0, side: "random", name: "", ...sized(rules?.sizes?.[0]) });
  function load(): PracticeChoices {
    const d = defaults(), kept = readLocalJson<Partial<PracticeChoices>>(key);
    const bot = kept?.bot, size = rules?.sizes?.find(s => s.name === kept?.size) ?? rules?.sizes?.[0];
    return {
      bot: {
        network: offers(bot?.network) ? bot!.network : d.bot.network,
        visits: visitsTaken(bot?.visits) ? bot.visits : d.bot.visits,
        variety: bot?.variety && bot.variety in VARIETY ? bot.variety : d.bot.variety,
      },
      komi: komiTaken(kept?.komi, komiRule(rules, size?.start ?? null)) ? kept.komi : d.komi,
      side: kept?.side === "blue" || kept?.side === "red" ? kept.side : d.side,
      name: typeof kept?.name === "string" ? kept.name.slice(0, 40) : d.name,
      ...sized(size),
    };
  }
  const save = (c: PracticeChoices) => writeLocal(key, JSON.stringify(c));
  return { defaults, load, save };
}

/** Practice's own display settings (Hedge School's design 24, item 12): the points bar on or off, its direction (`bar`:
 *  horizontal above the board; `gauge`: upright beside it), and the area's second lane, which only a game with areas
 *  offers (Enclosure). Both sites keep the same values, each under its own key. */
export interface ScoreDisplay { bar: boolean; area: boolean; form: "bar" | "gauge" }

/** Each setting's name in the features that the page counts (Hedge School's design 17). */
export const SCORE_FEATURES = [["bar", "practice bar"], ["area", "practice area"], ["form", "practice direction"]] as const;

/** The points bar's settings, kept under a site's key: at first the bar is on and horizontal, with no area. `area`
 *  says whether the game offers the area's lane: without it, the area stays off. */
export function scoreStore(key: string, area: boolean) {
  function load(): ScoreDisplay {
    const kept = readLocalJson<Partial<ScoreDisplay>>(key);
    return { bar: kept?.bar ?? true, area: area && (kept?.area ?? false), form: kept?.form === "gauge" ? "gauge" : "bar" };
  }
  const save = (s: ScoreDisplay) => writeLocal(key, JSON.stringify(s));
  return { load, save };
}

/** Whether the points bar shows upright beside the board. */
export const upright = (s: ScoreDisplay) => s.bar && s.form === "gauge";

/** The room left of the board that the upright bar takes: the bar (1rem), the area's lane with its gap (0.5rem), and
 *  the gap to the board (0.375rem), as `ShareBar` draws them. None for a bar above the board, or none. */
export const gaugeWidth = (s: ScoreDisplay) => (!upright(s) ? "0px" : s.area ? "1.875rem" : "1.375rem");

/** The points bar's words: the two players' names, what the bar counts, and a number's form. */
export interface ScoreWords { names: readonly [string, string]; unit: string; format(points: number): string }
/** The words of a game that gives none of its own. */
export const POINTS: ScoreWords = { names: ["Blue", "Red"], unit: "Points", format: n => String(Math.round(n)) };
/** The points bar's title: each player's points, and with the area's lane, each player's area. */
export function scoreTitle(scores: readonly [number, number], areas: readonly [number, number] | null, words: ScoreWords = POINTS): string {
  const each = ([first, second]: readonly [number, number]) =>
    `${words.names[0]} ${words.format(first)}, ${words.names[1]} ${words.format(second)}`;
  return `${words.unit}: ${each(scores)}${areas ? `. Area: ${each(areas)}` : ""}`;
}

/** A takeback: the moves played before it, and the moves that it undid, last first as they were undone. */
export interface Takeback { at: number; undone: string[] }

/** The game in progress, kept in this browser: its moves and settings, not the bot's state. A new build continues it
 *  from its moves alone (design 24). `human` is the player's side, and `builds` the engine builds that played it, in
 *  order. The counts that the game's end reports (design 17) are kept with it, across visits: its takebacks, and the
 *  bot's turns and their time. `Form` names where the bot ran, as the site's bot names it. */
export interface KeptPractice<Form extends string = string> {
  version: 1;
  bot: BotSettings;
  human: Player;
  name: string;
  seed: number;
  moves: string[];
  builds: string[];
  started: string; // ISO date and time
  start?: string; // a set-up start, in the game's position notation (the Analysis board's Play)
  komi?: number; // the engine's komi, Red's starting score (below 0, Blue's): the record's Komi tag. None: 0
  brought?: number; // the moves that came with a record: the game's start, not played against the bot
  takebacks?: number;
  botTurns?: number;
  botMs?: number;
  // What a stored game holds (Hedge School's design 25): the game's own random id, where the bot ran (null: in no
  // form), each takeback, and each move's time (the player's thinking time, or the bot's search), null where it is not
  // known.
  id?: string;
  form?: Form | null;
  undone?: Takeback[];
  ms?: (number | null)[];
  // The random id of the game as one tab plays it: two tabs with the same game have two (runOf). A game set aside goes
  // to the site under it (send.ts, storedGame)
  run?: string;
}

/** The browser's store of the game in progress, as a game and its page use it (keptStore). `keep` answers whether the
 *  browser has it so: a full store, or one that is blocked, refuses a write. */
export interface KeptStore<K extends KeptPractice = KeptPractice> {
  load(): K | null;
  keep(kept: K | null): boolean;
  sides: SideCopies<K>;
}

/** The side copies: games under way in other tabs, or left by a tab that closed, while the browser's place for the game
 *  in progress has the game played last (takePlace), and a last game whose save is slow (PracticePage's lastSaved). Each
 *  is under its own key, by its run (runOf), so that two tabs that write at one moment do not write over each other's. */
export interface SideCopies<K extends KeptPractice = KeptPractice> {
  all(): K[];
  put(kept: K): boolean; // whether the browser took it
  drop(run: string): void;
}

/** Which tab's game a copy is. A game that an earlier build kept has no `run`. */
export const runOf = (kept: KeptPractice): string => kept.run ?? kept.id ?? kept.started;

/** Whether `copy`, the game in progress that the browser holds, is `game` at its moves now or at earlier ones. The
 *  browser can refuse a write (a full store): its copy then stays at the moves before it, and after a takeback it has
 *  the moves taken back. A copy with a move or a takeback more than `game` had is another tab's, which went on with the
 *  same game. The time that a game started identifies it: it has no id until its bot is ready. */
export function isCopyOf(copy: KeptPractice, game: KeptPractice): boolean {
  const takebacks = game.undone ?? [], had = copy.undone?.length ?? 0;
  if (copy.started !== game.started || had > takebacks.length) return false;
  let moves = game.moves; // then the moves before each takeback that the copy does not have, the last takeback first
  for (const { at, undone } of takebacks.slice(had).reverse())
    moves = [...moves.slice(0, at - undone.length), ...[...undone].reverse()];
  return copy.moves.every((move, i) => move === moves[i]);
}

/** The browser holds `by` in the place of its copy of `game`. Another game there, or another tab's, stays. */
export function replaceCopy<K extends KeptPractice>(store: KeptStore<K>, game: K, by: K | null) {
  const now = store.load();
  if (now && isCopyOf(now, game)) store.keep(by);
}

/** The game with moves that has the place of the game in progress, when it is not a copy of `game`, else null. A game
 *  with no moves has nothing to lose. */
export function otherInPlace<K extends KeptPractice>(store: KeptStore<K>, game: K): K | null {
  const now = store.load();
  return now?.moves.length && !isCopyOf(now, game) ? now : null;
}

/** Keeps `game` as the game in progress: the game played last has the place (design 24, item 9). Another game there goes
 *  to a side copy first. When the browser refuses that copy, the other game keeps the place, and `game` is not kept until
 *  its next write, as after any refused write. */
export function takePlace<K extends KeptPractice>(store: KeptStore<K>, game: K) {
  const other = otherInPlace(store, game);
  if (other && !store.sides.put(other)) return;
  if (store.keep(game)) dropSides(store, game);
  else if (other) store.sides.drop(runOf(other)); // it still has the place
}

/** The side copies of `game` go: its tab's, and another tab's at moves that `game` has, or had before a takeback. One
 *  game open in two tabs that go different ways has two: the other tab's stays. */
export function dropSides<K extends KeptPractice>({ sides }: KeptStore<K>, game: K) {
  for (const side of sides.all()) if (runOf(side) === runOf(game) || isCopyOf(side, game)) sides.drop(runOf(side));
}

/** A game's start brought to Practice (design 24, item 4): a set-up start in the game's notation (null: the standard
 *  start), and the moves of a record from it. The moves are the game's start: they were not played against the bot. In a
 *  game with sizes, `start` is never null: a record from a standard start gives its size's empty board. With null, its
 *  moves would go on the board of the size chosen. */
export interface Brought { start: string | null; moves: string[] }

/** Where a game began, as design 17's `practice_start` counts it (`practice_from`): a new game from the standard start,
 *  from the Analysis board's position (a record's moves), or from its set-up start; or a game kept and resumed. */
export type PracticeFrom = "new" | "analysis_board" | "set_up_start" | "resumed";

/** A new game's `practice_from`, by the start brought (none: the standard start). A size's empty board is a standard
 *  start too. */
export function practiceFrom(brought: Brought | null, rules?: PracticeRules): PracticeFrom {
  if (!brought) return "new";
  if (isSetUpStart(rules, brought.start)) return "set_up_start";
  return brought.start && !brought.moves.length ? "new" : "analysis_board";
}

/** Practice's address from a position, as the Analysis board's "Play the bot from here" opens it (design 24, item 4):
 *  the board's set-up start when it has one (`position`), and the moves from the start to the position on screen, as
 *  a record (`record`). In a game with sizes (`rules`), a size's empty board goes by the size's name (`size`). */
export function practiceHref(start: string | null | undefined, moves: readonly string[], rules?: PracticeRules): string {
  const size = sizeOfStart(rules, start);
  const p = new URLSearchParams({ ...(size ? { size: size.name } : start ? { position: start } : {}),
                                  ...(moves.length ? { record: moves.join(" ") } : {}) });
  return p.size ? `/practice#${p}` : "/practice";
}

/** The settings card's line on a start brought: from a set-up start, after a record's moves, or both. `word` is the
 *  game's word for a move, singular then plural ("edge", "edges"). A size's empty board (`rules`) is no set-up start:
 *  the line then tells the record's moves alone, so a page gives it no such board without moves. */
export function broughtLine(brought: Brought, word: readonly [string, string], rules?: PracticeRules): string {
  const n = brought.moves.length, moves = `${n} ${n === 1 ? word[0] : word[1]}`;
  if (!isSetUpStart(rules, brought.start)) return `The game starts after the record's ${moves}.`;
  return `The game uses the set-up start from the Analysis board.${n ? ` It starts after the record's ${moves}.` : ""}`;
}

/** The start that the next game keeps: the one brought, or in a game with sizes (`rules`) the chosen size's empty board.
 *  Null: the standard start of a game with one board. */
export const nextStart = (choices: Pick<PracticeChoices, "size">, brought: Brought | null, rules?: PracticeRules): string | null =>
  brought?.start ?? rules?.sizes?.find(size => size.name === choices.size)?.start ?? null;

/** A new game with the player's choices: the side picked (Random by `random`), the bot's settings, the name, and the
 *  card's komi, the player's head start, as the engine's (Red's starting score). From a start brought, the game keeps
 *  the set-up start and the record's moves, and counts those moves as its start (`brought`): a takeback stops there. A
 *  game with sizes (`rules`) keeps its start always (nextStart). */
export function newPractice<Form extends string = string>(choices: PracticeChoices, brought: Brought | null,
                                                          random: () => number = Math.random,
                                                          rules?: PracticeRules): KeptPractice<Form> {
  const side = choices.side, human: Player = side === "blue" ? 0 : side === "red" ? 1 : random() < 0.5 ? 0 : 1;
  const start = nextStart(choices, brought, rules);
  return {
    version: 1, bot: { ...choices.bot }, human, name: choices.name.trim(), seed: Math.floor(random() * 2 ** 31),
    ...(choices.komi ? { komi: komiSide(choices.komi, human, komiRule(rules, start)) } : {}),
    moves: brought ? [...brought.moves] : [], builds: [], started: new Date().toISOString(),
    ...(start ? { start } : {}), ...(brought?.moves.length ? { brought: brought.moves.length } : {}),
  };
}

/** The game in progress, kept under a site's key. `rules` checks its komi, at its start, and the store gives them to
 *  the page (PracticePage.gameRules). */
export function keptStore<Form extends string = string>(key: string, rules?: PracticeRules) {
  const sideKey = (run: string) => `${key}:side:${run}`;
  function read(from: string): KeptPractice<Form> | null {
    const k = readLocalJson<KeptPractice<Form>>(from);
    return k && k.version === 1 && Array.isArray(k.moves) && (k.human === 0 || k.human === 1) && visitsTaken(k.bot?.visits) &&
      (k.komi === undefined || komiTaken(k.komi, komiRule(rules, k.start ?? null))) ? k : null;
  }
  function write(to: string, k: KeptPractice<Form> | null): boolean {
    const text = k && JSON.stringify(k);
    writeLocal(to, text);
    return readLocal(to) === text;
  }
  const sides: SideCopies<KeptPractice<Form>> = {
    all: () => localKeys(sideKey("")).flatMap(from => read(from) ?? []),
    put: k => write(sideKey(runOf(k)), k),
    drop: run => writeLocal(sideKey(run), null),
  };
  return { load: () => read(key), keep: (k: KeptPractice<Form> | null) => write(key, k), sides, rules };
}

/** The bot's side in GTP's colours: `b` is Blue, the first player, and `w` is Red. */
export const gtpColor = (p: Player) => (p === 0 ? "b" : "w");

/** The GTP commands that give the bot a game's settings: the visits, the variety's temperatures, halved every
 *  `halflife` moves, and the game's komi (the engine's, Red's starting score). A game at komi 0 sends no `komi`: the
 *  bot's own is 0, so the game plays as before the komi. The bot keeps it through `clear_board` and a new start. */
export function settingsCommands(bot: BotSettings, halflife: number, komi = 0): string[] {
  const v = VARIETY[bot.variety];
  return [`kata-set-param maxVisits ${bot.visits}`, `kata-set-param chosenMoveTemperatureEarly ${v.early}`,
          `kata-set-param chosenMoveTemperature ${v.floor}`, `kata-set-param chosenMoveTemperatureHalflife ${halflife}`,
          ...(komi ? [`komi ${komi}`] : [])];
}

/** The status line of a game that stopped (PracticeStop, the page's line), in strict Simplified Technical English, with
 *  the site's name for its bot (`bot`): what failed, then what the player can do. The error's message is the code's: it
 *  goes into the error report only. A new game has a new bot's worker, and a page loaded again has new workers and
 *  resumes the game in progress from its moves kept. So:
 *  - a fault of the bot at a command (refused, threw) can come from the game's position: a new game, as a resumed game
 *    comes back to that position.
 *  - a bot that did not start, or whose worker failed as a whole (crashed: out of memory, or a script that did not
 *    load), needs the page again. Its move was not kept, and the game resumes.
 *  - a fault of the page (its rules engine, which each game of the page shares, or the site's code) needs the page
 *    again, after Abort: the move that failed can be in the moves kept, and a resumed game would fail on it again.
 *  Null for a line that is not a stop. */
export function stoppedLine(line: string, bot: string): string | null {
  const words: Record<PracticeStop, string> = {
    unstarted: `${bot} did not start. Load the page again.`,
    refused: `${bot} cannot continue this game. Abort the game. Then start a new game.`,
    threw: `${bot} has an error. Abort the game. Then start a new game.`,
    crashed: `${bot} stopped. Load the page again.`,
    page: "The page has an error. Abort the game. Then load the page again.",
  };
  return Object.hasOwn(words, line) ? words[line as PracticeStop] : null;
}

/** What the page could not do with the last game (PracticePage.unmade):
 *  - `unmade`: the page could not make it.
 *  - `fault`, `unread` and `unkept`: the page could not set it aside for the next one, so the browser still has it as
 *    the game in progress. The page failed (its rules engine, or the site's code), the rules or the site cannot read
 *    the game, or neither the browser nor this tab could hold it in Your games.
 *  - `unsaved`: the site's code failed in the save of its end. The browser still has it as the game in progress, and
 *    the next game sets it aside first. */
export type Unmade = "unmade" | "fault" | "unread" | "unkept" | "unsaved";

/** The line for each, on the settings card (PracticeNotice.svelte) and for `unsaved` at the game's end too
 *  (GameEnd.svelte). Text that a player follows: strict Simplified Technical English. "Your last game" is NotKeptLine's
 *  name for it, as it can be a game in progress, another tab's or one that ended.
 *  - `unmade`: a page loaded again resumes the game kept, so when that game is the cause, the page fails on it again. A
 *    new game sets it aside or replaces it, and the card says so first when it cannot set it aside.
 *  - The three of a game not set aside say that the player can lose it: the side pressed again tries once more, and then
 *    the new game replaces it. A page loaded again has a new rules engine and resumes the game. That does not help a
 *    game that the rules cannot read. After a fault it can fail again, so the line says "try".
 *  - `unkept` comes under NotKeptLine, which says that the game is not in Your games, and why. */
export const UNMADE_LINES: Record<Unmade, string> = {
  unmade: "The page has an error. Start a new game.",
  fault: "The page has an error. Your last game is not in Your games. To try to open that game again, load the page again. "
    + "If you start a new game, you can lose that game.",
  unread: "The page cannot read your last game. That game is not in Your games. If you start a new game, you lose that game.",
  unkept: "To open that game again, load the page again. If you start a new game, you can lose that game.",
  unsaved: "The page has an error. Your last game is not in Your games. When you start a new game, the page tries again to "
    + "put your last game into Your games.",
};
/** Whether each line says that a new game can lose the last game: only after such a line does the side pressed again
 *  replace a game that the page cannot set aside (PracticePage, tellUnmade). */
export const WARNS_OF_LOSS: Record<Unmade, boolean> = { unmade: false, fault: true, unread: true, unkept: true, unsaved: false };

/** A GTP response's text: `= TEXT` gives TEXT. Throws on `? ERROR`, with the bot's message (the engine package's
 *  gtpText reads the response). */
export function gtpAnswer(response: string): string {
  return gtpText(response, r => new Error(r.startsWith("?") ? r.slice(1).trim() : `not a GTP response: ${r}`));
}

/** A network on the settings card: its name, and its download's size in megabytes (`mb`, the engine's `megabytes`):
 *  "HedgeFund 0.2 Lite (6.5 MB)". A no-break space keeps the size's number with its unit where the name wraps. */
export const networkLabel = (name: string, mb: string): string => `${name} (${mb}\u00a0MB)`;

/** The bot's name in a record and on the board, from its network's name: "HedgeFund 0.2 Lite, 64 visits, Low
 *  variety". */
export const botLabel = (network: string, bot: BotSettings) =>
  `${network}, ${bot.visits} ${bot.visits === 1 ? "visit" : "visits"}, ${VARIETY_NAME[bot.variety]} variety`;

/** A site's names in a practice game's record: the record's event (the review knows a practice game by it, design 17),
 *  the site, the bot as the board names it (botLabel's form) and its network's name. */
export interface RecordNames { event: string; site: string; bot: string; network: string }

/** A practice game's record tags before its start's (design 24): the event, the site, the date that it started, both
 *  sides named (the player "You" without a name), and the bot in full: its network, visits, variety and engine
 *  builds. */
export function practiceTags(k: KeptPractice, names: RecordNames): Record<string, string> {
  const human = k.name.trim() || "You";
  const date = new Date(k.started), two = (n: number) => String(n).padStart(2, "0");
  return {
    Event: names.event, Site: names.site, Date: `${date.getFullYear()}.${two(date.getMonth() + 1)}.${two(date.getDate())}`,
    Blue: k.human === 0 ? human : names.bot, Red: k.human === 1 ? human : names.bot,
    Bot: `${names.network} (${k.bot.network}), ${k.bot.visits} ${k.bot.visits === 1 ? "visit" : "visits"} a move, ` +
         `${VARIETY_NAME[k.bot.variety]} variety, ` +
         `engine ${k.builds.join(", then ")}`,
  };
}

/** A practice record's turns: a turn is the moves of one player in a row (`movers`, by move), numbered from the start's
 *  own turn (`first`), with `N...` when the start is at a turn's second move. */
export function practiceTurns(movers: readonly Player[], first: { turn: number; first: boolean }) {
  const turns: { number: number; moves: number; second?: boolean }[] = [];
  movers.forEach((p, i) => {
    if (i > 0 && p === movers[i - 1]) turns[turns.length - 1].moves++;
    else turns.push({ number: first.turn + turns.length, moves: 1, ...(i === 0 && !first.first ? { second: true } : {}) });
  });
  return turns;
}

/** How many moves a takeback undoes (design 24): the bot's turn after the player's last turn, then that turn, whole,
 *  as Lichess undoes the player's move and the reply. `movers` is the player of each move. None before the player's
 *  first move. The first `brought` moves came with the game's start (design 24, item 4): a takeback stops at them. */
export function takebackCount(movers: readonly Player[], human: Player, brought = 0): number {
  let k = movers.length;
  while (k > brought && movers[k - 1] !== human) k--;
  const end = k;
  while (k > brought && movers[k - 1] === human) k--;
  return end === brought ? 0 : movers.length - k;
}

/** A turn in the move list: its player, and its moves, each with its text and its position's index. */
export interface Turn { player: Player; moves: { text: string; at: number }[] }

/** The move list's turns: the moves of one player in a row, each with its text (`text`) and the index of the position
 *  after it. */
export function turnsOf<M extends { player: Player }>(played: readonly M[], text: (move: M) => string): Turn[] {
  const out: Turn[] = [];
  played.forEach((m, i) => {
    const t = out.at(-1), move = { text: text(m), at: i + 1 };
    if (t && t.player === m.player) t.moves.push(move);
    else out.push({ player: m.player, moves: [move] });
  });
  return out;
}

/** The result when the player resigns: the bot's win, as Hedge School's records write a resignation (`r+R` when Red
 *  wins). */
export const resignResult = (human: Player) => (human === 0 ? "r+R" : "b+R");

/** The result of a game that the rules ended, from its scores (Blue's, then Red's): `b+12.5`, `r+3`, or `0`, by the
 *  one rule for a draw, with the margin to six decimals (resultOfScores, in the analysis package's result.ts). */
export function scoreResult(scores: [number, number]): string {
  const { winner, margin } = resultOfScores(scores);
  return winner === null ? "0" : `${winner === 0 ? "b" : "r"}+${margin}`;
}

export type PracticeOutcome = "won" | "lost" | "draw" | "resigned" | "aborted";

/** The player's outcome of a game that the rules ended, or of a resignation: by the game's own result where it has one
 *  (`result`: Tak's road), else from the scores (Blue's, then Red's) by the one rule for a draw (resultOfScores, in the
 *  analysis package's result.ts). */
export function practiceOutcome(scores: readonly [number, number], human: Player, resigned: boolean, result?: GameResult): PracticeOutcome {
  const { winner } = result ?? resultOfScores(scores);
  return resigned ? "resigned" : winner === null ? "draw" : winner === human ? "won" : "lost";
}
