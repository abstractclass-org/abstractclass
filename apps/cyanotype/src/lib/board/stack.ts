// Where the marks of one place stand (design 33, "The board's numbers"): one above the other, the earliest highest. The
// numbers of the engine's line on the field (Board.svelte) and in the hands (Hand.svelte), and the hands' quality labels.
// Geometry only.
import { center, sameHex, type Hex } from "./hex.ts";

/** The height of the mark `i` of `ats`, the marks' places, where a mark alone on its place stands at the height `y`. The
 *  marks of one place (`same`) are `step` apart. The stack goes down from `y`, where its first mark stands, or up from
 *  there, where its last one stands. */
export function stackY<T>(ats: readonly T[], i: number, same: (a: T, b: T) => boolean, y: number, step: number,
                          way: "down" | "up"): number {
  const others = way === "down" ? ats.slice(0, i) : ats.slice(i + 1);
  return y + (way === "down" ? step : -step) * others.filter(o => same(o, ats[i])).length;
}

/** The disc of a line's number on the field, in the plane's units: its radius, the width of its outline, and its place
 *  from the middle of its cell, at the upper right corner, so that the cell stays in view. */
export const DISC = { r: 0.38, outline: 0.08, dx: 0.6, dy: -0.52 } as const;

const sameAnchor = (a: Hex | null, b: Hex | null) => !!a && !!b && sameHex(a, b);
/** The middle of the disc of a line's move `i`, on its anchor cell. `anchors` has each move's anchor hex, or null for a
 *  move with no number on the field (an edit). Where the line places twice on one anchor cell, the later number stands
 *  below the earlier one, which keeps its place. Above it, a number would stand in the middle of the next cell and read
 *  as that cell's. Two numbers fit on the cell: a third would be on the cell below, and no stored line has one. */
export function discAt(anchors: readonly (Hex | null)[], i: number): [number, number] | null {
  const at = anchors[i];
  if (!at) return null;
  const [x, y] = center(at);
  return [x + DISC.dx, stackY(anchors, i, sameAnchor, y + DISC.dy, 2 * DISC.r + DISC.outline, "down")];
}
