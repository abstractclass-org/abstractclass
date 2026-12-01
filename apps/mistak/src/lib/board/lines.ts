// What the review's board draws of moves (docs/design/34-tak-site.md, "The review"): the squares of a move played, the
// engine's line from the position, the candidates' ranks and the player's notes, in the board's measures (a square is
// 100 across, Board.svelte). The drawing is the site's own. A placement of the line shows its piece faded on top of the
// square's stack, as the position before it holds the stack. A stack move shows an arrow from its square to the last
// square that it drops on, and the pieces that it drops on each square of its path. Each move of the line has its
// number in a small disc at its square's top left corner, as the line's numbers on the two other sites' boards. The
// site has no rules: a move's parts come from its name (input.ts, partsOf), and the stacks after a move of the line
// come from the engine, once it has played the move (the line's step).
import type { Stone, StoneKind } from "../game/tps.ts";
import { partsOf, squareAlong, type Direction } from "./input.ts";
import type { Player } from "./position.ts";
import { placeOf } from "./squares.ts";

/** A move's parts: a placement's square and piece, or a stack move's square, its direction, the pieces that it drops
 *  on each square, and those squares in order. */
export type MoveParts =
  | { kind: "place"; at: number; piece: StoneKind }
  | { kind: "spread"; from: number; direction: Direction; drops: number[]; path: number[] };

export function moveParts(size: number, name: string): MoveParts {
  const p = partsOf(size, name);
  if (!("from" in p)) return { kind: "place", at: p.square, piece: p.piece };
  const path = p.drops.map((_, i) => squareAlong(size, p.from, p.direction, i + 1));
  if (path.some(s => s === null)) throw new Error(`a stack move past the board's edge: ${name}`);
  return { kind: "spread", from: p.from, direction: p.direction, drops: p.drops, path: path as number[] };
}

/** The squares that a move touches: a placement's square, or a stack move's square and the squares of its path. */
export const touched = (m: MoveParts): number[] => (m.kind === "place" ? [m.at] : [m.from, ...m.path]);
/** The square where a move ends: a placement's, or the last square that a stack move drops on. */
export const endOf = (m: MoveParts): number => (m.kind === "place" ? m.at : m.path.at(-1)!);
/** The square where a move starts. */
export const startOf = (m: MoveParts): number => (m.kind === "place" ? m.at : m.from);

/** The stone that a placement puts down: each player's first move places the other player's flat (Tak's rules), so the
 *  ply decides its owner. `ply`: the plies played before the move. */
export function placedStone(mover: Player, piece: StoneKind, ply: number): Stone {
  const owner = ply < 2 ? 1 - mover : mover;
  return { player: owner === 0 ? 1 : 2, kind: piece };
}

/** A move of a line as the board draws it. A placement: its square, and the square's stack with the piece on top (the
 *  board draws the top piece faded). `covers`: the board's position has a stack on that square, which an earlier move of
 *  the line has moved away (a placement goes on an empty square): the board covers that stack. A stack move: its parts. Each with its number, from 1, its player, and the slot of
 *  its number on its square (0 for the first number there, 1 for the next). */
export type LineDrawing = { n: number; player: Player; slot: number } & (
  | { kind: "place"; at: number; stack: readonly Stone[]; covers: boolean }
  | { kind: "spread"; from: number; path: number[]; drops: number[] }
);

/** A line's moves for the board: from the position's stacks and ply, each move by its name, its player, and the stacks
 *  after it where the engine has played it. A placement's stack is the one after it, else the one before it with the
 *  piece on top. */
export function lineDrawing(size: number, squares: readonly (readonly Stone[])[], ply: number,
                            line: readonly { name: string; player: Player; after?: readonly (readonly Stone[])[] }[]):
  LineDrawing[] {
  let before = squares;
  const slots = new Map<number, number>();
  return line.map((l, i) => {
    const m = moveParts(size, l.name), start = startOf(m), slot = slots.get(start) ?? 0;
    slots.set(start, slot + 1);
    const out: LineDrawing = m.kind === "place"
      ? { n: i + 1, player: l.player, slot, kind: "place", at: m.at,
          stack: l.after?.[m.at] ?? [...before[m.at], placedStone(l.player, m.piece, ply + i)],
          covers: squares[m.at].length > 0 }
      : { n: i + 1, player: l.player, slot, kind: "spread", from: m.from, path: m.path, drops: m.drops };
    if (l.after) before = l.after;
    return out;
  });
}

/** A square's centre on the screen, as the board places it (squares.ts, placeOf). */
export function centre(size: number, square: number, turned: boolean): [number, number] {
  const { column, row } = placeOf(size, square, turned);
  return [column * 100 + 50, row * 100 + 50];
}

/** An arrow's measures, in the board's (a square is 100 across): the shaft's width, the head's length and width, and
 *  how far its tip stops short of the end. */
export interface ArrowShape { shaft: number; head: number; width: number; inset: number }

/** The arrow of a player's note, in the proportions of Lichess's arrows (chessground's arrow head: 3 shafts long and 4
 *  shafts wide), from one square's centre to the other's: a thick shaft and a large head. */
export const NOTE_ARROW: ArrowShape = { shaft: 15, head: 45, width: 60, inset: 6 };
/** The arrow of a stack move in a line or a variation's preview: a shaft and a head that read on a phone's board, where a
 *  square is about 60 pixels. */
export const LINE_ARROW: ArrowShape = { shaft: 13, head: 38, width: 46, inset: 6 };

/** An arrow from one point to another as one outline, in the board's measures, as an SVG path: from its tail along the
 *  shaft's sides to the head's base, round the head, whose tip is the shape's `inset` short of the end, and back. A
 *  stroke round it draws one outline, with no line between the head and the shaft. `round`: a round tail, as a line's
 *  arrow had with its shaft's round end; else a square one (a note's). */
export function arrowPath(from: readonly [number, number], to: readonly [number, number], shape: ArrowShape,
                          round = false): string {
  const dx = to[0] - from[0], dy = to[1] - from[1], length = Math.hypot(dx, dy) || 1;
  const nx = -dy / length, ny = dx / length; // the normal on the head's left side
  const tip: [number, number] = [to[0] - dx / length * shape.inset, to[1] - dy / length * shape.inset];
  const base: [number, number] = [tip[0] - dx / length * shape.head, tip[1] - dy / length * shape.head];
  const s = shape.shaft / 2, w = shape.width / 2;
  const r = (n: number) => Math.round(n * 10) / 10 + 0; // + 0: no "-0"
  const p = ([x, y]: readonly [number, number], k: number) => `${r(x + nx * k)},${r(y + ny * k)}`;
  const tail = round ? ` A${r(s)} ${r(s)} 0 0 0 ${p(from, s)}` : "";
  return `M${p(from, s)} L${p(base, s)} L${p(base, w)} L${p(tip, 0)} L${p(base, -w)} L${p(base, -s)} L${p(from, -s)}${tail} Z`;
}

/** The candidates' ranks, each at the square where its move ends, side by side where several end on one square (`slot`,
 *  0 for the first). While a line shows, only the rank pointed at stays, in its place: the line hides the other ranks,
 *  and the pointer that leaves this one ends the line (as Hedge School's board keeps the candidate that it lights). */
export function rankPlaces<C extends { move: string }>(size: number, candidates: readonly C[], lineShown: boolean,
                                                      pointed: string | null): (C & { end: number; slot: number })[] {
  const slots = new Map<number, number>();
  const placed = candidates.map(c => {
    const end = endOf(moveParts(size, c.move)), slot = slots.get(end) ?? 0;
    slots.set(end, slot + 1);
    return { ...c, end, slot };
  });
  return lineShown ? placed.filter(c => c.move === pointed) : placed;
}

/** A stack move's symbol in the move list and the engine's line (MoveShape.svelte), in a box of 60 centred on 0: a
 *  shaft 10 wide and a head 26 long and 40 wide, 4 shafts wide (Lichess's arrow head is 4 shafts wide), 54 long in
 *  all. It was a shaft of 12 and a head 20 long and 32 wide, 50 long in all, whose head read small at 15 pixels. */
export const SYMBOL_ARROW = { shaft: 10, head: 26, width: 40, length: 54 } as const;
/** The symbol's outline, pointing up, as one polygon: the tail, the shaft's sides, the head's base and its tip. */
export function symbolArrow(): string {
  const { shaft, head, width, length } = SYMBOL_ARROW, tail = length / 2, base = tail - (length - head);
  const s = shaft / 2, w = width / 2;
  return [[-s, tail], [s, tail], [s, base], [w, base], [0, -tail], [-w, base], [-s, base]]
    .map(([x, y]) => `${x},${y}`).join(" ");
}

/** A line's number disc, in the board's measures: as wide as a rank's badge (20 in a square of 100), with a number of
 *  the same height (13), so that the pieces read first. */
export const NUMBER_DISC = { radius: 10, text: 13 } as const;

/** The place of a number's disc in a square, from the square's top left, by its slot: 3 from the square's edges, along
 *  the top edge with 4 between two discs, then along the next row down. */
export const slotPlace = (slot: number): [number, number] => {
  const first = 3 + NUMBER_DISC.radius, step = 2 * NUMBER_DISC.radius + 4;
  return [first + (slot % 3) * step, first + Math.floor(slot / 3) * step];
};
