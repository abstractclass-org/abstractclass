// A Blueprints position and a move, as the board draws them (docs/design/33-cyanotype.md). The position's form is
// strategyjam.org's game state, which is also its archive's form, until the engine's describe gives one (request 23).
// A move carries what the board draws of it: the move's data gives the cells that a placement captures, not the rules.
import type { Player } from "@abstractclass/analysis/game.ts";
import type { BlueprintNumber } from "../game/notation.ts";
import { anchorOf, hexKey, type Hex, parseHex, sameHex, shift } from "./hex.ts";

// A player (0 or 1, the shared code's) and a blueprint's number (1, 2 or 3, the notation's).
export type { BlueprintNumber, Player };
/** The players' names: Blue moves first. */
export const PLAYER_NAMES = ["Blue", "Red"] as const;
export type Kind = "plain" | "star" | "wall";
/** A blueprint, in its own frame: its cells by "q,r", with its anchor cell at "0,0". An empty blueprint has none. */
export type Blueprint = Record<string, Kind>;
/** A player's three blueprints, numbered 1 to 3. */
export type Hand = readonly [Blueprint, Blueprint, Blueprint];

/** A position, in strategyjam.org's form: the cells by "q,r" with their owner and kind, each player's hand, the
 *  scores, and the moves played. */
export interface SitePosition {
  ply: number;
  cells: Record<string, readonly [Player, Kind]>;
  blueprints: readonly [Hand, Hand];
  scores: readonly [number, number];
}

/** A cell of the board, or of a blueprint (whose owner is the hand's). */
export interface Cell { hex: Hex; owner: Player; kind: Kind }
/** A cell of a blueprint, without its owner: its hex in the blueprint's frame, or on the board once placed. */
export interface BlueprintCell { hex: Hex; kind: Kind }

/** A hex of a blueprint: blueprint I's cell at (q, r) of its frame, as an edit names it (`I:q,r`). */
export interface HandHex { blueprint: BlueprintNumber; hex: Hex }
export const sameHandHex = (a: HandHex, b: HandHex): boolean => a.blueprint === b.blueprint && sameHex(a.hex, b.hex);

/** A hex that the board shows: of the board (`hand` null), or of a blueprint's frame in a player's hand. */
export type BoardHex = { hand: null; hex: Hex } | { hand: { player: Player } & HandHex; hex: Hex };

/** An edit of a hand (design 33, item 5): its cell goes from `from` to `to`, both in the frames before the edit, and
 *  each blueprint then goes back to its own frame, with its anchor cell at 0,0 (hex.ts, inFrame): it moves by its
 *  anchor cell after the edit, `anchors[i]` for blueprint i + 1. `hand` is the hand after the edit, null when the hand
 *  has no cell at `from`. */
export function editHand(hand: Hand, from: HandHex, to: HandHex): { hand: Blueprint[] | null; anchors: Hex[] } {
  const cells = hand.map(b => Object.keys(b).map(parseHex));
  cells[from.blueprint - 1] = cells[from.blueprint - 1].filter(h => hexKey(h) !== hexKey(from.hex));
  cells[to.blueprint - 1] = [...cells[to.blueprint - 1], to.hex];
  const anchors = cells.map((c): Hex => anchorOf(c) ?? [0, 0]);
  const kind = hand[from.blueprint - 1][hexKey(from.hex)];
  if (!kind) return { hand: null, anchors };
  const next: Blueprint[] = hand.map(b => ({ ...b }));
  delete next[from.blueprint - 1][hexKey(from.hex)];
  next[to.blueprint - 1][hexKey(to.hex)] = kind;
  const inOwnFrame = (b: Blueprint, [aq, ar]: Hex): Blueprint => {
    const keys = Object.keys(b), hexes = shift(keys.map(parseHex), [-aq, -ar]);
    return Object.fromEntries(keys.map((key, k) => [hexKey(hexes[k]), b[key]]));
  };
  return { hand: next.map((b, i) => inOwnFrame(b, anchors[i])), anchors };
}

/** An edit, as a hex goes back through it: its two hexes in the frames before it, and its anchors (editHand). */
export interface EditStep { from: HandHex; to: HandHex; anchors: readonly Hex[] }
/** A hex of the frames after an edit, in the frames before it. */
export const hexBefore = (at: HandHex, e: EditStep): HandHex => ({ ...at, hex: shift([at.hex], e.anchors[at.blueprint - 1])[0] });
/** The cell at a hex of the frames after an edit, where it stood before the edit: the cell that the edit moved is at its
 *  old place. */
export function cellBefore(at: HandHex, e: EditStep): HandHex {
  const before = hexBefore(at, e);
  return sameHandHex(before, e.to) ? e.from : before;
}

/** A move, with what the board draws of it.
 *  - A placement (`K@q,r`): blueprint K with its anchor cell on `at`, the cells of its footprint, and the cells that it
 *    captured, as they were before the move.
 *  - An edit (`I:q,r>J:q,r`): the cell of the kind `kind` that went from `from` to `to`. Both hexes are in the frames
 *    of the hands that the board shows with the move: the position's after the move played, a line's after its last move
 *    drawn (movesInHands gives them for an earlier edit of the turn or of the line), and the position's own for a
 *    candidate (where they are the frames before the edit, as its name gives them).
 *  - A pass. */
export type BoardMove =
  | { type: "place"; player: Player; blueprint: BlueprintNumber; at: Hex; footprint: BlueprintCell[]; captured: Cell[] }
  | { type: "edit"; player: Player; kind: Kind; from: HandHex; to: HandHex }
  | { type: "pass"; player: Player };

/** The moves `moves`, of one player or of both, each edit in the frames of `hands`, the hands after the last of them. A
 *  move played has its edit in the frames right after it, and a later edit of the same player can move those frames, or
 *  move the same cell again. So the edit's old place goes on as a hex, and its new place goes on with the cell. An edit
 *  undone is an edit too, from its new place to its old one, and the frames before the undoing are the ones after the
 *  edit: the step back through it (hexBefore, cellBefore) is the step on through the edit. */
export function movesInHands(moves: readonly BoardMove[], hands: readonly [Hand, Hand]): BoardMove[] {
  const undone: [EditStep[], EditStep[]] = [[], []]; // each player's edits after the move at hand, undone, the first first
  const now = [...hands];
  return moves.toReversed().map(m => {
    if (m.type !== "edit") return m;
    const later = undone[m.player];
    const shown = { ...m, from: later.reduce(hexBefore, m.from), to: later.reduce(cellBefore, m.to) };
    const { hand, anchors } = editHand(now[m.player], m.to, m.from);
    if (hand) { // else the hand has no cell there: not a hand after this edit
      now[m.player] = hand as unknown as Hand;
      later.unshift({ from: m.to, to: m.from, anchors });
    }
    return shown;
  }).reverse();
}
/** The moves `earlier` of a turn before its move `last`, each edit in the frames of `hands`, the hands after `last`. */
export const turnInHands = (earlier: readonly BoardMove[], last: BoardMove | null, hands: readonly [Hand, Hand]): BoardMove[] =>
  movesInHands([...earlier, ...(last ? [last] : [])], hands).slice(0, earlier.length);

/** The board's cells. */
export const cellsOf = (p: SitePosition): Cell[] =>
  Object.entries(p.cells).map(([key, [owner, kind]]) => ({ hex: parseHex(key), owner, kind }));

/** A blueprint's cells, in its frame. */
export const blueprintCells = (b: Blueprint): BlueprintCell[] =>
  Object.entries(b).map(([key, kind]) => ({ hex: parseHex(key), kind }));

/** A blueprint's cells on the board, with its anchor cell on `at`: a placement's footprint. */
export const footprintOf = (b: Blueprint, at: Hex): BlueprintCell[] => {
  const cells = blueprintCells(b);
  const hexes = shift(cells.map(c => c.hex), at);
  return cells.map((c, i) => ({ hex: hexes[i], kind: c.kind }));
};

/** Each player's stars among the board's cells. */
export function starsOf(cells: SitePosition["cells"]): [number, number] {
  const stars: [number, number] = [0, 0];
  for (const [owner, kind] of Object.values(cells)) if (kind === "star") stars[owner]++;
  return stars;
}
/** The stars in the players' cards, beside the points (design 33, item 2): a capture of each of the opponent's stars
 *  scores the player's stars on the board. */
export const STARS = { word: "stars", one: "star", title: "The stars on the board. Each opponent's star that this player captures scores this many points." } as const;
