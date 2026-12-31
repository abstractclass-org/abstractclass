// The tree of a game's analysis as the browser keeps it (analysis.svelte.ts): a game's variations under the game's id,
// and the Analysis board's tree under BOARD_ID, both in the `branches` store (@abstractclass/storage/db.ts). A site's
// store of games re-exports these (Hedge School's src/lib/game/store.ts).
import { STORES, asFirstSeen, dbRead, dbUpdate } from "@abstractclass/storage/db.ts";
import { errorSentence } from "@abstractclass/engine/errors.ts";
import { komiLimitProblem, limitAt, type KomiLimit, type KomiUnit } from "@abstractclass/record/record.ts";
import type { BroughtBoard } from "./broughtCheck.ts";
import { keyMoves } from "./cache.ts";
import { isWithin, lastMove, parentKey, pathKey, prefixKeys } from "./tree.ts";

/** A game's variations as kept in the browser (analysis.svelte.ts): each node's path key (its moves, as the review's
 *  tree names them), its order, and 1 when its move was evaluated. Version 1 kept the lines. */
export type KeptBranches = { version: 1; lines: string[][] } | { version: 2; nodes: KeptNode[] };
export type KeptNode = [string, number] | [string, number, 1];
/** A kept node: its path key, its order among its parent's variations, and the mark of a move evaluated on request. */
export const keptNode = (key: string, order: number, judged?: unknown): KeptNode => (judged ? [key, order, 1] : [key, order]);
/** The Analysis board as kept in the browser (design 21): every node of its tree, the main line's too, and the main
 *  line. One board in each browser, under BOARD_ID in the `branches` store. */
export interface KeptBoard {
  version: 2;
  nodes: KeptNode[];
  main: string[];
  start?: string; // a set-up position (design 21)
  komi?: number; // the komi, Red's starting score, of a record brought with one (Hedge School's design 24); none: 0
  // The board's own network, by its id: an analysis file's, then the one chosen in the engine settings (Hedge School's
  // design 21). None: the browser's. A board brought another way (New, the Import, a link) has none.
  network?: string;
}
export const BOARD_ID = "board";
/** A board of one line, its moves by the tree's names: a node for each of its positions, as a link packs every node
 *  with its parent, from the start or from a set-up start (design 21), at a komi. */
export const boardOfLine = (main: string[], start?: string, komi = 0): KeptBoard =>
  ({ version: 2, main, nodes: prefixKeys(main).slice(1).map((k): KeptNode => [k, 0]), ...(start ? { start } : {}),
     ...(komi ? { komi } : {}) });
/** A board's lines, without its own network: what an analysis file holds (files.ts), which names the network apart. */
export const boardLines = ({ network: _, ...lines }: KeptBoard): Omit<KeptBoard, "network"> => lines;
/** The board kept here as it opens: its own network gives way to the browser's once the site no longer ships it
 *  (`ships`), as a game's own settings do (settings.ts, ownSettingsOf). */
export const keptShipped = (board: KeptBoard | null, ships: (network: string) => boolean): KeptBoard | null =>
  (board?.network && !ships(board.network) ? boardLines(board) : board);

/** Why the board kept here cannot open at its komi, or null: a komi beyond the game's limit `maxKomi`, either way (its
 *  record's `MAX_RECORD_KOMI`, its engine's cap), at the board's start (KomiLimit). Each game's analysis module
 *  searches beyond the cap with no error, but its numbers there mean nothing (Hedge School's design 24). A link kept a
 *  board before the link's check of the limit (boardLink.ts, readBoardLink). The record's words name the komi as the
 *  board's: `its komi "100000" must be from -90,980 to 90,980 points`. `unit` names the komi's unit (KomiUnit: Mistak's
 *  flats, Hedge School's none). */
export const keptKomiProblem = (board: KeptBoard | null, maxKomi: KomiLimit, unit: KomiUnit = "points"): string | null =>
  board?.komi ? komiLimitProblem(board.komi, limitAt(maxKomi, board.start ?? null), board.komi, "its komi", unit) : null;

/** The Analysis board's notice of the board kept here that cannot open, from its `problem` (keptKomiProblem, or a
 *  site's own check), ended by one period. A new board opens in its place, and the notice says so. Where a board
 *  brought replaces it (`replaced`: a link, an analysis file, New or the Import), that board is on screen, and the
 *  notice does not name a new board. */
export const keptBoardNotice = (problem: string, replaced: boolean): string =>
  `The Analysis board cannot open your own analysis: ${errorSentence(problem)}` +
  (replaced ? "" : " A new board is here instead.");

/** The Analysis board's notice as it opens, or "" where nothing failed: first why the board kept here cannot open
 *  (`gone`, keptBoardNotice's problem), then the refusal of a board brought (`refused`, the site's own words). A
 *  refusal alone says that the board kept here is on screen. `replaced`: a board brought took the kept board's place. */
export function openingNotice(gone: string | null, refused: string | null, replaced: boolean): string {
  const kept = gone ? keptBoardNotice(gone, replaced) : "";
  if (!refused) return kept;
  return kept ? `${kept} ${refused}` : `${refused} Your own analysis is here instead.`;
}
/** The board's notice as it opens (`notice`, openingNotice's), with what a link's or a file's variations lost
 *  (`refused`, GameAnalysis.loadBoard's answer): one sentence pair for all of them. `kind`: what was brought. Of the
 *  board kept here, and of a record, whose moves the rules checked, it says nothing (design 21, items 5 and 6). */
export function leftOutNotice(notice: string, kind: BroughtBoard<unknown>["kind"] | undefined, refused: string[]): string {
  if (!refused.length || (kind !== "link" && kind !== "file")) return notice;
  const left = `This ${kind} has a move that the rules do not allow. The board left out that move and the moves after it.`;
  return notice ? `${notice} ${left}` : left;
}

/** The kept variations as version 2's nodes: a version 1 line is the node at its end, in the lines' order. */
export const branchNodes = (b: KeptBranches | null): KeptNode[] =>
  !b ? [] : b.version === 2 ? b.nodes : b.lines.map((l, i): KeptNode => [pathKey(l), i]);

/** The moves part of the keys (cache.ts, keyMoves) of every position of a game and its variations, or of a board: the
 *  positions on the line of `moves`, and each kept node, by its path key. A key names the set-up `start` and the
 *  `komi` (Hedge School's design 24) before the moves, where there are. Version 1 kept a variation as its line: each
 *  node of it. */
export function positionKeys(moves: string[], branches: KeptBranches | null, komi = 0,
                             start: string | null = null): Set<string> {
  const paths = new Set(prefixKeys(moves));
  if (branches?.version === 1) for (const line of branches.lines) for (const k of prefixKeys(line)) paths.add(k);
  else for (const [key] of branchNodes(branches)) paths.add(key);
  // The start's word and the komi's (keyMoves), made once: none from the standard start at komi 0.
  const before = keyMoves(start, [], komi).join(" ");
  return before ? new Set([...paths].map(k => (k ? `${before} ${k}` : before))) : paths;
}

/** The variations kept for a game after an import (a review file, a shared review): the kept ones first, in their
 *  order, then the added ones that are new, after them in their own order. */
export function mergeBranches(kept: KeptBranches | null, added: KeptBranches | null): KeptBranches | null {
  const mine = branchNodes(kept), theirs = branchNodes(added);
  if (!mine.length && !theirs.length) return kept ?? added;
  const have = new Set(mine.map(n => n[0]));
  const next = Math.max(-1, ...mine.map(n => n[1])) + 1;
  const fresh = theirs.filter(n => !have.has(n[0])).sort((a, b) => a[1] - b[1])
    .map((n, i) => keptNode(n[0], next + i, n[2]));
  return { version: 2, nodes: [...mine, ...fresh] };
}

/** Adds the variations of an import to the ones kept for the game `id` (mergeBranches), in one transaction of the store
 *  (dbUpdate). While the tab's memory alone holds the game, they wait there with it, and go to the store with it. */
export const addBranches = (id: string, added: KeptBranches) =>
  dbUpdate<KeptBranches>(STORES.branches, id, kept => mergeBranches(kept ?? null, added) ?? undefined,
                         STORES.games, true);

/** What a player changed in a kept tree. A write carries it, and makes it to the tree that the store has then (treeAfter,
 *  boardAfter), so that the changes of two tabs both stay. A node is named by its path key. */
export interface TreeChange {
  /** The nodes of a line that the player added. The ones before the new moves are there too: they come back with the new
   *  moves where another tab deleted them. A node that the store has stays as it is. */
  add?: KeptNode[];
  /** The nodes that a deletion took off the screen. A node after them that this tab never had stays, with the ones before
   *  it: another tab's player went on from there, and nobody deleted that move. */
  deleted?: string[];
  /** The nodes that the rules refuse: each goes with every node after it. */
  refused?: string[];
  /** The node that becomes the first of its parent's variations. */
  first?: string;
  /** The nodes evaluated on request. */
  judged?: string[];
  /** The board's new main line. */
  main?: string[];
  /** The board's own network, or null for none. */
  network?: string | null;
}

/** The changes `changes` for a write that can run more than once (dbUpdate), from the tree that it finds each time. What
 *  the player chose in them, a first variation, the main line or the network, stands only while the tree has there what
 *  the first run found. So a choice that waited in the tab's memory gives way to another tab's later one. */
export function standingChanges(changes: TreeChange[]): (kept: KeptBranches | KeptBoard | undefined) => TreeChange[] {
  const asFound = changes.map(() => ({ first: asFirstSeen(), main: asFirstSeen(), network: asFirstSeen() }));
  return kept => {
    const nodes = branchNodes(kept ?? null), board = kept && "main" in kept ? kept : undefined;
    const firstAt = (parent: string) =>
      nodes.filter(n => parentKey(n[0]) === parent).reduce((a: KeptNode | null, b) => (a && a[1] <= b[1] ? a : b), null)?.[0];
    return changes.map((c, i) => {
      const { first, main, network, ...rest } = c, same = asFound[i];
      return { ...rest, ...(first && same.first(firstAt(parentKey(first))) ? { first } : {}),
               ...(main && same.main(board?.main) ? { main } : {}),
               ...(network !== undefined && same.network(board?.network) ? { network } : {}) };
    });
  };
}

/** `nodes`, with each variation node that a line needs and that they lack: version 1 kept a line's end alone, and a node
 *  before it takes the order of its first line. `main`: the game's own moves, which are no nodes (a board has none). */
export function wholeLines(nodes: KeptNode[], main: string[]): KeptNode[] {
  const all = [...nodes], have = new Set(nodes.map(n => n[0]));
  // Up from each node to the first position that is the game's or that an earlier walk passed, so that no position is
  // walked twice. A walk goes on past a node of `nodes`: with a stop there, the nodes before it would take their order
  // from its own line, which can be a later one.
  const passed = new Set(prefixKeys(main));
  for (const [key, order] of nodes) {
    const lacking: KeptNode[] = [];
    for (let k = key; !passed.has(k); k = parentKey(k)) {
      passed.add(k);
      if (!have.has(k)) lacking.push([k, order]);
    }
    all.push(...lacking.reverse()); // from the line's start
  }
  return all;
}

type Nodes = Map<string, KeptNode>;
const nodesOf = (kept: KeptBranches | null | undefined, main: string[]): Nodes =>
  new Map(wholeLines(branchNodes(kept ?? null), main).map(n => [n[0], n]));
const reorder = (nodes: Nodes, key: string, order: number) => nodes.set(key, keptNode(key, order, nodes.get(key)![2]));

/** Makes the change `c` to `nodes`, but for the board's main line and network. */
function change(nodes: Nodes, c: TreeChange) {
  if (c.deleted?.length) {
    const seen = new Set(c.deleted), stays = new Set<string>();
    for (const key of nodes.keys()) if (!seen.has(key)) for (let k = key; k && !stays.has(k); k = parentKey(k)) stays.add(k);
    for (const key of seen) if (!stays.has(key)) nodes.delete(key);
  }
  for (const from of c.refused ?? []) for (const key of [...nodes.keys()]) if (isWithin(key, from)) nodes.delete(key);
  if (c.add?.length) {
    let next = Math.max(-1, ...[...nodes.values()].map(n => n[1])) + 1; // after every node, also another tab's
    for (const [key, order, mark] of c.add) {
      if (nodes.has(key)) continue;
      nodes.set(key, keptNode(key, Math.max(next, order), mark));
      next = Math.max(next, order) + 1;
    }
  }
  if (c.first && nodes.has(c.first)) {
    const others = [...nodes.values()].filter(([k]) => k !== c.first && parentKey(k) === parentKey(c.first!)).map(n => n[1]);
    const least = Math.min(...others);
    if (nodes.get(c.first)![1] >= least) reorder(nodes, c.first, least - 1);
  }
  for (const key of c.judged ?? []) if (nodes.has(key)) nodes.set(key, keptNode(key, nodes.get(key)![1], 1));
}

/** A game's kept variations after the changes `changes`, in their order. `game`: the game's own moves. Undefined where
 *  there was no tree and there is none after them. */
export function treeAfter(kept: KeptBranches | undefined, changes: TreeChange[], game: string[]): KeptBranches | undefined {
  const nodes = nodesOf(kept, game);
  for (const c of changes) change(nodes, c);
  return kept || nodes.size ? { version: 2, nodes: [...nodes.values()] } : undefined;
}

/** What a board has besides its moves. */
export type BoardSetting = Pick<KeptBoard, "start" | "komi" | "network">;
/** A board as the browser keeps it, with the setting's fields that it has. */
export const boardOf = (nodes: KeptNode[], main: string[], { start, komi, network }: BoardSetting): KeptBoard =>
  ({ version: 2, nodes, main: [...main], ...(start ? { start } : {}), ...(komi ? { komi } : {}), ...(network ? { network } : {}) });
/** Whether two boards can take each other's moves: they are of one start and one komi. */
export const boardsJoin = (a: BoardSetting, b: BoardSetting): boolean =>
  (a.start ?? null) === (b.start ?? null) && (a.komi ?? 0) === (b.komi ?? 0);

/** The main line `main` up to its first move that the tree lacks (`has`, by path key). */
export function cutLine(main: string[], has: (key: string) => boolean): string[] {
  const at = prefixKeys(main).slice(1).findIndex(k => !has(k));
  return at < 0 ? main : main.slice(0, at);
}
/** The main line of a tree: `main`, carried on along each position's first node to its end. The first node has the
 *  least order, and is the first given of one order. A link and a file give their nodes and no main line, so this is
 *  their whole main line. */
export function mainLine(nodes: Iterable<Readonly<KeptNode>>, main: string[] = []): string[] {
  const first = new Map<string, Readonly<KeptNode>>(); // by the position's key
  for (const node of nodes) {
    const at = parentKey(node[0]), had = first.get(at);
    if (!had || node[1] < had[1]) first.set(at, node);
  }
  const line = [...main];
  for (let next = first.get(pathKey(line)); next; next = first.get(next[0])) line.push(lastMove(next[0]));
  return line;
}
/** The least order of the variations from each position, by the position's key, 0 or lower. A board's main-line move
 *  has the order before it, so that it comes first, on the screen (analysis.svelte.ts, treeNodes) and in the store
 *  (mainFirst). */
export function leastOrders(variations: Iterable<[key: string, order: number]>): Map<string, number> {
  const least = new Map<string, number>();
  for (const [key, order] of variations) least.set(parentKey(key), Math.min(least.get(parentKey(key)) ?? 0, order));
  return least;
}
/** Puts each move of the main line `main` before its siblings (leastOrders). A move that leaves the main line is so the
 *  first variation there. */
function mainFirst(nodes: Nodes, main: string[]) {
  const keys = new Set(prefixKeys(main).slice(1));
  const least = leastOrders([...nodes.values()].filter(n => !keys.has(n[0])).map(([key, order]) => [key, order]));
  for (const key of keys) reorder(nodes, key, (least.get(parentKey(key)) ?? 0) - 1);
}

/** The kept board after the changes `changes`, in their order. `own`: the start, the komi and the network of the board on
 *  the screen, which joins the kept one (boardsJoin). A board has one main line: the one that a player made last. The
 *  moves of the other stay as a variation. Where a main line's move is gone, the main line ends before it, and the board
 *  carries it on as it opens. */
export function boardAfter(kept: KeptBoard | undefined, changes: TreeChange[], own: BoardSetting): KeptBoard {
  let main = kept?.main ?? [], network = kept ? kept.network : own.network;
  const nodes = nodesOf(kept, []), has = (key: string) => nodes.has(key); // the main line's moves are nodes too
  for (const c of changes) {
    change(nodes, c);
    main = cutLine(main, has);
    if (c.network !== undefined) network = c.network ?? undefined;
    if (!c.main) continue;
    const next = cutLine(c.main, has);
    // Another tab deleted the rest of the line: what is left of it does not make the main line shorter
    if (next.length < c.main.length && next.every((m, i) => m === main[i])) continue;
    mainFirst(nodes, main);
    main = next;
  }
  mainFirst(nodes, main);
  return boardOf([...nodes.values()], main, { ...own, network });
}

// The boards that readKept gave last in this tab, by their ids: a page reads its board once, as it opens
const readBoards = new Map<string, KeptBoard>();
/** Whether `kept` is the board that readKept gave last for `id` in this tab. */
export const isReadBoard = (id: string, kept: KeptBoard): boolean => JSON.stringify(readBoards.get(id)) === JSON.stringify(kept);

/** The tree kept under `id`, or null, and whether the browser failed to read it (`unread`, db.ts's dbRead): a second
 *  read follows a failed one. A caller that then writes the tree reads it again first (analysis.svelte.ts, readAgain),
 *  so that no write takes the place of a tree that nobody has seen. */
export async function readKept<T extends KeptBranches | KeptBoard>(id: string): Promise<{ kept: T | null; unread: boolean }> {
  let read = await dbRead<T>(STORES.branches, id);
  if (read.unread) read = await dbRead<T>(STORES.branches, id);
  if (read.value && "main" in read.value) readBoards.set(id, read.value); else readBoards.delete(id);
  return { kept: read.value ?? null, unread: read.unread };
}
