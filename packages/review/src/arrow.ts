// The arrow that a board draws for a player's note (design 33, "The player's notes", and design 34, "The marks on the
// board"): a thick shaft from the centre of one square or hex to another's and a large head, as one outline, the shape
// that Lichess's board draws (its chessground board's arrow shapes, whose head is 3 shafts long and 4 shafts wide). The
// method only: no code is copied from chessground, which is GPL-3.0. Each site's board draws it in its own measures and
// colours: Mistak's in a square of 100 (`NOTE_ARROW`), and Cyanotype's in a hex of radius 1 (`scaleArrow`). Geometry
// only: no browser.

/** An arrow's measures, in the board's units: the shaft's width, the head's length and width, and how far its tip stops
 *  short of the end. */
export interface ArrowShape { shaft: number; head: number; width: number; inset: number }

/** The arrow of a player's note, in a square of 100 across, in the proportions of Lichess's arrows (a head 3 shafts
 *  long and 4 shafts wide), from one square's centre to the other's: a thick shaft and a large head. */
export const NOTE_ARROW: ArrowShape = { shaft: 15, head: 45, width: 60, inset: 6 };

/** A shape in another board's units: each measure times `k`. */
export const scaleArrow = (shape: ArrowShape, k: number): ArrowShape =>
  ({ shaft: shape.shaft * k, head: shape.head * k, width: shape.width * k, inset: shape.inset * k });

/** How `arrowPath` draws: `roundTail`, a round tail (a shaft with a round end), else a square one. `digits`: the
 *  decimals that each number keeps, 1 by default (a square of 100). */
export interface ArrowOptions { roundTail?: boolean; digits?: number }

/** An arrow from one point to another as one outline, in the board's units, as an SVG path: from its tail along the
 *  shaft's sides to the head's base, round the head, whose tip is the shape's `inset` short of the end, and back. A
 *  stroke round it draws one outline, with no line between the head and the shaft. */
export function arrowPath(from: readonly [number, number], to: readonly [number, number], shape: ArrowShape,
                          { roundTail = false, digits = 1 }: ArrowOptions = {}): string {
  const dx = to[0] - from[0], dy = to[1] - from[1], length = Math.hypot(dx, dy) || 1;
  const nx = -dy / length, ny = dx / length; // the normal on the head's left side
  const tip: [number, number] = [to[0] - dx / length * shape.inset, to[1] - dy / length * shape.inset];
  const base: [number, number] = [tip[0] - dx / length * shape.head, tip[1] - dy / length * shape.head];
  const s = shape.shaft / 2, w = shape.width / 2, f = 10 ** digits;
  const r = (n: number) => Math.round(n * f) / f + 0; // + 0: no "-0"
  const p = ([x, y]: readonly [number, number], k: number) => `${r(x + nx * k)},${r(y + ny * k)}`;
  const tail = roundTail ? ` A${r(s)} ${r(s)} 0 0 0 ${p(from, s)}` : "";
  return `M${p(from, s)} L${p(base, s)} L${p(base, w)} L${p(tip, 0)} L${p(base, -w)} L${p(base, -s)} L${p(from, -s)}${tail} Z`;
}
