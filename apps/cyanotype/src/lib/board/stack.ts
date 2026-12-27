// Where the marks of one place stand (design 33, "The board's numbers"): one above the other, the earliest highest. The
// numbers of the engine's line on the field (Board.svelte) and in the hands (Hand.svelte), and the hands' quality labels.
// And where a line's numbers stand on a field of small hexes, each beside its hex (`numberPlaces`). Geometry only.
import { center, hexAt, sameHex, type Hex } from "./hex.ts";
import { clamp, toArea, type Rect, type Size, type View } from "./view.ts";

/** The height of the mark `i` of `ats`, the marks' places, where a mark alone on its place stands at the height `y`. The
 *  marks of one place (`same`) are `step` apart. The stack goes down from `y`, where its first mark stands, or up from
 *  there, where its last one stands. */
export function stackY<T>(ats: readonly T[], i: number, same: (a: T, b: T) => boolean, y: number, step: number,
                          way: "down" | "up"): number {
  const others = way === "down" ? ats.slice(0, i) : ats.slice(i + 1);
  return y + (way === "down" ? step : -step) * others.filter(o => same(o, ats[i])).length;
}

/** The disc of a line's number on the field, in the plane's units: its radius, the width of its outline, and its place
 *  from the middle of its hex, at the upper right corner, so that the cell stays in view. */
export const DISC = { r: 0.38, outline: 0.08, dx: 0.6, dy: -0.52 } as const;

/** The outline of a disc of the radius `r`: two discs of one hex have it alone between them. */
export const outlineAt = (r: number) => DISC.outline * (r / DISC.r);

const sameAnchor = (a: Hex | null, b: Hex | null) => !!a && !!b && sameHex(a, b);
/** The middle of the disc of a line's move `i` in its usual place, on its anchor hex, where the discs have the radius
 *  `r`. `anchors` has each move's anchor hex, or null for a move with no number on the field (an edit). Where the line
 *  places twice on one anchor hex, the later number stands below the earlier one, which keeps its place. Above it, a
 *  number would stand in the middle of the next hex and read as that hex's. Two numbers fit on a hex: a third would be on
 *  the lower right hex, and no stored line has one. */
export function discAt(anchors: readonly (Hex | null)[], i: number, r: number = DISC.r): [number, number] | null {
  const at = anchors[i];
  if (!at) return null;
  const [x, y] = center(at);
  return [x + DISC.dx, stackY(anchors, i, sameAnchor, y + DISC.dy, 2 * r + outlineAt(r), "down")];
}

/** The least width of a line's number on the screen, in pixels. Its digits are then about 8 pixels high. This size and
 *  `ON_HEX` are our choices, judged on pictures of a stored game. */
export const NUMBER_MIN = 14;
/** The widest disc that stands on its hex, as a part of the hex's width: a wider one hides the cell. */
const ON_HEX = 0.65;
/** The pixels kept free between a number beside its hex and the other numbers. */
const ROOM = 1.5;
/** How far a number beside its hex keeps its edge from the middle of an anchor hex, in the plane's units: a hex's edges
 *  are 0.87 from its middle. */
export const HEX_ROOM = 0.9;
/** The radius of the dot on a hex whose number stands beside it, in the plane's units, at a view's scale: at least 2
 *  pixels. */
export const dotRadius = (scale: number) => Math.max(0.3, 2 / scale);
/** The directions from a hex in which its number looks for a place, in twelfths of a turn from the upper right, where the
 *  usual place is. */
const TURNS = [0, 1, -1, 2, -2, 3, -3, 4, -4, 5, -5, 6];

type Point = readonly [x: number, y: number];
/** What a player sees of the field: its view, its size, and the rectangles that lie over it (the hands' panel, the zoom's
 *  buttons), in the field's pixels. */
export interface Sight { view: View; field: Size; over: readonly Rect[] }
/** The disc of a line's number, in the plane's units: its middle and its radius. A number beside its hex has the hex's
 *  middle too (`from`), where its short line starts. */
export interface NumberPlace { x: number; y: number; r: number; from: Point | null }

/** The distance of a point from the line between two points. */
function fromLine([x, y]: Point, [ax, ay]: Point, [bx, by]: Point): number {
  const dx = bx - ax, dy = by - ay, t = clamp(((x - ax) * dx + (y - ay) * dy) / (dx * dx + dy * dy || 1), 0, 1);
  return Math.hypot(ax + t * dx - x, ay + t * dy - y);
}

/** The places of a line's numbers on the field (design 33, "The board's numbers"): each number is at least `least` pixels
 *  wide in the view. Where the hexes are large enough, each stands in its usual place. Else a number stands beside its
 *  anchor hex, at the nearest place that is clear of the numbers and the short lines before it and of the anchor hexes up
 *  to its own. A number whose hex shows stands where it shows whole. A hex shows when its whole dot does: a number across
 *  the panel from a part of a dot would not read as that hex's. A place depends on the numbers before it alone, so no
 *  number moves as more of the line is drawn. */
export function numberPlaces(anchors: readonly (Hex | null)[], { view, field, over }: Sight, least = NUMBER_MIN):
  (NumberPlace | null)[] {
  const r = Math.max(DISC.r, least / 2 / view.scale), room = ROOM / view.scale, out: (NumberPlace | null)[] = [];
  /** Whether a disc of the radius `by` shows whole: inside the field, and under nothing that lies over it. */
  const shows = (x: number, y: number, by: number) => {
    const [px, py] = toArea(view, field, x, y), pr = by * view.scale;
    return px >= pr && py >= pr && px <= field.width - pr && py <= field.height - pr && over.every(o => {
      const off = Math.hypot(px - clamp(px, o.x, o.x + o.width), py - clamp(py, o.y, o.y + o.height));
      return off > 0 && off >= pr;
    });
  };
  const apart = (x: number, y: number, gap: number) => out.every(o => !o || Math.hypot(o.x - x, o.y - y) >= 2 * r + gap - 1e-9);
  /** Whether a number at the point is off each short line before it, and its own line off each number before it. A number
   *  before it that already covers its hex counts for nothing: the line starts under that one. */
  const offLines = (at: Point, from: Point) => out.every(o => !o || ((!o.from || fromLine(at, o.from, [o.x, o.y]) >= r)
    && (Math.hypot(o.x - from[0], o.y - from[1]) < r || fromLine([o.x, o.y], from, at) >= r)));
  const reach = Math.hypot(field.width, field.height) / view.scale; // the farthest place in the field
  anchors.forEach((at, i) => {
    if (!at) { out.push(null); return; }
    const middle = center(at), [ux, uy] = discAt(anchors, i, r)!, seen = shows(...middle, dotRadius(view.scale));
    const good = (x: number, y: number, gap = room) => (!seen || shows(x, y, r)) && apart(x, y, gap);
    const onHex = 2 * r <= ON_HEX * Math.sqrt(3) && sameHex(hexAt(ux, uy), at) && good(ux, uy, outlineAt(r));
    if (r === DISC.r || onHex) {
      out.push({ x: ux, y: uy, r, from: null });
      return;
    }
    const taken = anchors.slice(0, i + 1).flatMap(a => (a ? [center(a)] : []));
    const beside = (clear: (x: number, y: number) => boolean): NumberPlace | null => {
      for (let d = r + 1; d <= reach; d += r / 2)
        for (const turn of TURNS) {
          const angle = -Math.PI / 4 + turn * Math.PI / 6;
          const x = middle[0] + d * Math.cos(angle), y = middle[1] + d * Math.sin(angle);
          if (good(x, y) && clear(x, y)) return { x, y, r, from: middle };
        }
      return null;
    };
    const [sx, sy] = discAt(anchors, i)!;
    out.push(beside((x, y) => offLines([x, y], middle) && taken.every(([tx, ty]) => Math.hypot(tx - x, ty - y) >= r + HEX_ROOM))
      // No such place: the nearest one that is clear of the numbers alone. In a full field, small in the usual place
      ?? beside(() => true) ?? { x: sx, y: sy, r: DISC.r, from: null });
  });
  return out;
}
