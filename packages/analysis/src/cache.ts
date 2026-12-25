// Analyses kept in the browser (@abstractclass/storage/db.ts), so that a review opened again needs no search. The
// engine is reproducible (the same request and search give the same reply), so a stored result equals a fresh one. The
// key names the engine's search (request 17: the first build that searched as this one does, so that a release that
// keeps the search keeps the results), the network's SHA-256, the position (its moves) and the visits. Results stay in
// memory too, so the cache works when storage does not.
import { STORES, dbDeleteWhere, dbGetMany, dbKeys, dbPut, dbPutMany } from "@abstractclass/storage/db.ts";
import { readLocal, writeLocal } from "@abstractclass/storage/local.ts";
import { PositionNumbers } from "./positionNumbers.ts";

/** The results of one kind: a key's part before the moves (a shape, a search, a network and its visits, or their added
 *  maps), and every result put or read under it in this visit, by the positions' numbers. Undefined is a position read
 *  and not found, which is read again only after a put or a file's load (cachePutFile). A position's reads try 24 kinds
 *  (depthKinds), and a game can have 6,000 moves, so nothing here holds a key: its text is made only to read the store
 *  (toRead) or to answer a key found (warmCache). */
interface Kind { prefix: string; results: Map<number, unknown> }
const kinds = new Map<string, Kind>();
const positions = new PositionNumbers();
function kindOf(prefix: string): Kind {
  let kind = kinds.get(prefix);
  if (!kind) kinds.set(prefix, (kind = { prefix, results: new Map() }));
  return kind;
}
/** A key's part before the moves: the shape, the search, the network and the visits, with MAP_PREFIX for an added map. */
const PREFIX = /^(?:map\|)?(?:[^|]*\|){4}/;

export async function cachePut(key: string, value: unknown): Promise<void> {
  const prefix = PREFIX.exec(key)?.[0];
  const hold = () => {
    if (prefix === undefined) return; // a key of another form is stored alone: no read here asks for one
    const moves = key.slice(prefix.length);
    kindOf(prefix).results.set(positions.of(moves ? moves.split(" ") : []), value);
  };
  hold();
  // Again after a refusal: a file's load can have emptied the memory meanwhile (cachePutFile), and a read before the
  // refusal's end then noted the result as not stored
  if (!(await dbPut(STORES.analysis, key, value))) hold();
}
/** Puts the results of a loaded file in the store, and answers how many the browser kept (dbPutMany). The memory then
 *  forgets every result and every position noted as not stored: the page can stay open over a load (the Review tab
 *  opens an analysis file's board with no new load of the page), and its next reads must find the file's results, as a
 *  new load of the page finds them. They find the results that the browser refused too, in the tab's memory (db.ts). */
export async function cachePutFile(entries: [string, unknown][]): Promise<number> {
  const kept = await dbPutMany(STORES.analysis, entries);
  kinds.clear();
  return kept;
}

// The stored shape's version, which the site writes. A new shape only for a change of meaning, so that an older
// result is not misread, and the site's next start removes the ones that no reader reads (removeOlderShapes). Never
// for a field added: a reader checks whether an added field is there, as it must for the results stored before it.
// 2: a candidate's visits are KataGo's edgeVisits, no longer its child node's visits. 3: a candidate has its line
// (KataGo's pv). 4: and the visits through each edge of its line (pvEdgeVisits). 5: and the network's prior for it, for
// the position's complexity. A result of 5 can also have the ownership of each point, for the area map (Hedge School's
// design 30).
export const SHAPE = 5;
/** The shapes that the readers read, the oldest first: SHAPE, and 6, which development builds of the area map wrote
 *  before the rule above, for results of 5 with the ownership (Hedge School's design 30). A result of 6 is read as one
 *  of 5, kept, and never searched again or removed. A file holds it as one of 5 (atShape). */
export const READ_SHAPES = [SHAPE, 6];
/** Whether the readers read a result of this shape. */
export const readable = (shape: number) => READ_SHAPES.includes(shape);
/** Results as a file that this site writes holds them: each one that the readers read under its key of SHAPE, so that a
 *  reader of SHAPE alone, the site before the area map, reads them all (Hedge School's design 13 and 30). Of a result
 *  of 6 and one of 5 as deep, the one of 6, which has the ownership. */
export function atShape(entries: [string, unknown][]): [string, unknown][] {
  const out = new Map<string, unknown>();
  const ofShape = ([key]: [string, unknown]) => readAnalysisKey(key).shape === SHAPE;
  for (const [key, value] of [...entries.filter(ofShape), ...entries.filter(e => !ofShape(e))])
    out.set(key.replace(/^\d+\|/, `${SHAPE}|`), value);
  return [...out];
}

/** The moves part of a key for moves from `start`, a set-up position (design 21), at `komi` (Hedge School's design
 *  24): the start first, as one word with `_` for its spaces after `@`, then a nonzero komi as the word `komi=K`, so
 *  that a key's position and its parent read as they do from the standard start. The engine's own cache keeps the
 *  evaluations at a nonzero komi apart in the same way. From the standard start at komi 0, the moves alone. */
export const keyMoves = (start: string | null, moves: string[], komi = 0) =>
  [...(start ? [`@${start.replaceAll(" ", "_")}`] : []), ...(komi ? [`komi=${komi}`] : []), ...moves];
/** The moves part of each position's key on a game's line from its `start`, at `komi`: the start, then after each
 *  move. A reviewed game starts from the standard start (null), or a game of several board sizes from its size's
 *  empty board (game.ts, BoardSize), so that its keys name the size. */
export const lineKeyMoves = (moves: string[], komi = 0, start: string | null = null) =>
  Array.from({ length: moves.length + 1 }, (_, i) => keyMoves(start, moves.slice(0, i), komi));
/** The moves part of the key of a position's parent, from the moves part of its key: the key without its last move.
 *  Null at a start, the standard start ("") or a key of a set-up start's word and the komi's alone (keyMoves), which no
 *  move leads to. */
export function parentKeyMoves(moves: string): string | null {
  const last = moves.lastIndexOf(" "), word = moves.slice(last + 1);
  return !moves || word.startsWith("@") || word.startsWith("komi=") ? null : moves.slice(0, Math.max(last, 0));
}
export const analysisKey = (search: string, model: string, moves: string[], visits: number, shape = SHAPE) =>
  keyPrefix(search, model, visits, shape) + moves.join(" ");
/** analysisKey's part before the moves. */
const keyPrefix = (search: string, model: string, visits: number, shape: number) => `${shape}|${search}|${model}|${visits}|`;
/** A stored analysis's key read back: the shape, the search, the network's SHA-256, the visits and the position's
 *  moves, and whether it is an added map's (mapKey). A result kept before request 17 names its build there: the first
 *  build of a search is the search's name. */
export function readAnalysisKey(key: string) {
  const map = key.startsWith(MAP_PREFIX);
  const [shape, search, model, visits, ...rest] = (map ? key.slice(MAP_PREFIX.length) : key).split("|");
  return { shape: Number(shape), search, model, visits: Number(visits), moves: rest.join("|"), map };
}
/** Whether a text has the form of a stored analysis's key, a result's or an added map's: a file's results are checked
 *  by it. */
export const isAnalysisKey = (key: string) => /^(map\|)?\d+\|[^|]*\|[0-9a-f]+\|\d+\|/.test(key);
/** Whether a stored key is a result that no reader reads: of an older shape, or of the form before the shape (the
 *  build, the network, the visits and the moves). A newer shape's result is not: a tab of a later release wrote it, or
 *  the area map's first builds (READ_SHAPES). */
export const isOlderShape = (key: string) => !isAnalysisKey(key) || readAnalysisKey(key).shape < SHAPE;
/** Whether the removal of older shapes is due: the browser's mark (the shape it last removed the older ones for) is
 *  older than SHAPE, absent, or not a number. */
export function removalDue(mark: string | null): boolean {
  const shape = Number(mark);
  return Number.isNaN(shape) || shape < SHAPE;
}
/** The browser's mark of the removal of older shapes: the shape that it last ran for. */
export const SHAPE_MARK = "learn-enclosure:analysis-shape:1";

/** Removes the stored results of older shapes (isOlderShape), at the site's first start after a change of SHAPE: a
 *  start with the same shape reads the mark alone. The results of the shapes that the readers read stay, of every
 *  engine and network: a review snapshot reads an earlier engine's (design 20). The mark follows the removal, so a removal
 *  that fails runs again at the next start. */
async function removeOlderShapes(): Promise<void> {
  if (!removalDue(readLocal(SHAPE_MARK))) return;
  if (await dbDeleteWhere(STORES.analysis, isOlderShape)) writeLocal(SHAPE_MARK, String(SHAPE));
}

// The removal of an earlier engine's results, and of an earlier network file's, that no stored game needs any more
// (earlierResults.ts, Hedge School's design 20). The browser's mark keeps the site's engine files (engineFiles) that the
// last removal ran for. A release that changes them, and a change of what the games need, make it due: a start with
// nothing changed reads the mark alone.
/** The browser's mark of the removal of earlier results: the engine files that the last removal ran for, or "removing "
 *  and them while one runs. */
export const EARLIER_MARK = "learn-enclosure:earlier-results:1";
const removing = (files: string) => `removing ${files}`;
/** The engine files that the stored results name, by SHA-256: the CPU module and the networks of `manifest`, a site's
 *  engine.lock.json. Each site's build gives them to its pages (its vite.config.ts, `__ENGINE_FILES__`), so that a
 *  start reads no lock to know whether the removal is due. */
export const engineFiles = (manifest: { artifacts: { kind: string; sha256: string }[] }) =>
  manifest.artifacts.filter(a => a.kind === "module" || a.kind === "model").map(a => a.sha256).join(" ");
/** Whether the removal of earlier results is due for `files`, the site's engine files. */
export const earlierRemovalDue = (files: string) => readLocal(EARLIER_MARK) !== files;
/** Removes, at the site's start, the stored results that no reader reads: the older shapes' (removeOlderShapes), and,
 *  when it is due for `files` (the site's engine files), an earlier engine's that no stored game needs. `load` loads
 *  the site's removal (its earlierResults.ts, on removeUnneeded), which runs for `files`. Its code loads only then, once
 *  the page is idle: its transaction holds the page's own reads of the store. A load or a removal that fails leaves it
 *  due, for a later start. */
export function removeUnreadResults(files: string,
                                    load: () => Promise<{ removeEarlierResults: (files: string) => Promise<unknown> }>) {
  void removeOlderShapes();
  if (!earlierRemovalDue(files)) return;
  const run = () => void load().then(m => m.removeEarlierResults(files)).catch(() => {});
  if ("requestIdleCallback" in window) requestIdleCallback(run, { timeout: 10_000 });
  else setTimeout(run, 2_000); // Safari
}
/** Runs a removal for `files`: `work` answers whether it removed them. The mark says that a removal runs until it ends,
 *  so a removal that a closed page stops stays due. Then it keeps the removal's mark, unless the removal failed or
 *  what the games need changed while it ran. */
export async function earlierRemoval(files: string, work: () => Promise<boolean>) {
  writeLocal(EARLIER_MARK, removing(files));
  if ((await work()) && readLocal(EARLIER_MARK) === removing(files)) writeLocal(EARLIER_MARK, files);
}
/** What the stored games need changed (a game's mark, a game deleted, a file loaded): the next start removes the
 *  results that they no longer need. */
export const makeEarlierRemovalDue = () => writeLocal(EARLIER_MARK, null);

/** The results of `models` (the networks' SHA-256), or every result when null: the site keeps only the results of the
 *  networks it ships, since its engine never asks for another's. */
export const ofModels = (entries: [string, unknown][], models: Set<string> | null) =>
  entries.filter(([key]) => !models || models.has(readAnalysisKey(key).model));

/** The sweep's budget: the review's first pass over every position, for the game's shape (analysis.svelte.ts). */
export const SWEEP_VISITS = 32;
export const LABEL_VISITS = 256; // the least visits that give an edge a label (the review's depths: settings.ts)
export const DEEP_VISITS = 1024; // the position on screen by default
// The budgets the site's searches ask for (settings.ts: the depths, the review's depths and the label stage), from
// shallow to deep. And twice each review depth, to 32,768: older reviews searched some positions that deep, and a
// review takes those results as it takes any deeper result (cacheGetAtLeast).
export const BUDGETS = [256, 512, 768, 1024, 1536, 2048, 3072, 4096, 8192, 16384, 32768];

/** The deepest stored result for a position at `visits` or deeper: a deeper search answers a shallower question, as the
 *  review takes a deeper result it holds. So a review opened again keeps what the player searched deeper where they
 *  looked (the position on screen, design 09), as it had it before the page closed, and a review imported from another
 *  browser, searched to another depth, opens without searching again (Hedge School's src/lib/game/reviewFile.ts). Of
 *  every shape that the readers read (READ_SHAPES): of two results as deep, the newer shape's. */
export function cacheGetAtLeast<T>(search: string, model: string, moves: string[], visits: number): Promise<T | undefined> {
  return lastStored<T>(depthKinds(search, model, visits), moves);
}
/** The stored result for a position at exactly `visits`, of the newer shape where both are stored: a comparison of two
 *  searches as deep reads it, where a deeper result would mix depths (the threat's size, Hedge School's design 31). */
export function cacheGetAt<T>(search: string, model: string, moves: string[], visits: number): Promise<T | undefined> {
  return lastStored<T>(shapeKinds(search, model, visits), moves);
}
/** The position's result of the last of these kinds that the store has one of, read into memory first. A read with
 *  nothing to ask the store for does not wait: a long game's reads would all wait at the same time, each with its moves
 *  (some 90 MB more at the peak of 5,598 plies). */
async function lastStored<T>(asked: Kind[], moves: string[]): Promise<T | undefined> {
  const read = toRead(asked, moves);
  if (read.unread.length) await readStored([read]);
  return held(asked, read.position).at(-1)?.results.get(read.position) as T | undefined;
}
/** The kinds of `asked` that have a result of the position in memory. */
const held = (asked: Kind[], position: number) => asked.filter(k => k.results.get(position) !== undefined);
/** The kinds of a position's results at `visits`, in the shapes that the readers read, the oldest first. */
const shapeKinds = (search: string, model: string, visits: number) =>
  READ_SHAPES.map(s => kindOf(keyPrefix(search, model, visits, s)));
/** The kinds of a position's results at `visits` and every budget deeper, each depth's in the shapes that the readers
 *  read, the oldest first. */
const depthKinds = (search: string, model: string, visits: number) =>
  [visits, ...BUDGETS.filter(v => v > visits)].flatMap(v => shapeKinds(search, model, v));

/** A position to read: the kinds of its results not read yet in this visit, and its moves as its keys' text, which is
 *  made once, and not at all when there are none: a review reads each position again after warmCache, a long game's all
 *  at the same time. */
interface Read { moves: string[]; position: number; unread: Kind[]; text?: string }
function toRead(asked: Kind[], moves: string[]): Read {
  const position = positions.of(moves), unread = asked.filter(k => !k.results.has(position));
  return { moves, position, unread, text: unread.length ? moves.join(" ") : undefined };
}
/** Reads the positions' unread kinds into memory, in one transaction, and notes the ones not stored. A result put while
 *  the store was read stays. */
async function readStored(reads: Read[]) {
  const wanted = reads.flatMap(({ position, unread, text }) => unread.map(kind => ({ key: kind.prefix + text, kind, position })));
  (await dbGetMany(STORES.analysis, wanted.map(w => w.key))).forEach((value, i) => {
    const { kind, position } = wanted[i];
    kind.results.set(position, kind.results.get(position) ?? value);
  });
}

// The maps added to a stored review (Hedge School's design 30). When the site starts to use a kind of data that a
// stored result lacks, the result gets it added on demand, beside it: the result itself is never replaced, searched
// again or removed. A map is a position's ownership from a short search of the position alone (MAP_VISITS), for a
// result without one, or for the position after a candidate, as the candidate's map. It is kept in the
// analysis store under its position's result's key for that search, with MAP_PREFIX before it: so a review file takes
// it with the results of its positions, and the removals treat it as they treat the results of its search. A reader
// before the maps (the site before the area map) never takes it as a result: its key does not start with a shape, so
// that reader's isAnalysisKey refuses it, in a file and in the store. A review snapshot never takes it as a search
// (searchHolding).
export const MAP_PREFIX = "map|";
/** The visits of a map's short search. A full search's candidate on the board rests on few visits (a median of 17 on
 *  the test fixture's game), and short searches of 16 to 128 visits of the position after it differ least from the
 *  full search's own map of the candidate, less than one of 512 visits does (decisions/product.md, "A candidate's map
 *  from a short search"). */
export const MAP_VISITS = 32;
/** The slices of the map stage's searches, in visits: the pool can stop a search only between two slices. */
export const MAP_SLICE = 8;
/** An added map: the ownership, in hundredths from Blue's side, and its source. */
export interface AddedMap { ownership: number[]; visits: number; source: "short search" }
/** The key of a position's added map. */
export const mapKey = (search: string, model: string, moves: string[]) => MAP_PREFIX + analysisKey(search, model, moves, MAP_VISITS);
/** Keeps a position's added map. */
export const mapPut = (search: string, model: string, moves: string[], map: AddedMap) => cachePut(mapKey(search, model, moves), map);
/** A position's added map. */
export function mapGet(search: string, model: string, moves: string[]): Promise<AddedMap | undefined> {
  return lastStored<AddedMap>([kindOf(MAP_PREFIX + keyPrefix(search, model, MAP_VISITS, SHAPE))], moves);
}

/** The engine search of an earlier review, for its review snapshot (design 20): a search whose results with the network
 *  `model` hold each of `positions` (their moves) at `visits` or deeper. `search` is the one that the review's mark
 *  names: the review snapshot reads its results' keys alone, at `visits` and every budget deeper, into memory, where the
 *  review then finds them. An older mark names none (Hedge School's src/lib/game/store.ts, ReviewMark): the review snapshot
 *  then reads every stored key, and takes a search that holds them all. `except` is a search not to take: the site's
 *  own, when the review snapshot is of an earlier engine. `needed`: the positions of `positions` that the search must
 *  hold, where not all: a review that took a position's values from an opening book did not search it (Hedge School's
 *  design 32). The store is read while they come (the rules worker's start). Undefined when no search holds them all. */
export async function snapshotSearch(search: string | undefined, model: string, positions: string[][], visits: number,
                                     except?: Promise<string | undefined>, needed?: Promise<string[][]>):
    Promise<string | undefined> {
  const stored = search === undefined ? dbKeys(STORES.analysis).then(k => k.map(String))
    : warmCache(search, model, positions, visits);
  const [keys, not, held] = await Promise.all([stored, except, needed]);
  return searchHolding(keys, model, held ?? positions, visits, not, search);
}

/** The search that a review snapshot leaves out: the site's own (`site`) for an earlier engine's review ("engine"), and none
 *  for an earlier file of the network ("network"), whose search can be the site's. */
export const snapshotExcept = (why: "engine" | "network", site: string | null | undefined) =>
  (why === "engine" ? site ?? undefined : undefined);

/** The positions whose results a review snapshot needs, by their keys' moves (keyMoves) at the game's `komi`, from its
 *  `start` (lineKeyMoves): each one of the game's line after the start, which every game at that komi and start
 *  shares, up to the last before its last move. */
export const snapshotPositions = (moves: string[], komi = 0, start: string | null = null) =>
  lineKeyMoves(moves, komi, start).slice(1, -1);

/** snapshotSearch's choice among `keys`. `search`, when given, is the only search to take: the mark's. `holds`: how many
 *  of the positions it must hold, all of them by default. */
export function searchHolding(keys: string[], model: string, positions: string[][], visits: number, except?: string,
                              search?: string, holds = positions.length): string | undefined {
  const wanted = new Set(positions.map(m => m.join(" ")));
  const found = new Map<string, Set<string>>();
  for (const key of keys) {
    const k = readAnalysisKey(key);
    if (!readable(k.shape) || k.model !== model || k.search === except || (search !== undefined && k.search !== search) ||
        k.map || k.visits < visits || !wanted.has(k.moves)) continue;
    found.set(k.search, (found.get(k.search) ?? new Set()).add(k.moves));
  }
  return wanted.size ? [...found].find(([, held]) => held.size >= holds)?.[0] : undefined;
}

/** Reads the stored results of these positions into memory, at `least` visits and every depth above, and notes the
 *  ones not stored. Answers the keys of the results found. The review starts it with the engine, so that its reads
 *  after the rules find everything in memory, and its first frame waits for neither more than for the other. The keys
 *  of a long game are read in parts of about `part` characters: each key holds its position's moves, so a game of
 *  6,000 moves has keys of some gigabytes, where a game of some hundred moves is one part. */
export async function warmCache(search: string, model: string, line: string[][], least: number,
                                part = WARM_CHARACTERS): Promise<string[]> {
  const asked = depthKinds(search, model, least), found: string[] = [];
  for (let next = 0; next < line.length;) {
    const reads: Read[] = [];
    let characters = 0;
    while (next < line.length && (!reads.length || characters < part)) {
      const read = toRead(asked, line[next++]);
      reads.push(read);
      characters += read.unread.reduce((sum, k) => sum + k.prefix.length + read.text!.length, 0);
    }
    await readStored(reads);
    for (const { moves, position, text } of reads) {
      const stored = held(asked, position);
      if (!stored.length) continue;
      const own = text ?? moves.join(" ");
      found.push(...stored.map(k => k.prefix + own));
    }
  }
  return found;
}
/** About the most characters of keys that warmCache reads at once. A game of 400 moves needs some 8 million, in one
 *  part. */
export const WARM_CHARACTERS = 16_000_000;

